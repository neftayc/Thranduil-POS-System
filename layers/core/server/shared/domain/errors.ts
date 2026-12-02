// Domain errors. defineApiHandler maps each one to an HTTP status. The message is written for the user
// (Spanish, no internals), so it is safe to return. Anything that is not a DomainError becomes a generic 500.

export type DomainErrorStatus = 400 | 403 | 404 | 409

export class DomainError extends Error {
  readonly status: DomainErrorStatus = 400
  constructor(message: string, readonly code = 'domain_error', readonly details?: unknown) {
    super(message)
    this.name = new.target.name
  }
}

export class ValidationError extends DomainError {
  override readonly status = 400 as const
  constructor(message = 'Datos inválidos', details?: unknown) {
    super(message, 'validation_error', details)
  }
}

export class ForbiddenError extends DomainError {
  override readonly status = 403 as const
  constructor(message = 'Acceso denegado') {
    super(message, 'forbidden')
  }
}

export class NotFoundError extends DomainError {
  override readonly status = 404 as const
  constructor(message = 'No encontrado') {
    super(message, 'not_found')
  }
}

export class ConflictError extends DomainError {
  override readonly status = 409 as const
  constructor(message = 'Conflicto con el estado actual', code = 'conflict') {
    super(message, code)
  }
}
