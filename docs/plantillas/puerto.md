# Plantilla: puerto

**Qué es.** Una interfaz que el caso de uso necesita del mundo exterior (contexto de la petición, repositorio, reloj, integración). El caso de uso la usa; la infraestructura o la ruta la satisface.

**Dónde va.** `layers/core/server/contexts/<ctx>/application/ports.ts` (o `application/ports/` si crece). Un concepto puro del negocio compartido va en `domain/`.

```ts
// layers/core/server/contexts/example/application/ports.ts (verificado en F1-T11)
import type { Money } from '../../../shared/domain/money'
import type { TenantId } from '../../../shared/domain/tenant'

/** Business, user and role of the current request (standard port, architecture §6.2). */
export interface TenantContext {
  readonly tenantId: TenantId
  readonly role: string
}

export interface PriceRepository {
  findSalePrice(productId: string): Promise<Money | null>
}
```

**Reglas que la vigilan.**
- `application-only-domain-and-ports` (depcruise): el puerto solo importa `domain/` y `shared/domain/`.
- ESLint estricto: sin `any`, `import type` para tipos.
- Los montos del puerto son `Money`/`Quantity`, nunca `number` (D38).
- Nombres en inglés y por agregado (`SalesRepository`, `StockRepository`). Los puertos transversales (`UnitOfWork`, `Clock`, `EventPublisher`) están en [arquitectura §6.2](../arquitectura.md#62-puertos-estándar).
