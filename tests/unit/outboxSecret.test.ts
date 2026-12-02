import { describe, expect, it } from 'vitest'

import { isValidDispatchSecret } from '../../layers/core/server/shared/infrastructure/outbox'
import { PUBLIC_API_PATHS } from '../../layers/core/server/shared/http/guardPolicy'

describe('outbox dispatch secret', () => {
  it('accepts only the exact secret', () => {
    expect(isValidDispatchSecret('s3cret-value', 's3cret-value')).toBe(true)
    expect(isValidDispatchSecret('s3cret-valuE', 's3cret-value')).toBe(false)
    expect(isValidDispatchSecret('s3cret', 's3cret-value')).toBe(false)
  })

  it('rejects a missing header or an unset secret', () => {
    expect(isValidDispatchSecret(undefined, 's3cret-value')).toBe(false)
    expect(isValidDispatchSecret('', 's3cret-value')).toBe(false)
    expect(isValidDispatchSecret('anything', undefined)).toBe(false)
    expect(isValidDispatchSecret('', '')).toBe(false)
  })

  it('is on the guard allow-list as an exact path', () => {
    expect(PUBLIC_API_PATHS).toContain('/api/internal/outbox/dispatch')
  })
})
