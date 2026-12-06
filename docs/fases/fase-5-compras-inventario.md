# Fase 5 — Compras e inventario

> **Estado:** Terminada en desarrollo (2026-12-06); conciliación, borrado de `create_purchase` y job diario al publicar · **Detalle:** por caso de uso + modelo de dominio
> **Arquitectura:** D7 (ubicaciones), D20 (stock con una sola fuente), D23 (`pg_cron`), D38 (decimales), D39 (stock negativo bloqueado), D41 (ajuste positivo), §5, §6.3, §8.3, §10.1.
> Las referencias `archivo:línea` de §1.1 son del 2026-11-18; las vigentes están en §2.1.

---

## 1. Objetivo y alcance

**Objetivo.** Llevar al dominio en TypeScript (contextos `purchasing` e `inventory`) todo lo que hoy registra compras, mueve stock y calcula costos. Al terminar, se cumplen tres cosas:
- el stock tiene **una sola fuente de verdad** por producto y ubicación;
- el FIFO **siempre cuadra** con el stock;
- toda escritura de inventario es **atómica y segura ante concurrencia**.

**Entra:**
- registrar y corregir compras;
- libro de movimientos de stock;
- lotes FIFO y costo promedio;
- conteos de inventario (iniciar, aplicar, cerrar);
- reservas persistentes;
- transferencias entre ubicaciones;
- conciliación y migración de datos a la fuente única;
- evento `StockBajo`;
- retiro de `create_purchase` y del código de compras e inventario que escribe directo.

**No entra:**
- la venta y el consumo FIFO **desde la venta** (Fase 6). El consumo FIFO como función del dominio sí se construye aquí, y la Fase 6 lo usa.
- cotizaciones de proveedor (`suppliers/quotes/*`): siguen como CRUD (§5.1). Si en el futuro «aceptar cotización» crea la compra, será un caso de uso nuevo de `purchasing`.
- la interfaz de transferencias entre ubicaciones: queda oculta hasta habilitar la segunda ubicación (ver T11).

### 1.1 Comportamiento actual (verificado en el código)

Esto es lo que los tests de caracterización (T1) deben fijar antes de reemplazar nada.

**`create_purchase`** (`baseline.sql:69`):

| # | Regla actual |
|---|---|
| P1 | Exige `auth.uid()`. **No valida rol**: cualquier usuario autenticado registra compras. La matriz §10.1 lo limita a dueño y encargado |
| P2 | `p_items` debe ser un arreglo. Por ítem: `qty > 0`, `cost_unit >= 0`, el producto existe |
| P3 | Unidad: sin `unit_name` se usa la unidad base del producto (`require_uom_code`). `factor = resolve_product_uom_factor`, `qty_base = qty × factor`, `cost_base = cost / factor` |
| P4 | Crea la fila de `inventory_balances` si no existe (stock 0, promedio 0) y la bloquea con `FOR UPDATE` |
| P5 | Costo promedio ponderado: `nuevo_prom = (stock_ant × prom_ant + qty_base × cost_base) / stock_nuevo`; 0 si el stock nuevo es 0 |
| P6 | Escribe stock y promedio **en dos lugares**: `inventory_balances` y `products` |
| P7 | `purchase_items`: guarda `qty_uom`, `factor_to_base`, `cost_unit_uom`, `qty` (base), `cost_unit` (base) y `total_cost = qty × cost` (sin redondeo explícito; la columna `numeric(12,2)` redondea) |
| P8 | Crea un lote FIFO: `source='purchase'`, `layer_date = purchase_date`, `qty_in = qty_remaining = qty_base`, `cost_unit = cost_base` |
| P9 | Movimiento `purchase` con `+qty_base` y `cost_base`, referencia `purchases` |
| P10 | `purchases.total_cost` = suma sin redondear de `qty × cost`, redondeada al guardar |
| P11 | La fecha es siempre `now()`: no se puede registrar una compra con fecha pasada |

**Corrección de compra** (`api/purchases/items.patch` → `supabasePurchasesRepository.ts:100-197`):

| # | Regla actual |
|---|---|
| PC1 | Actualiza solo `unit_name`, `qty_uom`, `cost_unit_uom` y `total_cost`, una fila a la vez, y luego el total de la compra. **No es atómico** |
| PC2 | La función `purchase_items_sync_base_fields` existe en la BD, pero **su trigger fue eliminado** en scripts antiguos (`archive/legacy-sql/schema.sql:1019`). Por eso `qty` y `cost_unit` (base) **no se recalculan** |
| PC3 | **No toca** el lote FIFO, el saldo, el costo promedio ni el movimiento. Corregir una compra descuadra en silencio stock, FIFO y costos |

**Conteo de inventario** (`supabaseInventoryRepository.ts:80-262`):

| # | Regla actual |
|---|---|
| I1 | Una sola sesión abierta a la vez: consulta y luego inserta, sin bloqueo (dos usuarios pueden abrir dos) |
| I2 | `applyAdjustment` lee el stock de la vista `product_catalog` y **trunca a entero** (`toInt`, línea 14). El stock fraccionado (metros, kilos) se pierde |
| I3 | Delta = conteo − stock del sistema leído **en ese momento**. Escribe el valor **absoluto** en `inventory_balances` y en `products` |
| I4 | Movimiento `adjust` al costo promedio. **No consume lotes FIFO** (delta negativo) **ni los crea** (delta positivo): el FIFO deja de cuadrar |
| I5 | Son 3 o 4 escrituras separadas, sin transacción ni bloqueo. Si entre la lectura y la escritura ocurre una venta, esa venta se pierde del stock (se pisa con un valor absoluto calculado antes) |
| I6 | `non_sellable` se guarda pero no se descuenta de nada |
| I7 | Cerrar sesión solo cambia el estado |

**Otras escrituras de stock fuera del inventario:**
- `upsert_product_catalog` (`baseline.sql:1832`) puede fijar `stock_on_hand` y `avg_cost` **directo** en `inventory_balances` y en `products`, sin movimiento ni lote. Se resuelve en coordinación con la Fase 3 (T13).
- El diagnóstico inicial identifica el lote `auto-balance` en `create_sale` y la omisión de FIFO en `pay_sales_order`. F5-T3 corrige el cobro heredado antes de conciliar. F6 lo sustituye por el caso de uso de venta.

---

## 2. Requisitos previos

- [ ] Fase 2 terminada: `tenant_id` en todas las tablas, tabla `locations` con una ubicación principal por negocio, RLS por negocio, rol `app_backend`.
- [ ] Fase 3 terminada: `item_kind` (bien, servicio, kit), `Quantity` y conversión de unidades en el dominio (`convertUnit`).
- [ ] Fase 4 terminada: no es estrictamente necesaria para compras, pero el orden del plan la deja antes.
- [ ] `UnitOfWork`, Drizzle y outbox de la Fase 1 funcionando, con test de integración.
- [ ] `supabase/seed.sql` con productos, conversiones, compras y ventas de ejemplo que cubran varios lotes FIFO por producto.
- [ ] Respaldo de producción (`pnpm db:backup`) antes de cada migración (D44).

### 2.1 Validación de inicio (2026-12-05)

Requisitos previos: las Fases 2, 3 y 4 están terminadas en desarrollo; `UnitOfWork`, Drizzle y el outbox funcionan con tests; el seed tiene dos compras con costos distintos (varios lotes FIFO en SEED-001, 003, 006, 011, 016 y 026), ventas, un pedido abierto y una sesión de conteo abierta.

