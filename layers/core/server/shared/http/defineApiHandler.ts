import type { H3Event } from 'h3'
import { createError, defineEventHandler, getQuery, readBody } from 'h3'
import type { ZodType } from 'zod'

import { DomainError, ValidationError } from '../domain/errors'
import { effectivePermissions, type Permission, type Role } from '../domain/permissions'
import { DEFAULT_TENANT_ID } from '../domain/tenant'
import { dispatchAfterCommit, hasPublished } from '../infrastructure/outbox'
import { unitOfWork, type Tx } from '../infrastructure/unitOfWork'
import { getUserRole, requireSession } from '../../../../../server/utils/auth'

type ApiUser = NonNullable<H3Event['context']['user']>

export type ApiHandlerContext<B, Q> = {
  event: H3Event
  user: ApiUser
  role: Role
  tenantId: string
  /** Effective permissions: the role's plus the per-user grants (D57). */
  permissions: ReadonlySet<Permission>
  body: B
  query: Q
  /** Transaction bound to this request's business and user (F1-T14). Connects only when `run` is called. */
  uow: { run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> }
}

export type ApiHandlerOptions<B, Q> = {
  permission: Permission
  body?: ZodType<B>
  query?: ZodType<Q>
}

// Per-user grants (D57). There is no table yet, so everybody has none.
const loadGrants = async (_userId: string): Promise<readonly Permission[]> => []

// Uses the identity the global guard already put in event.context; if the guard did not run (it is switched off
// with GUARD_ENFORCE=false, or the route is on its allow-list) it verifies the session itself.
const resolveIdentity = async (event: H3Event) => {
  if (!event.context.user || !event.context.role) {
    const { user } = await requireSession(event)
    event.context.user = user
    event.context.role = await getUserRole(event)
  }
  event.context.tenantId ||= DEFAULT_TENANT_ID
  return { user: event.context.user!, role: event.context.role as Role, tenantId: event.context.tenantId }
}

const parse = <T>(schema: ZodType<T> | undefined, value: unknown, what: string): T => {
  if (!schema) return undefined as T
  const result = schema.safeParse(value)
  if (result.success) return result.data
  throw new ValidationError('Datos inválidos', {
    what,
    issues: result.error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message }))
  })
}

// Maps domain errors to 400/403/404/409. Errors that are already HTTP errors (from the auth utils or from routes)
// keep their status. Anything else is logged and answered as a generic 500: internal messages never leave.
export const toHttpError = (err: unknown) => {
  if (err instanceof DomainError) {
    return createError({
      statusCode: err.status,
      statusMessage: err.message,
      data: { code: err.code, details: err.details }
    })
  }
  const status = (err as { statusCode?: unknown } | null)?.statusCode
  if (typeof status === 'number' && status >= 400 && status < 600) return err
  console.error('[api] unhandled error', err)
  return createError({ statusCode: 500, statusMessage: 'Error interno' })
}

/**
 * Handler with the permission checked, the input validated with zod and domain errors translated to HTTP.
 * The permission is checked before the body is read.
 */
export const defineApiHandler = <B = undefined, Q = undefined, R = unknown>(
  options: ApiHandlerOptions<B, Q>,
  fn: (ctx: ApiHandlerContext<B, Q>) => R | Promise<R>
) =>
  defineEventHandler(async (event) => {
    try {
      const { user, role, tenantId } = await resolveIdentity(event)
      const permissions = effectivePermissions(role, await loadGrants(user.id))
      if (!permissions.has(options.permission)) {
        throw createError({ statusCode: 403, statusMessage: 'Acceso denegado' })
      }
      const query = parse(options.query, getQuery(event), 'query')
      const body = options.body ? parse(options.body, await readBody(event), 'body') : (undefined as B)
      // When the work published events, dispatch right after the commit (the pg_cron sweep is the safety net).
      const uow = {
        run: async <T>(work: (tx: Tx) => Promise<T>) => {
          let published = false
          const out = await unitOfWork.run({ tenantId, userId: user.id }, async (tx) => {
            const value = await work(tx)
            published = hasPublished(tx)
            return value
          })
          if (published) dispatchAfterCommit(event)
          return out
        }
      }
      return await fn({ event, user, role, tenantId, permissions, body, query, uow })
    } catch (err) {
      throw toHttpError(err)
    }
  })
