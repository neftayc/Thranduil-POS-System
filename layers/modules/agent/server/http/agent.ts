import { createHash, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { createError, getHeader, getRequestURL, setHeader, type H3Event } from 'h3'
import { makeSalesAgent } from '../application/salesAgent'
import { makeDraftValidator } from '../application/validateDraft'
import { makeHybridDraftBuilder } from '../application/draftBuilder'
import { credentialTenant, identificationTenant } from '../infrastructure/agentCredentials'
import { makeAgentQuote, makeFallbackTenant } from '../infrastructure/agentQuote'
import { makeSealer, makeSellerSessions, SellerRejectedError, type ActiveSeller, type SellerSessions } from '../application/sellerSessions'
import { makeFileAgentStore } from '../infrastructure/fileAgentStore'
import { makeDrizzleAgentStore } from '../infrastructure/drizzleAgentStore'
import { makeDrizzleSellerSessionStore } from '../infrastructure/drizzleSellerSessionStore'
import { makeOpenAIOrderInterpreter } from '../infrastructure/openaiOrderInterpreter'
import { makeOpenAIProductSelector } from '../infrastructure/openaiProductSelector'
import { reservedFromOperations } from '../application/reservations'
import { embeddingModelName, makeOpenAIEmbedder } from '../infrastructure/openaiEmbeddings'
import { makeSupabaseAgentCatalog, searchAutoindexIntervalMs } from '../infrastructure/supabaseAgentCatalog'
import { makeDomainSaleExecutor } from '../infrastructure/domainSaleExecutor'
import { makeSupabaseSellerAuth } from '../infrastructure/supabaseSellerAuth'
import { getSupabaseAdminClient } from '../../../../core/server/utils/supabase'
import { SaleNotCommittedError } from '../application/contracts'
import { memoizeByKey, resolveAgentModes, resolveSelectorMode } from '../application/runtimeModes'
import { makeConsolidatedRegistrar } from '../application/registrar'
import { makeLlmSalesSelector } from '../infrastructure/llmSalesSelector'
import { makeCatalogAnswerer } from '../application/catalogAnswers'

/** Dry-run / autoindex resolved at RUNTIME from every source (see runtimeModes.ts). */
export const getAgentModes = (event?: H3Event) => resolveAgentModes(useRuntimeConfig(event))

export const SELLER_SESSION_HEADER = 'x-yachay-session'

/**
 * Verifies the connector credential and returns its business (F8-T5, D54): the business comes from the credential,
 * never from the request. The single POS_AGENT_TOKEN still maps to the fallback business until every business has
 * its own credential; remove it then.
 */
export const requireAgentCredential = async (event: H3Event): Promise<string> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const supplied = getHeader(event, 'authorization') || ''
  const token = /^Bearer (\S{32,})$/.exec(supplied)?.[1]
  const fromCredential = token ? await credentialTenant(token) : null
  if (fromCredential) return (event.context.agentTenantId = await requireAgentModule(fromCredential))
  const expected = String(useRuntimeConfig(event).posAgentToken || '')
  const digest = (value: string) => createHash('sha256').update(value).digest()
  if (expected.length >= 32 && timingSafeEqual(digest(supplied), digest(`Bearer ${expected}`))) {
    return (event.context.agentTenantId = await requireAgentModule(await fallbackTenant()))
  }
  throw createError({ statusCode: 401, statusMessage: 'Credencial del conector inválida' })
}

/** /vincular has no credential: the business is the one of the identification code. */
export const useIdentificationTenant = async (event: H3Event, userCode: string) => {
  const found = await identificationTenant(userCode.replace('-', '').toUpperCase())
  if (found === 'ambiguous') throw createError({ statusCode: 400, statusMessage: 'Código inválido. Pide uno nuevo en Claude.' })
  event.context.agentTenantId = await requireAgentModule(found ?? await fallbackTenant())
}

/**
 * The connector and /vincular routes skip the global guard (they carry their own credential), so they check here
 * that the business has the agent module on (F8-T7): off, the routes do not exist for it (404).
 */