**Decisiones (tomadas con la autorización del dueño para avanzar; revisables en el PR):**
- **Sin interruptor `ENGINE_REGISTER_PURCHASE`**, como en las Fases 3 y 4. Primero la caracterización contra la RPC (T1). Luego la ruta pasa directo al dominio (T7) y la limpieza se hace dentro de la fase (T14). Volver atrás es revertir el PR. La paridad P2–P10 compara la RPC con el dominio mientras la RPC exista.
- **DP5-3:** lo «no vendible» del conteo sale con `adjustment_out` y motivo «no vendible», solo si quien aplica lo confirma.
- **DP5-4:** la devolución a proveedor no entra; queda como caso de uso futuro de `purchasing`.
- **`reserved`:** se calcula desde `stock_reservations` activas en la consulta de stock, sin columna en el saldo. Se revisa si la medición lo pide.
- **Producción:** T2 y T4 se hacen sobre el seed local. La conciliación con datos reales y su migración quedan para la publicación, con permiso para leer producción y respaldo previo (D44). El criterio «2 semanas en producción» de T7 y los «7 días sin alertas» de T14 pasan a la publicación.

**Contraste con el código y la base (`main` en `e2f55ce`):**
- **`create_purchase`:** vigente en `20261202025505_permisos_en_funciones.sql:18-191`.
  - P1 ya no aplica: exige dueño o encargado (`:46`, error 42501 → 403).
  - P2–P11 se cumplen (`:50-185`). Escribe stock y promedio en `inventory_balances` y en `products` (P6, `:119-130`).
  - No filtra por negocio al buscar el producto (`:72`, `SECURITY DEFINER`); el `tenant_id` llega por el valor por defecto y las FK compuestas impiden cruzar negocios.
- **`inventory_balances`:** la clave sigue siendo `(product_id)` (`baseline.sql:3074`). Ninguna tabla de inventario tiene `location_id`. El `CHECK` de movimientos es `purchase|sale|adjust`; `stock_cost_layers.source` no tiene `CHECK` (valores `purchase` y `auto-balance`) y es único por `purchase_item_id` (`baseline.sql:3254`). No existe `stock_reservations`.
- **`create_sale`** (`20261202143708_seller_membership.sql:6`) sigue creando el lote `auto-balance` (`:241`) y escribiendo `products.stock_on_hand` (`:273`). **`pay_sales_order`** solo está en `baseline.sql:925-1075` y no consume FIFO.
- **`upsert_product_catalog` ya no existe** (se eliminó en `20261203002203`). Ahora el catálogo escribe stock con `saveProduct` → `ports.stock.apply` → `catalog/infrastructure/legacy/legacyStockOverride.ts`, sin movimiento ni lote. T13 lo reemplaza.
- **`purchase_items_sync_base_fields`:** solo en `baseline.sql:1160`, sin trigger.
- **Corrección de compra:** `supabasePurchasesRepository.ts:83-193`. PC1–PC3 se cumplen.
- **Conteo:** `supabaseInventoryRepository.ts:77-254`. I1–I7 se cumplen (`toInt` en `:15`). `start.post.ts` solo exige sesión, de acuerdo con `inventory.count` del cajero.
- **Rutas:** `server/api/purchases/*` e `inventory/*` usan `requireRole`/`requireAccessToken`; ninguna usa `defineApiHandler`.
- **Permisos:** `purchases.register` e `inventory.apply` (encargado y dueño) e `inventory.count` (también el cajero) ya existen.
- **Reservas del agente:** `server/modules/agent/app/reservations.ts`, usadas en `utils/agent.ts:103,114`, `supabaseSelectorCatalog.ts:64` y `reviewDesk.ts:282`.
- **`pg_cron`:** solo en la migración del outbox, de forma condicional. T10 usa el mismo patrón.
- **Caracterización:** no hay tests de compras, conteo ni ventas. Se reutilizan `tests/characterization/http.ts` y la conexión de `catalog/harness.ts`.

**Tareas ajustadas:**
- **T1:** además de P2–P11, PC e I, fija el efecto en stock de `create_sale` y `pay_sales_order` (la parte de F6-T1 que T3 necesita), incluida la omisión de FIFO del cobro (O6).
- **T3:** el guardado del catálogo ya no es una RPC; se adapta `legacyStockOverride.ts` a la clave nueva.
- **T7:** la ruta `purchases/create` pasa a `layers/core/server/api/` con `defineApiHandler`, sin interruptor.
- **T13:** `saveProduct` deja de escribir stock y registra el stock inicial con un `adjustment_in` del contexto `inventory`; se borra `legacyStockOverride.ts`.
- **T14:** retira `create_purchase` y la función huérfana dentro de la fase; el seed deja de llamar a la RPC.
- **Orden:** T1 → T2 → T3 → T4 → T5 → … → T15. Cada tarea es un commit de la rama `claude/fase-5-compras-inventario` y la fase sale en un solo PR.

---

## 3. Modelo de dominio

### 3.1 Entidades

| Entidad (código) | Contexto | Campos clave | Notas |
|---|---|---|---|
| `Purchase` | purchasing | `id`, `tenantId`, `locationId`, `supplierId`, `invoiceNo`, `purchaseDate`, `status` (`registered`), `clientRequestId`, `lines[]`, `total` | `total` = suma de las líneas redondeadas a 2 decimales |
| `PurchaseLine` | purchasing | `productId`, `unitName`, `qtyUom`, `factorToBase`, `qtyBase`, `unitCostUom`, `unitCostBase`, `lineTotal` | Solo `item_kind = stock_item`. Los servicios no entran a compras de inventario |
| `CostLayer` | inventory | `id`, `productId`, `locationId`, `source` (`purchase`, `adjustment`, `return`, `transfer`, `reconciliation`, `auto_balance` heredado), `sourceRef`, `layerDate`, `fifoOrder`, `qtyIn`, `qtyRemaining`, `unitCost` | Inmutable salvo `qtyRemaining` |
| `StockMovement` | inventory | `id`, `productId`, `locationId`, `type`, `qty` (con signo), `unitCost`, `refType`, `refId`, `createdBy`, `createdAt` | **Libro contable**: solo se agrega, nunca se edita ni se borra |
| `StockBalance` | inventory | `productId`, `locationId`, `onHand`, `avgCost`, `reserved`, `minStock` | **Derivado**: lo escriben solo los casos de uso de inventario. `available = onHand − reserved` |
| `Reservation` | inventory | `id`, `productId`, `locationId`, `qtyBase`, `sourceType` (`sales_order`, `quote`, `agent_operation`, `work_order`…), `sourceId`, `expiresAt?`, `status` (`active`, `consumed`, `released`, `expired`) | Reemplaza las reservas en memoria del agente |
| `InventoryCount` | inventory | `id`, `locationId`, `code`, `status` (`open`, `closed`), `lines[]` | Una sesión abierta por ubicación |
| `CountLine` | inventory | `productId`, `systemQtyAtCount`, `countedAt`, `counted`, `nonSellable`, `delta`, `reason`, `reconfirmed`, `applied`, `appliedAt` | |
| `Transfer` | inventory | `id`, `fromLocationId`, `toLocationId`, `lines[]`, `transferredAt` | Inmediata (sin estado "en tránsito") en esta fase |

Tipos de movimiento (amplían el `CHECK` actual `purchase | sale | adjust`):
- `purchase`, `purchase_correction`
- `sale`, `sale_void`, `return` (los usa la Fase 6)
- `adjustment_in`, `adjustment_out`
- `transfer_out`, `transfer_in`
- `reconciliation` (solo en la migración de datos)

### 3.2 Reglas (invariantes)

