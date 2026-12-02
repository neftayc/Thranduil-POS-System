# Plantilla: test de caracterización

**Qué es.** Una prueba que **fija el comportamiento actual** de una RPC o una ruta antes de reemplazarla (arquitectura §14). No dice qué es lo correcto: dice qué hace hoy. Es la red de seguridad de la migración; cuando el caso de uso nuevo la pasa sin cambios, el reemplazo es equivalente.

**Dónde va.** `tests/characterization/<rpc-o-ruta>.test.ts`. Corre contra la BD local con el seed sintético (`pnpm db:reset --empty`) y se omite sin `DATABASE_URL`. Hoy el proyecto `integration` de `vitest.config.ts` solo incluye `tests/integration/` y `tests/isolation/`: al escribir la primera caracterización, añade `tests/characterization/**/*.test.ts` a ese `include`.

```ts
// tests/characterization/createPurchase.test.ts
import { sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'

const url = process.env.DATABASE_URL

describe.skipIf(!url)('characterization: create_purchase RPC (current behaviour)', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)
  const ctx = { tenantId: '00000000-0000-0000-0000-000000000001', userId: '11111111-1111-1111-1111-111111111111' }
  afterAll(async () => {
    await close()
  })

  it('rejects an empty purchase the way the RPC does today', async () => {
    // Throwing from `fn` rolls the transaction back, so the test leaves no rows behind.
    const outcome = await uow
      .run(ctx, async (tx) => {
        await tx.execute(sql`select create_purchase(null, 'F001-1', '[]'::jsonb)`)
        throw new Error('rolled back')
      })
      .catch((err: Error) => err.message)
    expect(outcome).toMatchSnapshot() // pins what is observed, not what is desirable
  })
})
```

**Cómo se escribe.**
1. Llama a la RPC o ruta actual con entradas representativas (camino feliz, cada error conocido, casos límite) y anota lo que devuelve y lo que cambia en la BD.
2. Fija **resultados observables**: respuesta, errores y filas afectadas. Sin fechas ni ids generados en las aserciones.
3. Si encuentras un fallo, **fíjalo igual** con un comentario `// Known bug: ...`; se corrige en la migración, no aquí.
4. Deja los datos como estaban (transacción con rollback).

**Reglas.** Usa solo el seed sintético, nunca datos reales. Para rutas HTTP, sigue el estilo de `tests/writeRoutes.test.mjs` (manejador invocado con un evento falso). La prueba no se borra hasta que la RPC o la ruta se retire y se compruebe que no quedan consumidores.

**Reglas que las vigilan.** `pnpm test:integration` (se omite sin `DATABASE_URL`), ESLint (solo advierte en `tests/`) y la revisión de la fase: una tarea de las Fases 3 a 6 no cierra sin su caracterización en verde.
