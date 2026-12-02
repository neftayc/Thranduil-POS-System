# Plantilla: adaptador Drizzle

**Qué es.** La implementación de un puerto sobre Postgres con Drizzle. Recibe la transacción `tx` que abre `uow.run`, que ya fijó `app.tenant_id` y `app.user_id` (la RLS los lee).

**Dónde va.** `layers/core/server/contexts/<ctx>/infrastructure/drizzle<Name>Repository.ts`. Las tablas vienen de `shared/infrastructure/db/schema.ts`.

Ejemplo con un puerto de lectura de precios (`products` existe hoy en el esquema):

```ts
// ports.ts (application)
export interface PriceRepository {
  findSalePrice(productId: string): Promise<Money | null>
}
```

```ts
// layers/core/server/contexts/example/infrastructure/drizzlePriceRepository.ts
import { eq } from 'drizzle-orm'

import { Money } from '../../../shared/domain/money'
import { products } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { PriceRepository } from '../application/ports'

/** Bound to one transaction: build it inside `uow.run`, never keep it between requests. */
export const makeDrizzlePriceRepository = (tx: Tx): PriceRepository => ({
  async findSalePrice(productId) {
    const [row] = await tx
      .select({ salePrice: products.salePrice })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1)
    return row ? Money.fromNumeric(row.salePrice) : null
  }
})
```

**Reglas.**
- `schema.ts` **se genera** con `pnpm db:schema` y no se edita a mano (D37). Si falta una columna, crea una migración con `pnpm db:new` y regenera.
- Las columnas `numeric` llegan como cadena: conviértelas con `Money.fromNumeric` / `Quantity.of`, nunca con `Number(...)` (D38).
- Filtra por negocio también en la consulta cuando la tabla ya tenga `tenant_id` (la RLS es la red de seguridad, no la única defensa).
- No uses `getDb()` en un caso de uso: todo pasa por `uow` para que sea atómico.

**Reglas que la vigilan.** `no-cross-context-internals` (no importes la infraestructura de otro contexto), `domain-isolated` (el dominio nunca importa este archivo), ESLint estricto y `pnpm typecheck`. Pruébalo en `tests/integration/` contra la BD local (se omite sin `DATABASE_URL`) y, si toca datos de negocio, en `tests/isolation/`.