| # | Invariante |
|---|---|
| INV1 | `StockBalance.onHand` = suma de `StockMovement.qty` del producto en esa ubicación |
| INV2 | `StockBalance.onHand` = suma de `CostLayer.qtyRemaining` del producto en esa ubicación (el FIFO cuadra) |
| INV3 | `onHand >= 0` siempre (D39). Toda salida falla si no alcanza |
| INV4 | Una reserva nueva solo se crea si `available >= qty`. Un documento puede consumir **su propia** reserva |
| INV5 | Toda entrada crea un lote; toda salida consume lotes en orden FIFO (`layerDate`, luego `fifoOrder`) |
| INV6 | Los movimientos y los lotes solo se agregan; de un lote solo cambia `qtyRemaining`, con `0 <= qtyRemaining <= qtyIn` |
| INV7 | El saldo solo lo escriben los casos de uso de `inventory`, dentro del mismo `UnitOfWork` que el movimiento. El catálogo nunca escribe stock |
| INV8 | Cantidades con `Quantity` (3 decimales) y costos unitarios con `Money` (4 decimales); totales a 2 decimales (D38). Nunca `number` de JS |
| INV9 | Los ítems `service` no tienen stock: el inventario los rechaza. Los ítems `kit` se resuelven en sus componentes (lo define la Fase 3) |
| INV10 | El costo promedio se recalcula solo en las entradas, con la fórmula P5. Las salidas no lo cambian (igual que hoy) |
| INV11 | Una compra solo se corrige mientras sus lotes no fueron consumidos (D58) |

### 3.3 Eventos (outbox, §8.3)

| Evento (código) | Cuándo |
|---|---|
| `PurchaseRegistered` (CompraRegistrada) | Al registrar una compra |
| `PurchaseCorrected` | Al corregir una compra |
| `StockAdjusted` (StockAjustado) | Al aplicar una línea de conteo con delta distinto de 0 |
| `StockLow` (StockBajo) | Cuando `available` cruza hacia abajo `minStock` en una ubicación |
| `StockTransferred` | Al registrar una transferencia |
| `ReservationExpired` | Al vencer una reserva |

### 3.4 Casos de uso y qué reemplazan

| Caso de uso (código) | Reemplaza | Permiso (§10.1) |
|---|---|---|
| `registerPurchase` | RPC `create_purchase` | `purchases.register` |
| `correctPurchase` | `api/purchases/items.patch` + función huérfana `purchase_items_sync_base_fields` | `purchases.register` |
| `recordStockMovement` (interno) | Las inserciones directas en `stock_movements` de RPC y repositorios | — (solo lo llaman otros casos de uso) |
| `receiveIntoLayer` (interno) | Inserciones directas en `stock_cost_layers` | — |
| `consumeFifo` (interno) | El bucle FIFO dentro de `create_sale` (lo usa la Fase 6) | — |
| `reserveStock` / `releaseReservation` / `expireReservations` | `agent/app/reservations.ts` (solo en memoria) | Interno; lo llaman pedidos, cotizaciones y el agente |
| `startCount` / `applyCount` / `closeCount` | `supabaseInventoryRepository.ts` (`startSession`, `applyAdjustment`, `closeSession`) | `inventory.count` / `inventory.apply` / `inventory.apply` |
| `transferStock` | Nuevo | `inventory.apply` |
| `getStock` (consulta) | Lecturas de `product_catalog.stock_on_hand` | `products.view` |

---

## 4. Diseño de concurrencia

1. **Orden fijo de bloqueos.** Todo caso de uso que toque varios productos bloquea las filas de `stock_balances` **ordenadas por `(product_id, location_id)`** con `SELECT … FOR UPDATE`. Así se evitan bloqueos mutuos (deadlocks) entre dos compras o ventas con los mismos productos en distinto orden.
2. **Luego los lotes** del producto, con `FOR UPDATE` en orden FIFO (igual que `create_sale` hoy).
3. **Las decisiones se toman después de bloquear.** El delta del conteo, la disponibilidad para reservar y la validación de stock se calculan con los valores leídos **bajo bloqueo**, nunca con lecturas previas (corrige I5).
4. **Conteo con delta relativo.** Al contar una línea se guarda `systemQtyAtCount`. Al aplicar se registra `delta = counted − systemQtyAtCount` como movimiento relativo. Ejemplo: se cuentan 8 cuando el sistema decía 10 y luego se vende 1; el stock queda en 7, no en 8. Es un **cambio de comportamiento** respecto a I3; ver DP5-2.
5. **Una sesión de conteo abierta por ubicación**, garantizada con un índice único parcial (`WHERE status = 'open'`), no con consulta previa (corrige I1).
6. **Idempotencia.** `purchases.client_request_id` es único por negocio; repetir la misma petición devuelve la compra existente (doble clic, reintento de red).

**Tests de concurrencia obligatorios** (Vitest + Supabase local, con conexiones reales en paralelo):
- 20 salidas simultáneas de 1 unidad sobre un stock de 10: exactamente 10 se confirman, 10 fallan con stock insuficiente, el saldo queda en 0 e INV1 e INV2 se cumplen;
- compra y ajuste negativo simultáneos sobre el mismo producto: el resultado final es igual al de ejecutarlos en serie;
- dos reservas simultáneas por el último disponible: solo una se confirma;
- dos transacciones con los productos A y B en orden inverso: ninguna queda bloqueada (sin deadlock);
- abrir dos sesiones de conteo a la vez en la misma ubicación: solo una se crea.

---

## 5. Migración de datos a la fuente única (D20)

El objetivo es que, al terminar, se cumplan INV1, INV2 e INV3 para todos los productos.

### 5.1 Conciliación (solo lectura, T2)

Consulta de diagnóstico; se ejecuta sobre una copia local (`pnpm db:refresh`), **nunca** en staging (D43: sin datos reales) ni directo en producción:

```sql
with mov as (
  select product_id, sum(qty) as qty_movements from stock_movements group by product_id
), lay as (
  select product_id, sum(qty_remaining) as qty_layers, count(*) filter (where source = 'auto-balance') as auto_layers
  from stock_cost_layers group by product_id
)
select p.id, p.sku, p.name,
       p.stock_on_hand            as stock_products,
       ib.stock_on_hand           as stock_balances,
       coalesce(lay.qty_layers, 0)    as stock_layers,
       coalesce(mov.qty_movements, 0) as stock_movements,
       coalesce(lay.auto_layers, 0)   as auto_balance_layers,
       p.avg_cost as avg_products, ib.avg_cost as avg_balances
from products p
left join inventory_balances ib on ib.product_id = p.id
left join lay on lay.product_id = p.id
left join mov on mov.product_id = p.id
where p.stock_on_hand is distinct from ib.stock_on_hand
   or ib.stock_on_hand is distinct from coalesce(lay.qty_layers, 0)
   or ib.stock_on_hand is distinct from coalesce(mov.qty_movements, 0)
   or p.avg_cost is distinct from ib.avg_cost
   or ib.stock_on_hand < 0
order by p.name;
```

El resultado se clasifica en un informe (`docs/fases/anexos/fase-5-conciliacion.md`):

| Caso | Causa probable | Tratamiento |
|---|---|---|
| `stock_products ≠ stock_balances` | Escritura parcial (I5) o `upsert_product_catalog` | La verdad es `inventory_balances`: es lo que valida la venta hoy |
| `stock_layers < stock_balances` | Ajuste positivo sin lote (I4), compra corregida (PC3), stock fijado desde el catálogo | Lote `reconciliation` por la diferencia, al costo de D41 |
| `stock_layers > stock_balances` | Salida sin consumo FIFO | Agotar la diferencia en los lotes. Registrar movimiento de conciliación únicamente por la diferencia independiente entre movimientos y saldo. |
| `stock_movements ≠ stock_balances` | Stock fijado sin movimiento | Movimiento `reconciliation` por la diferencia |
| Productos con stock fraccionado truncado | I2 | Revisar con el dueño; puede requerir un conteo físico |