const requireAgentModule = async (tenantId: string): Promise<string> => {
  const { data, error } = await getSupabaseAdminClient().from('tenant_modules').select('enabled')
    .eq('tenant_id', tenantId).eq('module_id', 'agent').maybeSingle()
  if (error) throw createError({ statusCode: 503, statusMessage: 'No se pudo verificar el agente del negocio' })
  if (!data?.enabled) throw createError({ statusCode: 404, statusMessage: 'No encontrado' })
  return tenantId
}

/** Business of the request: the connector credential's, or the POS session's for the review pages. */
const requestTenant = (event: H3Event): string => {
  const tenant = event.context.agentTenantId ?? event.context.tenantId
  if (!tenant) throw createError({ statusCode: 401, statusMessage: 'Credencial del conector inválida' })
  return tenant
}

// One SellerSessions per business and key: refresh-token rotation is serialized in memory per instance.
const sessions = new Map<string, SellerSessions>()
let fallback: (() => Promise<string>) | undefined
const fallbackTenant = () => (fallback ??= makeFallbackTenant())()

/** Seller sessions (one instance per process: refresh-token rotation is serialized in memory). */
export const getSellerSessions = (event: H3Event) => {
  const config = useRuntimeConfig(event)
  const key = String(config.posAgentSessionKey || '')
  if (key.length < 32) throw createError({ statusCode: 503, statusMessage: 'Identificación de vendedores no configurada (POS_AGENT_SESSION_KEY)' })
  const tenant = requestTenant(event)
  const cacheKey = `${tenant}|${createHash('sha256').update(key).digest('hex')}`
  let value = sessions.get(cacheKey)
  if (!value) {
    value = makeSellerSessions({ store: makeDrizzleSellerSessionStore(async () => tenant), auth: makeSupabaseSellerAuth(), sealer: makeSealer(key) })
    sessions.set(cacheKey, value)
  }
  return value
}

/** Link shown to the seller: this POS's own /vincular page (configurable for a public URL). */
export const getVerificationUrl = (event: H3Event) => {
  const configured = String(useRuntimeConfig(event).posAgentPublicUrl || '').replace(/\/+$/, '')
  return `${configured || getRequestURL(event).origin}/vincular`
}

/** Validates X-Yachay-Session; 403 with a Spanish message (no secrets) when not acceptable. */
export const requireSeller = async (event: H3Event): Promise<ActiveSeller> => {
  const ref = String(getHeader(event, SELLER_SESSION_HEADER) || '')
  if (!ref) throw createError({ statusCode: 403, statusMessage: 'Falta identificar al vendedor. Selecciona el sistema y aprueba el código en el POS.' })
  try {
    return await getSellerSessions(event).resolve(ref)
  } catch (error) {
    if (error instanceof SellerRejectedError) throw createError({ statusCode: 403, statusMessage: error.message })
    if ((error as { statusCode?: unknown } | null)?.statusCode) throw error
    throw createError({ statusCode: 503, statusMessage: 'No se pudo validar al vendedor. Reintenta en unos segundos.' })
  }
}

type CatalogConfig = { tenantId: string; apiKey: string; embeddingModel: string; autoindex: boolean; dryRun: boolean }
let catalogConfig: CatalogConfig
/**
 * One catalog per process (and per configuration): its caches and the background-indexing
 * throttle are shared by every request instead of starting over on each one.
 */
const catalogFor = memoizeByKey(() => makeSupabaseAgentCatalog({
  tenantId: catalogConfig.tenantId,
  embed: makeOpenAIEmbedder(catalogConfig.apiKey, catalogConfig.embeddingModel), embeddingModel: catalogConfig.embeddingModel,
  // Read-only by default: background indexing only with POS_AGENT_SEARCH_AUTOINDEX=1, never in dry-run.
  backgroundIndexIntervalMs: searchAutoindexIntervalMs({ autoindex: catalogConfig.autoindex, dryRun: catalogConfig.dryRun })
}))
const getCatalog = (tenantId: string, apiKey: string, embeddingModel: string, autoindex: boolean, dryRun: boolean) => {
  catalogConfig = { tenantId, apiKey, embeddingModel, autoindex, dryRun }
  return catalogFor(createHash('sha256').update(JSON.stringify([tenantId, apiKey, embeddingModel, autoindex, dryRun])).digest('hex'))
}

