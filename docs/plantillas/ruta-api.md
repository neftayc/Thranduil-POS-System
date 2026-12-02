# Plantilla: ruta con `defineApiHandler`

**Qué es.** Un adaptador HTTP fino: comprueba el permiso, valida la entrada con zod, abre la transacción y delega en el caso de uso. No contiene reglas de negocio.

**Dónde va.** `layers/core/server/api/<recurso>/<accion>.<método>.ts` (Nitro enruta por nombre de archivo). Las rutas existentes de `server/api/` se migran al tocar su contexto.

Ejemplo mínimo (verificado en F1-T11):

```ts
// layers/core/server/api/example/ping.get.ts
import { pingTenant } from '../../contexts/example'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

export default defineApiHandler({ permission: 'products.view' }, ({ tenantId, role }) =>
  pingTenant({ tenantId, role })
)
```

Con entrada y base de datos (cuerpo validado y caso de uso dentro de una transacción):

```ts
// layers/core/server/api/example/price.post.ts
import { z } from 'zod'

import { getSalePrice, makeDrizzlePriceRepository } from '../../contexts/example'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

export default defineApiHandler(
  { permission: 'products.view', body: z.object({ productId: z.string().uuid() }) },
  ({ body, uow }) => uow.run(tx => getSalePrice(makeDrizzlePriceRepository(tx), body))
)
```

(`getSalePrice` es un caso de uso que usaría `PriceRepository`; el adaptador sale del `index.ts` del contexto, que es lo único que la ruta importa.)

**Qué recibe `fn`.** `{ event, user, role, tenantId, permissions, body, query, uow }`. El permiso se comprueba **antes** de leer el cuerpo y, sin él, responde 403. `tenantId` sale del guard, nunca del cliente. `query` se valida con `query: z.object(...)`. Para montos, usa `moneySchema` y `quantitySchema` de `shared/schemas/money.ts`. Los `DomainError` se traducen a 400/403/404/409 y cualquier otro error es un 500 genérico.

**Reglas que la vigilan.**
- Guard global: toda ruta `/api` exige sesión salvo la lista blanca exacta de `guardPolicy.ts`. `pnpm security:sweep` lo comprueba.
- `permission` es del tipo `Permission`: `pnpm typecheck` rechaza uno que no esté en `permissions.ts`. Si falta, se añade ahí con la matriz §10.1 y su test.
- `no-external-context-internals` (depcruise): la ruta importa el contexto solo por su `index.ts`, que reexporta casos de uso y adaptadores.
- ESLint estricto y `pnpm build`.
- Prueba con `tests/integration/` (permiso, validación y atomicidad) y, si es una ruta nueva sensible, con `tests/isolation/`.