**Antes de migrar, el dueño revisa y aprueba el informe.** Si las diferencias son grandes, se recomienda un **conteo físico** de los productos afectados y que la conciliación use ese valor.

### 5.2 Migración (T4)

1. Respaldo (`pnpm db:backup`).
2. Tabla `stock_reconciliation_log` con: producto, ubicación, valores anteriores (los cuatro), acción tomada y movimiento o lote creado. Permite auditar y preparar la recuperación.
3. Por cada producto con diferencias, dentro de una transacción: movimientos `reconciliation` y ajustes de lotes hasta cumplir INV1 e INV2 contra el saldo de `inventory_balances`.
4. Verificar INV1–INV3 por negocio, producto y ubicación según §5.3. Registrar por separado las diferencias de las columnas históricas de producto.
5. `products.stock_on_hand` y `products.avg_cost` **dejan de leerse** en esta fase: la vista `product_catalog` y el POS leen el saldo. La columna **se elimina en la Fase 6 (T12)**, porque `create_sale` y `pay_sales_order` la siguen escribiendo hasta entonces.

---

### 5.3 Conciliación permanente por ubicación

Para cada clave `(tenant_id, product_id, location_id)` presente en saldos, movimientos o lotes, calcular por separado el saldo, la suma de movimientos con signo y la suma restante de lotes. Unir los tres resultados ya agregados por la clave completa para evitar multiplicar filas. Señalar un saldo ausente con actividad, cantidades negativas o diferencias entre las tres magnitudes. Probar un producto repartido entre dos ubicaciones y un descuadre en una sola de ellas. El control sigue funcionando al retirar las columnas históricas de `products`.

## 6. Tareas en orden

### F5-T1 — Tests de caracterización de compras e inventario
- **Objetivo:** fijar el comportamiento actual (P1–P11, PC1–PC3, I1–I7) antes de reemplazarlo.
- **Archivos:** `tests/characterization/purchases.test.ts`, `tests/characterization/inventory-count.test.ts`, `supabase/seed.sql` (casos de prueba).
- **Pasos:**
  1. Por cada regla P, un test contra la RPC `create_purchase` en Supabase local: unidades con factor, promedio ponderado, lote, movimiento, total.
  2. Tests que **documenten los defectos** PC2, PC3, I2, I4 e I5. Se marcan como «comportamiento que se corrige a propósito» y se invierten en T8 y T9.
- **Terminado cuando:** los tests pasan contra la implementación actual y cada uno cita su regla (P1…, I1…).
- **Implementado (2026-12-05):** `tests/characterization/inventory/`:
  - `purchases.test.ts` (P1–P11) llama a la RPC como cada usuario del seed, dentro de una transacción que se revierte (`harness.ts`).
  - `purchaseCorrection.test.ts` (PC1–PC3) e `inventoryCount.test.ts` (I1–I7) llaman a las rutas heredadas con la sesión del seed; confirman y borran lo creado (`routes.ts`).
  - `saleStock.test.ts`: efecto en stock de `create_sale` (FIFO y lote `auto-balance`) y de `pay_sales_order` sin FIFO (O6).
  - Defectos fijados a propósito: PC2, PC3, I2, I3/I5, I4, I6 y O6. I5 concurrente no es determinista con las rutas; lo cubren los tests de concurrencia de T6.
  - El seed ya tenía los casos necesarios; no se modificó.

### F5-T2 — Informe de conciliación
- **Objetivo:** conocer el descuadre real antes de migrar (§5.1).
- **Archivos:** `scripts/stock-reconciliation-report.mjs` (solo lectura), `docs/fases/anexos/fase-5-conciliacion.md`.
- **Pasos:** ejecutar la consulta sobre una copia local, clasificar por caso, estimar el impacto en valor (`diferencia × costo`) y presentarlo al dueño.
- **Terminado cuando:** el dueño aprobó el tratamiento de cada caso, o pidió un conteo físico.
- **Implementado (2026-12-05):** la consulta es `scripts/audit/stock-reconciliation.sql` y no `.mjs`: es SQL de solo lectura, igual que la auditoría de F4-T2. En el seed local devuelve 0 filas. El [informe](anexos/fase-5-conciliacion.md) deja la ejecución en producción y la aprobación del dueño para la publicación (§2.1).

### F5-T3 — Migración de esquema (aditiva)
- **Objetivo:** preparar las tablas sin romper las RPC heredadas.
- **Archivos:** `supabase/migrations/<ts>_inventory_domain_schema.sql`.
- **Pasos:**
  1. `location_id` (por defecto, la ubicación principal del negocio) en `inventory_balances`, `stock_cost_layers`, `stock_movements`, `purchases` e `inventory_count_sessions`. Índices `(tenant_id, product_id, location_id)`.
  2. Clave de saldo `(tenant_id, product_id, location_id)`. Adaptar juntos los `ON CONFLICT`, filtros y escrituras de `create_purchase`, `create_sale`, `pay_sales_order`, el guardado del catálogo y los upserts del conteo que sigan activos. Inventariar los demás consumidores en la versión desplegada. En el cobro heredado, consumir los lotes FIFO y registrar las asignaciones y costo real en la transacción del pedido. Caracterizar antes con F6-T1 e invertir entonces la expectativa O6. Probar compra, venta directa, pedido y conteo antes y después.
  3. Ampliar el `CHECK` de `movement_type` (§3.1) y los valores de `stock_cost_layers.source`.
  4. Tabla `stock_reservations` (§3.1) con índices `(tenant_id, product_id, location_id) WHERE status = 'active'` y `(expires_at) WHERE status = 'active'`.
  5. Columna `reserved` en el saldo, o vista que la calcule (decidir en la validación según rendimiento).
  6. `purchases.client_request_id` + `UNIQUE (tenant_id, client_request_id)`; `purchases.location_id`; `purchases.status`.
  7. `inventory_count_items.system_qty_at_count` y `counted_at`; índice único parcial de sesión abierta por ubicación.
  8. Índices de fecha del plan (`purchases.purchase_date`, `stock_movements(movement_type, created_at)`).
  9. RLS por negocio en las tablas nuevas.
- **Terminado cuando:** las migraciones aplican limpias en CI y los tests de caracterización de compras y ventas siguen en verde.
- **Implementado (2026-12-05):** `20261206034533_inventory_domain_schema.sql`, con su rollback en `supabase/rollbacks/`.
  - **Ubicación.** `location_id` NOT NULL con FK compuesta a `locations`. El trigger `set_default_location` la completa con `default_location_id(tenant_id)` si no llega, así que los escritores heredados y el seed no cambian.
  - **Saldo.** La PK pasa a `(tenant_id, product_id, location_id)`.
  - **RPC heredadas.** `create_purchase`, `create_sale` y `pay_sales_order` son copias literales de su versión vigente, con dos cambios: el `ON CONFLICT` nuevo y el filtro por la ubicación principal en saldos y lotes. `pay_sales_order` además consume FIFO, registra `sale_cost_allocations` y usa el costo FIFO en el movimiento: O6 queda invertido en `saleStock.test.ts`.
  - **Escritores en TypeScript.** `legacyStockOverride.ts` y el upsert del conteo heredado usan la clave nueva. El test I7 cierra y reabre la sesión del seed, porque ahora hay una sola sesión abierta por ubicación.
  - **Pasos 3 a 8.** Tipos de movimiento, orígenes de lote, `stock_reservations` (solo `app_backend`, con `tenant_guard`), `client_request_id` y `status` de compras, columnas del conteo, índice de sesión abierta e índices de fecha. `reserved` se calcula (§2.1).
  - **Pendiente para T11.** Los lectores que unen el saldo solo por `product_id` (la vista `product_catalog`, `drizzleCatalogRepository.ts` y los reportes) duplicarían filas con una segunda ubicación. Se corrigen antes de habilitar las transferencias.