export const getAgentHandler = (event: H3Event, seller: ActiveSeller) => {
  const config = useRuntimeConfig(event)
  const key = String(config.openaiApiKey || '').trim()
  if (!key) throw createError({ statusCode: 503, statusMessage: 'Intérprete de ventas no configurado' })
  const embeddingModel = embeddingModelName(String(config.posAgentEmbeddingModel || ''))
  const { dryRun, autoindex } = getAgentModes(event)
  const tenantId = requestTenant(event)
  const tenant = async () => tenantId
  const catalog = { ...getCatalog(tenantId, key, embeddingModel, autoindex, dryRun), quote: makeAgentQuote(seller.user_id, tenant) }
  // Real state lives in the database (D18). Dry-run keeps its own records in local files, apart from the real ones.
  const store = dryRun ? makeFileAgentStore(join(String(config.posAgentStorageDir), 'dry-run')) : makeDrizzleAgentStore(tenant)
  // POS_AGENT_SELECTOR=llm: step 2 = selector agent (Agent 1, salesSelector.ts) → sale-consolidated/1 →
  // step 3 = simplified registrar. Until the selector is wired here, llm falls back to the current
  // builder (logged); the registrar is only active with llm. legacy: everything as before.
  const selectorMode = resolveSelectorMode(config)
  const selectorBuildDraft: null | ((messages: string[], previous: unknown) => Promise<unknown>) = selectorMode === 'llm' ? makeLlmSalesSelector({ apiKey: key, model: String(config.posAgentSelectorModel || ''), store, storeKey: dryRun ? 'dry-run' : 'real', answer: makeCatalogAnswerer(catalog, { reservedStock: async () => reservedFromOperations(await store.listOperations(), Date.now()) }) }) : null // ← Agent 1: sales selector (salesSelector.ts)
  if (selectorMode === 'llm' && !selectorBuildDraft) console.warn('[agente de ventas] POS_AGENT_SELECTOR=llm sin selector conectado: se usa el camino actual (legacy).')
  const agent = makeSalesAgent({
    store,
    ...(selectorMode === 'llm' ? { registrar: makeConsolidatedRegistrar(catalog) } : {}),
    // Agent 1 (AI): interpretation + hybrid search (vectors + text + exact attributes) → sale-draft/1.
    // Catalog questions are answered by process 2 as information (completed, kind catalog_answer), never as a sale.
    // The context selector (same model) only orders equally compatible options; it never invents or upgrades.
    buildDraft: selectorMode === 'llm' && selectorBuildDraft ? selectorBuildDraft : makeHybridDraftBuilder(makeOpenAIOrderInterpreter(key, String(config.posAgentModel)), catalog, {
      answerCatalogQuestions: true, selector: makeOpenAIProductSelector(key, String(config.posAgentModel)),
      // «¿cuántos quedan?» discounts units held by ventas por confirmar (same store as process 2).
      reservedStock: async () => reservedFromOperations(await store.listOperations(), Date.now())
    }),
    // Process 2 (deterministic).
    validate: makeDraftValidator(catalog),
    // Second barrier: in dry-run the executor cannot reach create_sale even if called.
    execute: dryRun
      ? async () => { throw new SaleNotCommittedError('Modo de solo validación (POS_AGENT_DRY_RUN): no se registran ventas.') }
      : makeDomainSaleExecutor({ user: { id: seller.user_id, role: seller.role }, authorize: seller.authorize, tenantId: tenant }),
    dryRun,
    stockLevels: ids => catalog.stockLevels(ids),
    reviewTtlMs: Number(config.posAgentReviewTtlHours || 48) * 60 * 60 * 1000
  })
  return (instruction: Parameters<typeof agent>[0]) => agent(instruction, { id: seller.user_id, role: seller.role })
}
