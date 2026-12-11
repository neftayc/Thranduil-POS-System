import { createHash, randomBytes } from 'node:crypto'

import { sql } from 'drizzle-orm'

import { getDb } from '../../../../core/server/shared/infrastructure/db/client'
import type { Tx } from '../../../../core/server/shared/infrastructure/unitOfWork'

// Connector credentials per business (F8-T5, D54). Only the token's SHA-256 is stored.
export const hashAgentToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Business of an active credential, or null. A lookup by hash: the token itself never reaches the database. */
export const credentialTenant = async (token: string): Promise<string | null> =>
  (await getDb().execute<{ tenant: string | null }>(sql`select public.agent_credential_tenant(${hashAgentToken(token)}) as tenant`))[0]?.tenant ?? null

/** Business of a pending seller identification code (the /vincular page only has the code). */
/** The business of a pending /vincular code: null if none; 'ambiguous' if the code is pending in more than one. */
export const identificationTenant = async (userCode: string): Promise<string | null | 'ambiguous'> => {
  const rows = await getDb().execute<{ tenant: string }>(sql`select public.agent_identification_tenant(${userCode}) as tenant`)
  if (rows.length > 1) return 'ambiguous'
  return rows[0]?.tenant ?? null
}

/** Creates a credential for the transaction's business; the token is returned once and never stored. */
export const createAgentCredential = async (tx: Tx, label: string) => {
  const token = `yachay_${randomBytes(32).toString('base64url')}`
  const [row] = await tx.execute<{ id: string; created_at: string }>(sql`
    insert into public.agent_credentials (tenant_id, token_hash, label) values (public.current_tenant(), ${hashAgentToken(token)}, ${label})
    returning id, created_at`)
  return { id: row!.id, label, created_at: row!.created_at, token }
}

export const listAgentCredentials = (tx: Tx) => tx.execute<{ id: string; label: string; created_at: string; revoked_at: string | null }>(sql`
  select id, label, created_at, revoked_at from public.agent_credentials where tenant_id = public.current_tenant() order by created_at desc`)

export const revokeAgentCredential = async (tx: Tx, id: string) =>
  (await tx.execute(sql`
    update public.agent_credentials set revoked_at = now()
    where tenant_id = public.current_tenant() and id = ${id}::uuid and revoked_at is null returning id`)).length > 0