### F5-T4 — Migración de datos a la fuente única
- **Objetivo:** cumplir INV1–INV3 en todos los productos (§5.2).
- **Archivos:** `supabase/migrations/<ts>_stock_reconciliation.sql`; tabla `stock_reconciliation_log`.
- **Pasos:** ensayo completo en local con copia de producción, luego en producción con respaldo previo.
- **Terminado cuando:** el control de §5.3 cuadra en producción y el log registra cada corrección.
- **Implementado (2026-12-05):** `20261206035025_stock_reconciliation.sql` crea `stock_reconciliation_log` (RLS sin políticas: solo el dueño de la base) y `reconcile_stock()`. **Aplicar la migración no concilia nada**: la función se ejecuta a mano, con la tienda cerrada, tras aprobar el informe de T2 y respaldar (D44).
  - La verdad es el saldo. Los movimientos y lotes se corrigen por (negocio, producto, ubicación), con los tratamientos de §5.1: movimiento `reconciliation`; lote al último costo de compra o al promedio (D41); los lotes sobrantes se agotan en orden FIFO.
  - Un saldo negativo no se toca y queda registrado para un conteo físico. La diferencia con `products.stock_on_hand` solo se registra.
  - Es idempotente: una segunda ejecución solo vuelve a encontrar lo que no puede corregir.
  - Ensayo: `tests/integration/inventory/reconciliation.test.ts`. En el seed local no hay nada que conciliar (T2).
  - El criterio «cuadra en producción» pasa a la publicación (§2.1).

### F5-T5 — Dominio de inventario (puro)
- **Objetivo:** entidades y reglas de §3 sin infraestructura.
- **Archivos:** `layers/core/server/contexts/inventory/domain/{CostLayer,StockBalance,StockMovement,Reservation,InventoryCount}.ts`, `domain/fifo.ts` (consumo FIFO puro), `domain/averageCost.ts`, tests en `tests/unit/inventory/`.
- **Pasos:**
  1. `consumeFifo(layers, qty)` devuelve las asignaciones (lote, cantidad, costo) o falla por stock insuficiente.
  2. `applyInbound(balance, qty, unitCost)` con la fórmula P5.
  3. Reglas INV3–INV10 con `Money`/`Quantity`.
  4. Tests por invariante, más casos con cantidades fraccionadas y varios lotes.
- **Terminado cuando:** cobertura de 100% de ramas en `domain/` y ningún import fuera de `shared/domain`.
- **Implementado (2026-12-05):** en `contexts/inventory/domain/` hay tres archivos en lugar de uno por entidad:
  - `model.ts`: tipos `StockBalance`, `CostLayer`, `Allocation`, `MovementType` e `ItemKind`;
  - `stock.ts`: `applyInbound` (P5), `applyOutbound` (INV3), `consumeFifo` (INV5), `assertAvailable` (INV4), `assertStockItem` (INV9) y `countDelta` (D59);
  - `errors.ts`: «Stock insuficiente para …», el mensaje de `create_sale`.
  - Los costos unitarios son cadenas numéricas con 4 decimales y redondeo half-up, como `numeric(12,4)`. Las reservas, los conteos y `StockLow` se modelan en sus tareas (T9, T10 y T12).
  - Tests: `tests/unit/inventory/domain.test.ts`, con 100 % de ramas.

### F5-T6 — Adaptador de inventario y bloqueos
- **Objetivo:** persistir con Drizzle dentro del `UnitOfWork`, con el diseño de §4.
- **Archivos:** `contexts/inventory/infrastructure/drizzleInventoryRepository.ts`, `contexts/inventory/application/ports.ts`, `tests/integration/inventory/concurrency.test.ts`.
- **Pasos:** bloqueos ordenados; métodos `lockBalances(productIds, locationId)`, `lockLayers`, `appendMovement`, `appendLayer`, `updateLayerRemaining`, `saveBalance`; todos los tests de concurrencia de §4.
- **Terminado cuando:** los 5 tests de concurrencia pasan 20 veces seguidas sin fallos intermitentes.
- **Implementado (2026-12-05):**
  - `application/ports.ts`: `InventoryRepository` con los métodos del plan, más `defaultLocation`.
  - `application/stock.ts`: `receive` (lote, movimiento y promedio) e `issue` (INV3, FIFO y movimiento al costo FIFO). Son los bloques internos `receiveIntoLayer`, `recordStockMovement` y `consumeFifo` de §3.4.
  - `infrastructure/drizzleInventoryRepository.ts`:
    - `lockBalances` crea los saldos que faltan y los bloquea ordenados por producto;
    - `lockLayers` bloquea en orden FIFO;
    - `saveBalance` mantiene la copia en `products` para la ubicación principal hasta la Fase 6.
  - `tests/integration/inventory/concurrency.test.ts` cubre 3 de los 5 tests de §4: 20 salidas sobre 10, entrada y salida a la vez, y orden inverso sin deadlock. Pasó 20 veces seguidas. La carrera de reservas va en T10 y la de sesiones abiertas en T9, con sus casos de uso.

### F5-T7 — `registerPurchase`
- **Objetivo:** reemplazar `create_purchase` con paridad total, más el permiso y la idempotencia.
- **Archivos:** `contexts/purchasing/{domain,application,infrastructure}/…`, `layers/core/server/api/purchases/create.post.ts` (con `defineApiHandler({ permission: 'purchases.register', body })`), esquema zod en `shared/`.
- **Pasos:**
  1. Caso de uso: valida, convierte unidades (Fase 3), crea compra y líneas, llama a `receiveIntoLayer`, `recordStockMovement` y `applyInbound`, y publica `PurchaseRegistered`. Todo en un `UnitOfWork`.
  2. Interruptor `ENGINE_REGISTER_PURCHASE=db|domain`.
  3. Los tests P2–P10 corren contra ambos motores y dan el mismo resultado.
  4. Cambios intencionales: P1 pasa a exigir permiso; P11 admite fecha de compra opcional (no futura).
- **Terminado cuando:** paridad P2–P10 en verde con `domain`; en producción con `domain` durante al menos 2 semanas sin incidentes.
- **Implementado (2026-12-05), sin interruptor (§2.1):**
  - **Contexto `purchasing`.**
    - `domain/purchase.ts`: líneas como P3, P7 y P10. El costo base va a precisión completa y `numeric(12,4)` lo redondea al guardarlo; el promedio lo usa sin redondear, igual que la RPC. La fecha no puede ser futura.
    - `application/registerPurchase.ts`: idempotencia por `client_request_id`, también ante dos peticiones simultáneas (`ON CONFLICT DO NOTHING`).
    - `infrastructure/`: el repositorio Drizzle y `StockReceiver`, que entra el stock con `receive` del contexto `inventory` (un lote y un movimiento por línea, con saldos bloqueados en orden). Publica `PurchaseRegistered`.
  - **Unidades.** `makeProductUnits` pasa de `pricing` al catálogo, su dueño, y precios y compras lo importan por el índice de `catalog`.
  - **Ruta.** `layers/core/server/api/purchases/create.post.ts` con `purchases.register` y `shared/schemas/purchasing.ts` (costo con hasta 4 decimales). Se borran la ruta heredada y `createPurchase` del módulo. La respuesta agrega `id`.
  - **Tests.**
    - `tests/integration/purchasing/parity.test.ts`: la RPC y el dominio dejan las mismas líneas, totales, lotes, movimientos, saldo y copia en `products` (P2–P10).
    - `route.test.ts`: permiso, idempotencia, fecha pasada y futura, servicios (INV9), producto ajeno y entrada inválida.
    - La caracterización de corrección y conteo ya compra con la ruta nueva.
  - **Mensajes.** Los de validación cambian a la forma con tilde: «Cantidad inválida» y «Costo inválido».

