# Plantilla: caso de uso

**Qué es.** Una función que orquesta una operación de negocio: valida reglas con el dominio y habla con el exterior solo por puertos. No conoce h3, Drizzle ni zod.

**Dónde va.** `layers/core/server/contexts/<ctx>/application/<useCaseName>.ts`, con el nombre en inglés del [glosario](../arquitectura.md#181-casos-de-uso-nombre-de-negocio--nombre-en-código-d35). Se exporta desde `contexts/<ctx>/index.ts`, que es lo único que otros pueden importar.

Ejemplo mínimo (verificado en F1-T11; el [puerto](puerto.md) `TenantContext` está en `ports.ts`):

```ts
// layers/core/server/contexts/example/application/pingTenant.ts
import type { TenantId } from '../../../shared/domain/tenant'
import type { TenantContext } from './ports'

export type PingTenantResult = { tenantId: TenantId; role: string }

export const pingTenant = (ctx: TenantContext): PingTenantResult => ({
  tenantId: ctx.tenantId,
  role: ctx.role
})
```

```ts
// layers/core/server/contexts/example/index.ts
export { pingTenant } from './application/pingTenant'
export type { PingTenantResult } from './application/pingTenant'
export type { PriceRepository, TenantContext } from './application/ports'
export { makeDrizzlePriceRepository } from './infrastructure/drizzlePriceRepository'
```

Con un repositorio, el caso de uso lo recibe por parámetro y falla con un error de dominio:

```ts
import { NotFoundError } from '../../../shared/domain/errors'
import type { Money } from '../../../shared/domain/money'
import type { PriceRepository } from './ports'

export const getSalePrice = async (repo: PriceRepository, input: { productId: string }): Promise<Money> => {
  const price = await repo.findSalePrice(input.productId)
  if (!price) throw new NotFoundError('Producto no encontrado')
  return price
}
```

**Convenciones.**
- Dependencias por parámetro (`repo`, `clock`...), no importadas: así se prueba con falsos.
- Errores de negocio con las clases de `shared/domain/errors.ts` (`ValidationError`, `ForbiddenError`, `NotFoundError`, `ConflictError`); `defineApiHandler` las traduce a 400/403/404/409. Los mensajes van en español y sin detalles internos.
- Un caso de uso que escribe se ejecuta dentro de `uow.run(...)` (lo abre la ruta) para que todo se confirme o nada.

**Reglas que la vigilan.**
- `application-only-domain-and-ports` (depcruise): un import de `infrastructure/`, de `drizzle-orm` o de `h3` rompe el CI.
- `no-cross-context-internals` y `no-external-context-internals`: desde fuera, solo `index.ts`.
- ESLint estricto, `pnpm typecheck` y un test unitario obligatorio ([plantilla](test-unitario.md)).
