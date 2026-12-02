# Plantilla: test unitario

**Qué es.** Una prueba de Vitest del dominio puro o de un caso de uso con puertos falsos en memoria. Sin red, sin BD, sin h3.

**Dónde va.** `tests/unit/<ctx>/<nombre>.test.ts`. El proyecto `unit` de Vitest recoge `tests/unit/**/*.test.ts`. Importa el contexto por su `index.ts`, como lo haría cualquier consumidor.

```ts
// tests/unit/example/pingTenant.test.ts (verificado en F1-T11)
import { describe, expect, it } from 'vitest'

import { pingTenant } from '../../../layers/core/server/contexts/example'
import { DEFAULT_TENANT_ID } from '../../../layers/core/server/shared/domain/tenant'

describe('pingTenant', () => {
  it('returns the business and the role of the context', () => {
    expect(pingTenant({ tenantId: DEFAULT_TENANT_ID, role: 'cashier' })).toEqual({
      tenantId: DEFAULT_TENANT_ID,
      role: 'cashier'
    })
  })
})
```

Con un puerto falso y un error de dominio:

```ts
const fakeRepo = (price: Money | null): PriceRepository => ({ findSalePrice: async () => price })

it('fails with NotFoundError when the product does not exist', async () => {
  await expect(getSalePrice(fakeRepo(null), { productId: 'p1' })).rejects.toBeInstanceOf(NotFoundError)
})
```

**Reglas.**
- Describe el comportamiento en inglés (`it('fails with ... when ...')`); los datos de ejemplo pueden estar en español.
- Dinero con `Money`/`Quantity` y comparaciones con sus métodos, nunca con `number` (D38).
- Una prueba por regla: el dominio se cubre completo y el caso de uso en sus caminos de éxito y de error.

**Reglas que las vigilan.** `pnpm test:unit` (y `pnpm test` en el CI). ESLint solo advierte en `tests/` y `pnpm typecheck` no los cubre: escribe tipos correctos igualmente.