### F5-T8 — `correctPurchase`
- **Objetivo:** corregir compras sin descuadrar nada (reemplaza PC1–PC3).
- **Archivos:** `contexts/purchasing/application/correctPurchase.ts`, `api/purchases/items.patch.ts`.
- **Pasos:**
  1. Regla INV11 (D58): solo se corrigen líneas cuyo lote **no fue consumido** (`qtyRemaining = qtyIn`).
  2. Bajo bloqueo, revertir la entrada original mediante un movimiento compensatorio y dejar su lote con restante cero. Registrar la entrada sustitutiva con otro lote y movimiento asociados al mismo documento de corrección. Conservar línea y costo originales y la referencia entre versiones; adaptar la unicidad histórica por `purchase_item_id` para distinguir la entrada original de sus correcciones. Recalcular saldo y promedio, y publicar `PurchaseCorrected` en la misma transacción. Un reintento reconoce la corrección ya aplicada.
  3. Si el lote ya se consumió, el error explica la alternativa: un ajuste de inventario, o una devolución a proveedor cuando exista.
  4. Invertir los tests de defecto PC2 y PC3 de T1.
- **Terminado cuando:** corregir una compra mantiene INV1, INV2 e INV10 (test de integración).
- **Implementado (2026-12-05):**
  - **Migración** `20261206040440_purchase_corrections.sql`. La unicidad por `purchase_item_id` pasa a «un solo lote con saldo por línea» (índice parcial). La tabla `purchase_item_corrections` guarda la versión anterior de cada línea en `previous`.
  - **`correctPurchase`.** La línea guarda la versión vigente. Por cada línea cambiada, bajo bloqueo:
    - `reverseReceipt` exige que el lote no se haya consumido (INV11), lo deja en 0 y registra `purchase_correction` negativo;
    - `receive` crea el lote sustituto con la fecha original y otro `purchase_correction` positivo;
    - el promedio se revierte con la inversa de P5 (`reverseInbound`) y se recalcula con P5.
  - **Reintentos.** Una línea igual a la pedida se omite, así que un reintento no cambia nada. Publica `PurchaseCorrected`.
  - **Ruta y limpieza.** Ruta `layers/core/server/api/purchases/items.patch.ts` con `purchases.register`. Se borran la ruta heredada y `updatePurchaseItems`; el módulo heredado solo conserva `getPage`.
  - **Lote consumido.** Responde 409 con la alternativa: un ajuste de inventario.
  - **Tests.** PC2 y PC3 quedan invertidos en `purchaseCorrection.test.ts`, que cubre INV1, INV2 e INV10, el reintento, D58 y la validación.

### F5-T9 — Conteos de inventario
- **Objetivo:** `startCount`, `applyCount` y `closeCount` atómicos, con decimales y FIFO.
- **Archivos:** `contexts/inventory/application/{startCount,applyCount,closeCount}.ts`, `api/inventory/{start,apply,close}.post.ts`.
- **Pasos:**
  1. `startCount` por ubicación (índice único parcial).
  2. Al contar una línea se guarda `systemQtyAtCount` (§4.4).
  3. `applyCount`: delta relativo (DP5-2). Si el delta es negativo, `consumeFifo` + `adjustment_out`. Si es positivo, lote nuevo con el **último costo de compra** del producto en esa ubicación, o el promedio si nunca se compró (D41), + `adjustment_in`.
  4. `Quantity` con decimales (corrige I2).
  5. `nonSellable` (DP5-3): propuesta, se registra como salida `adjustment_out` con motivo «no vendible» si el dueño lo confirma.
  6. Publica `StockAdjusted` y, si corresponde, `StockLow`.
  7. Invertir los tests de defecto I2, I4 e I5.
- **Terminado cuando:** un conteo aplicado mantiene INV1–INV3 con cantidades fraccionadas, y el test de «venta entre el conteo y la aplicación» da el resultado de §4.4.
- **Implementado (2026-12-05), sin migración (las columnas del conteo ya eran `numeric(12,3)`):**
  - `contexts/inventory/application/counts.ts` contiene `startCount`, `applyCount` y `closeCount`. `infrastructure/drizzleCountRepository.ts` implementa la persistencia; `makeCountPorts` suma el conteo y los eventos a los puertos de inventario.
  - **`startCount`** usa `ON CONFLICT DO NOTHING` sobre el índice parcial: de dos aperturas simultáneas solo una crea la sesión.
  - **`applyCount`** bloquea el saldo y aplica `counted − system_qty_at_count` (D59). Si la pantalla no envía ese valor, usa el stock actual.
    - Un faltante sale por FIFO (`adjustment_out`); un sobrante entra como lote `adjustment` al último costo de compra o, si no lo hay, al promedio (D41), con `adjustment_in`.
    - Lo no vendible sale después con `adjustment_out` (DP5-3).
    - Publica `StockAdjusted`.
  - **Cambio de comportamiento.** Cada aplicación guarda la línea aunque la diferencia sea 0; antes respondía `changed: false`.
  - **Rutas** en `layers/core/server/api/inventory/`: `start` con `inventory.count`, y `apply` y `close` con `inventory.apply`. Se borran las heredadas; el módulo heredado solo conserva `getPage`.
  - **Pantalla.** `app/pages/inventory.vue` envía `system_qty_at_count` con el stock que mostró y conserva 3 decimales.
  - **Tests.** I2–I6 quedan invertidos en `inventoryCount.test.ts`: decimales, FIFO, §4.4, D41, no vendible y la carrera de dos aperturas. Es el test 5 de §4.
  - `StockLow` llega en T12.

### F5-T10 — Reservas persistentes
- **Objetivo:** reemplazar las reservas en memoria del agente (`agent/app/reservations.ts`, usadas en `salesAgent.ts`, `llmSalesSelector.ts` y `utils/agent.ts`).
- **Archivos:** `contexts/inventory/application/{reserveStock,releaseReservation,expireReservations}.ts`; migración con un job de `pg_cron` cada minuto que llama a la expiración (D23).
- **Pasos:**
  1. `reserveStock` valida `available` bajo bloqueo (INV4).
  2. `releaseReservation` y `consumeReservation` (este último lo usa la venta en la Fase 6).
  3. La expiración publica `ReservationExpired`.
  4. `getStock` devuelve `onHand`, `reserved` y `available`.
  5. **El agente adopta las reservas persistentes en la Fase 6 (F6-T10)**, junto con `registerSale`. Aquí solo se construye y prueba la capacidad.
- **Terminado cuando:** test de carrera de reservas en verde; una reserva vencida libera stock en menos de 2 minutos.
- **Implementado (2026-12-06):**
  - `application/reservations.ts` reúne `reserveStock`, `releaseReservation`, `consumeReservation`, `expireReservations` y `getStock`; el adaptador es `drizzleReservationRepository.ts`.
  - `reserveStock` bloquea el saldo y valida `available` (INV4). `reserved` suma las reservas activas que aún no vencen, así que **una reserva vencida libera el stock en el acto**, sin esperar al barrido.
  - Barrido (`reservationSweep.ts`): `expire_due_reservations()`, con `security definer` porque el tick no tiene usuario de ningún negocio, marca `expired` y el backend publica `ReservationExpired` en la misma transacción.
    - No crea un job nuevo: lo llama cada minuto el tick de pg_cron que ya llega a `/api/internal/outbox/dispatch`.
  - `issue` todavía no descuenta lo reservado: la venta consumirá su propia reserva (INV4) en la Fase 6, cuando pase al dominio.
  - Tests en `tests/integration/inventory/reservations.test.ts`: carrera por el último disponible, liberar y consumir, vencimiento y servicio.

### F5-T11 — Transferencias entre ubicaciones
- **Objetivo:** capacidad del núcleo (D7), sin interfaz visible mientras cada negocio tenga una sola ubicación.
- **Archivos:** `contexts/inventory/application/transferStock.ts`, `api/inventory/transfer.post.ts`.
- **Pasos:** en una transacción: `consumeFifo` en origen + `transfer_out`; en destino, un lote **por cada asignación** (conserva el costo exacto de cada lote) + `transfer_in`. Recalcula el promedio en destino. Publica `StockTransferred`.
- **Implementado (2026-12-06):**
  - `transferStock` valida que ambas ubicaciones estén activas, sean del negocio y sean distintas.
  - Bloquea los dos saldos en orden de id de ubicación (§4.1), y los movimientos comparten `ref_table = 'stock_transfer'` y un `transferId`.
  - La ruta `POST /api/inventory/transfer` exige `inventory.apply`.
  - `tests/integration/inventory/transfers.test.ts` cubre INV1, INV2 y el valor en ambas ubicaciones, transferencias opuestas a la vez y ubicaciones inválidas.
- **Terminado cuando:** test de integración con dos ubicaciones: INV1 e INV2 se cumplen en ambas y el valor total del inventario no cambia.

### F5-T12 — Evento `StockLow`
- **Objetivo:** aviso de stock bajo para otros módulos (notificaciones, reposición).
- **Archivos:** `contexts/inventory/domain/stockLow.ts`, emisión dentro de las salidas.
- **Terminado cuando:** una salida que cruza `minStock` deja exactamente un evento en el outbox, y una que ya estaba por debajo no lo repite.
- **Implementado (2026-12-06):**
  - `domain/stockLow.ts` (`crossesMinStock`): la salida lleva el stock desde arriba del mínimo hasta el mínimo o por debajo. Con mínimo 0 no avisa.
  - `issue` publica `StockLow` con el saldo y el mínimo de esa ubicación.
  - `InventoryPorts` trae un único publicador de eventos para el negocio de la transacción. Conteos y transferencias dejan de recibir `tenantId`.
  - Tests: el caso unitario y el de `concurrency.test.ts`.

### F5-T13 — El catálogo deja de escribir stock
- **Objetivo:** cumplir INV7. Coordinado con la Fase 3: si `saveProduct` ya no escribe stock, aquí solo se verifica.
- **Archivos:** `contexts/catalog/application/saveProduct.ts`; la vista `product_catalog` (o la vista liviana de la Fase 7) lee el saldo.
- **Pasos:**
  1. Quitar `p_stock_on_hand` y `p_avg_cost` del guardado de producto.
  2. El stock inicial de un producto nuevo se registra como **ajuste de entrada** (lote + movimiento), con el costo indicado.
- **Terminado cuando:** buscar escrituras a `stock_on_hand` fuera de `contexts/inventory` y de las RPC heredadas de venta no da resultados.
- **Implementado (2026-12-06):**
  - `saveProduct` recibe `initialStock` e `initialCost` (`p_initial_stock` y `p_initial_cost`) y solo los usa al crear.
  - `catalog/infrastructure/productStock.ts` copia el mínimo al saldo y registra el stock inicial con `receive` (`adjustment_in` con lote `adjustment`) del contexto `inventory`. Se borró `legacyStockOverride.ts`.
  - En `products.vue` el stock y el costo quedan de solo lectura al editar («se corrige con un conteo»). `QuotesView.vue` deja de enviar un costo sin stock.
  - La búsqueda de escrituras de `stock_on_hand` fuera de `contexts/inventory` solo encuentra las RPC heredadas de venta y pedido (Fase 6).
  - Tests: C10/C11 invertidos, B2, `drizzleCatalog.test.ts` y la unidad de `saveProduct`.

### F5-T14 — Retiro de lo reemplazado
- **Objetivo:** que no quede lógica de compras o inventario fuera del dominio.
- **Pasos:**
  1. Tras el periodo estable, quitar el interruptor y eliminar la RPC `create_purchase`.
  2. Eliminar la función huérfana `purchase_items_sync_base_fields`.
  3. Eliminar `server/modules/purchases/**` y `server/modules/inventory/**` (los reemplazan los contextos).
  4. Ejecutar a diario §5.3 y alertar por negocio y ubicación. Probar un recorrido de compra → venta directa → cobro de pedido que conserve INV1–INV3 y el costo FIFO de las salidas.
- **Terminado cuando:** `create_purchase` no existe en la BD y el job de invariantes lleva 7 días sin alertas.
- **Implementado (2026-12-06):**
  - Se eliminaron `server/modules/purchases/**` y `server/modules/inventory/**`.
  - Las lecturas de página pasan a `inventoryPage` y `purchasesPage` (infraestructura de cada contexto) con la misma forma de datos.
    - `GET /api/inventory/page` exige `inventory.count`.
    - `GET /api/purchases/page` exige `purchases.register`, como su pantalla.
    - Las prueba `tests/integration/inventory/pages.test.ts`.
  - Se borró `purchase_items_sync_base_fields` (migración `20261206163722`).
  - `product_catalog` y `findByName` leen el saldo de la ubicación principal: con dos ubicaciones ya no duplican productos.
  - **Se hace al publicar**, con permiso:
    - borrar `create_purchase` en una migración aparte y última, cuando producción use `registerPurchase`. Hasta entonces sostiene los tests de paridad;
    - programar a diario la consulta de §5.3 (`scripts/audit/stock-reconciliation.sql`) con alerta por negocio y ubicación;
    - el recorrido compra → venta → cobro con FIFO, junto con la Fase 6.

### F5-T15 — Cierre de fase
- **Pasos:** completar el «Registro de cambios»; actualizar `arquitectura.md` si hubo decisiones nuevas; pasar el estado a **Terminada**; validar la Fase 6.

### Pendientes de la revisión del supervisor (2026-12-05)

Se resuelven antes del PR de la fase. El supervisor revisa una sola vez, al cerrar la fase.

**Importantes (resueltos el 2026-12-06):**
1. **T5 `applyInbound`, paridad P5.** Ya pondera con el costo base exacto. Lo cubre un caso unitario: 10 a 2 + 24 a 10/12 da 1,1765.
2. **T6, orden de despliegue.** `issue` rechaza si los lotes no cubren aunque el saldo alcance: **`reconcile_stock()` se ejecuta antes de pasar rutas al dominio**. Está anotado en la migración y lo prueba `concurrency.test.ts` (rechazo y éxito tras conciliar).
3. **T4 `reconcile_stock`.**
   - Bloquea saldos, lotes y movimientos (`share row exclusive`).
   - Revoca la función a `app_backend` y `service_role`, y el registro a `anon`, `authenticated` y `service_role`.
   - Registra `run_id`, `missing_balance` y `product_stock_diff`. Las filas informativas ya registradas no se repiten.
   - Pendiente opcional: filtros `p_tenant` y `p_products`.
4. **T3.**
   - Los `CHECK` de `movement_type` y `source` se crean `not valid`.
   - La consulta de T2 lista las sesiones abiertas duplicadas y los valores fuera de los `CHECK`.
   - `stock_reservations` revocada a `anon` y `authenticated`; `set_default_location` con `search_path`.
5. **T2.** `keys` incluye productos con stock o costo en `products`. «Fraccionado» marca la diferencia fraccionaria con movimientos o lotes. El anexo ya exigía permiso para `db:refresh`.
6. **T7 y T8.**
   - Hay test de idempotencia simultánea, y `purchases.vue` envía `client_request_id`.
   - `refreshTotal` suma sin redondear por línea (P10).
   - La corrección bloquea saldos en la ubicación de la compra y la fila de la compra (`FOR UPDATE`).
   - `purchase_item_corrections` con `ON DELETE RESTRICT` y revocada.
   - El reintento de la corrección ya estaba cubierto. El test de venta frente a corrección queda para la Fase 6, cuando la venta pase al dominio.
   - T9 tampoco repite un ajuste: el reintento de una línea de conteo responde la línea aplicada.

**Observaciones del PR (2026-12-06):**
- Resuelto: un reintento sin `system_qty_at_count` ya no sobrescribe la línea aplicada.
- Abierto: la transferencia recalcula el promedio en destino una vez por lote, con un redondeo por paso. Falta un test que lo compare con una sola pasada.

**Menores (abiertos al cerrar la fase; ya resueltos: `receive` e `issue` en el glosario e INV4 pospuesto a la Fase 6):**
7. **T1.**
   - P10 no discrimina el redondeo por línea: usar tres líneas de 0,004, que dan 0,00 frente a 0,01.
   - P8 sin `layer_date` y P9 sin `ref_id`.
   - Barrido por prefijo de SKU en `beforeAll` e `if (product)` en `afterAll`.
   - Fila P1 de §1.1, que ya valida el rol.
   - I7 debe restaurar la sesión del seed con sus valores originales.
8. **T0.**
   - Alinear con §2.1 el cuerpo de T7 y T14 y el riesgo que aún menciona interruptor, 2 semanas y 7 días.
   - Registrar una decisión Dxx «sin interruptor antes de publicar» en `arquitectura.md`.
   - La migración que borra `create_purchase` (T14) va última y aparte, y solo se marca al publicar.
9. **T6.**
   - `receive` e `issue` no están en el glosario: añadirlos o renombrarlos.
   - Validar `qty > 0` y costo `>= 0`.
   - El índice de `inventory` exporta de la infraestructura solo `makeInventoryPorts`, y quitar `BasePricePort` si no tiene uso.
   - El orden de bloqueo de las RPC heredadas es distinto: anotarlo como riesgo transitorio.
   - Faltan tests: producto de otro negocio, servicio o kit, copia en `products` solo en la ubicación principal, entrada fraccionada.
10. **T5.**
    - `consumeFifo` reordena por fecha en milisegundos, y el SQL usa microsegundos: que ordene solo el adaptador.
    - INV4, «un documento consume su propia reserva», está sin modelar.
    - Falta `adjust` heredado en `MovementType`.
    - `cost()` está duplicado con `pricing`: moverlo a `shared/domain`.
11. **T9 (autorrevisión pedida).** D59 bajo bloqueo, D41 por ubicación, DP5-3 después del delta y coherente con la pantalla, línea en snake_case, permisos y filtros por negocio.

---

## 7. Cómo verificar

```bash
pnpm vitest run tests/unit/inventory tests/unit/purchasing
```

```bash
pnpm vitest run tests/characterization/purchases.test.ts tests/characterization/inventory-count.test.ts
```

```bash
for i in $(seq 20); do pnpm vitest run tests/integration/inventory || break; done
```

- El control de §5.3 devuelve cero diferencias en local, staging y producción.
- Prueba manual en staging (Playwright): registrar compra → vender → contar con diferencia → corregir compra no consumida → transferir. El valor del inventario cuadra en cada paso.

---

## 8. Cómo volver atrás

- Antes de volver a `ENGINE_REGISTER_PURCHASE=db`, demostrar en staging que el motor anterior respeta claves de reintento, movimientos y lotes ya emitidos. Si pierde esas garantías, corregir hacia adelante.
- **Esquema:** T3 cambia la clave de saldos. Coordinar su reversión con todos los lectores, escritores y claves `ON CONFLICT`. Con varias ubicaciones operativas, conservar la clave nueva y corregir hacia adelante.
- **Datos:** con operaciones posteriores, usar `stock_reconciliation_log` para calcular y verificar compensaciones por negocio, producto y ubicación. Dentro de la ventana previa a reabrir se puede restaurar el respaldo verificado de D44.
- **Conteos y correcciones:** no tienen motor heredado al que volver. Por eso T8 y T9 se publican solo con sus tests de integración en verde y primero en staging.

---

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| La conciliación revela diferencias grandes de stock o valor | Informe aprobado por el dueño antes de migrar; conteo físico de los productos afectados |
| Un escritor sigue usando el saldo antiguo | Inventario de escrituras en F5-T3 y pruebas de compra, cobro, pedido, catálogo y conteo con la clave compuesta. |
| Deadlocks con varios productos | Orden fijo de bloqueos + test específico |
| Cambio de comportamiento del conteo (delta relativo) confunde al usuario | Mostrar en pantalla «sistema al contar», «contado» y «diferencia aplicada»; confirmar DP5-2 |
| Las cantidades fraccionadas truncadas hoy ya alteraron el stock real | Detectarlas en el informe de conciliación; conteo físico |
| Coexistencia de la RPC `create_sale` (heredada) con el dominio de inventario | Ambos usan los mismos bloqueos (`inventory_balances FOR UPDATE`) y las mismas tablas; el job de invariantes detecta descuadres |

---

## 10. Decisiones pendientes para la validación de inicio

| # | Pregunta | Propuesta |
|---|---|---|
| DP5-1 · **Resuelta: D58** | ¿Se puede corregir una compra cuyos lotes ya se consumieron? | **No.** Solo líneas no consumidas; para lo demás, ajuste o devolución a proveedor. Corregir costos ya consumidos cambiaría la rentabilidad de ventas pasadas |
| DP5-2 · **Resuelta: D59** | ¿El conteo aplica un delta relativo al stock del momento del conteo, o fija el valor absoluto como hoy? | **Delta relativo** (§4.4) |
| DP5-3 · **Resuelta (§2.1)** | ¿Qué hacer con `non_sellable` del conteo? | Salida `adjustment_out` con motivo «no vendible» |
| DP5-4 · **Resuelta (§2.1)** | ¿«Devolución a proveedor» entra en esta fase? | No; documentarla como caso de uso futuro de `purchasing` |

---

## 11. Registro de cambios

| Fecha | Cambio | Motivo |
|---|---|---|
| 2026-12-06 | Cierre en desarrollo (T9 a T15).<ul><li>Pendientes importantes del supervisor resueltos.</li><li>Reservas, transferencias, `StockLow` y stock inicial como ajuste.</li><li>Retiro de los módulos heredados.</li><li>D68 «sin interruptor».</li><li>Al publicar, con permiso: conciliación, borrado de `create_purchase` y job diario de §5.3.</li><li>Los pendientes menores 7 a 11 quedan para la revisión del PR o una tarea de limpieza.</li></ul> | F5-T15 |
| 2026-12-05 | Validación de inicio (§2.1): sin interruptor, DP5-3 y DP5-4 resueltas, referencias al código vigente y tareas ajustadas. | F5-T0 |
| 2026-11-18 | Se corrige FIFO en el cobro heredado antes de la conciliación y se especifican las correcciones trazables de compras. | Revisión de arquitectura v1.4 |
| 2026-11-18 | Consolidación: DP5-1 y DP5-2 resueltas (D58, D59). **F6-T1 (tests de caracterización de ventas y pedidos) se ejecuta al inicio de esta fase**, antes de cambiar la clave de `inventory_balances`. `create_purchase` ya exige dueño o encargado desde F0-T9. | Decisiones del usuario y orden entre fases |
| 2026-11-18 | Documento inicial | Plan de fases |
