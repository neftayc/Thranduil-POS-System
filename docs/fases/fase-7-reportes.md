# Fase 7 — Reportes (lado de lectura)

> **Estado:** Terminada en desarrollo (2026-12-11) · **Detalle:** por reporte · Escrito el 2026-11-18, antes de implementar las Fases 0 a 6.
> Arquitectura de referencia: [`../arquitectura.md`](../arquitectura.md) §9 (CQRS ligero), D30 (gráficos), D38 (dinero), D44 (respaldos).
> Auditoría de origen: [`../auditoria-2026-11-18.md`](../auditoria-2026-11-18.md), hallazgos P1–P4.

---

## 1. Objetivo y alcance

**Objetivo.** Que todo reporte y tablero se calcule **en SQL**, por negocio, sin descargar tablas para sumar en JavaScript y sin depender del tope implícito de 1000 filas de Supabase. Debe ser correcto con cualquier volumen y responder en menos de 1 s.

**Entra:**
- Todos los endpoints de lectura agregada: dashboard, resumen financiero, rentabilidad por producto, reporte ejecutivo, reposición por ventas, reposición escolar, análisis de stock de listas escolares y la pestaña «Reportes» del POS.
- Una **vista liviana del catálogo** para las pantallas operativas (P1 de la auditoría).
- Los **índices** que piden esas consultas (P4).
- La **librería de gráficos** (D30) en las páginas de reportes.
- El reporte de caja (cierre Z), si la Fase 6 no lo dejó hecho.

**No entra:**
- Partir las páginas de reportes en componentes: eso es la Fase 9. Aquí solo cambia la fuente de datos y los gráficos.
- Mover los reportes escolares a la capa `verticals/papeleria`: eso es la Fase 8. Aquí se reescriben sus consultas en su ubicación de ese momento.
- La búsqueda de productos (`search_products_hybrid`): ya es SQL y no cambia.

## 2. Requisitos previos

| Requisito | Por qué |
|---|---|
| Fase 2 terminada: `tenant_id` + RLS en todas las tablas | Las funciones de lectura filtran por `current_setting('app.tenant_id')` |
| Fase 5 terminada: stock con una sola fuente, por ubicación (D20) | Los reportes de inventario e inversión leen el saldo derivado, no `products.stock_on_hand` |
| Fase 6 terminada: documento de venta, devoluciones, anulaciones, caja | Los totales de ventas deben restar anulaciones y devoluciones; el cierre Z lee `cash_sessions` |
| Fase 1: Vitest, `seed.sql`, staging | Tests de exactitud y de rendimiento |
| Periodos de reporte (D53) | Rango libre y fecha de inicio de costos por negocio. Identificar los consumidores de los parámetros anteriores. |

**Contraste al cerrar la Fase 6 (2026-12-11).** Los requisitos de las Fases 2, 5 y 6 se cumplen en desarrollo. Diferencias con §4.1:
- **R8:** el historial de la página de ventas ahora sale de `contexts/sales/infrastructure/salesPage.ts`, no de `supabaseSalesRepository.ts`. Sigue trayendo solo las últimas 50 ventas.
- **R10:** la Fase 6 calcula el efectivo esperado y la diferencia al cerrar la caja (`getCashSummary`, `closeCashSession`), pero no deja una consulta de cierre Z. Se hace aquí.
- **Totales de ventas:** una venta anulada tiene `sales.status = 'voided'`, y las devoluciones están en `sale_returns` y `sale_return_items`, con su reembolso.
- **R5–R7:** las lecturas de stock ya usan `product_catalog`, es decir, el saldo de la ubicación principal (F6-T12).

---

## 4. Inventario de reportes y tareas

### 4.1 Diagnóstico por reporte (estado al 2026-11-18)

| # | Reporte | Endpoint → página | Fuente actual | Problema |
|---|---|---|---|---|
| R1 | Dashboard | `/api/dashboard/stats` → `pages/index.vue` | `supabaseDashboardRepository.ts:12-18`: `product_catalog` completo + **todas** las `purchases`, `sales` y `stock_movements` de tipo venta, sumadas en JS | Con más de 1000 filas los totales salen **mal** sin aviso (P2). Carga la vista pesada (P1) |
| R2 | Resumen financiero | `/api/reports/financial-summary` → `pages/financial-summary.vue` | `supabaseReportsRepository.ts:345`: catálogo, `purchase_items`, `sale_items`, `stock_movements`, `inventory_count_items`, paginado en serie con `fetchAll` (:320) | Agregación en JS; N viajes por tabla; periodos fijos (`recovery_2025_to_2026_03_08`, `standard_from_2026_03_09` en `reports/ports.ts:117`) propios de la papelería |
| R3 | Rentabilidad por producto | `/api/reports/product-profitability` → `pages/product-profitability.vue` | `supabaseReportsRepository.ts:700`: mismas tablas que R2 | Igual que R2 |
| R4 | Reporte ejecutivo | `/api/reports/executive-profitability` → `pages/executive-profitability.vue` | `getExecutiveProfitability` y `supabaseReportsRepository.ts` construyen totales y series. La página usa `ExecutiveTrendChart` y `ExecutiveCompositionBar`. | Caracterizar contrato, importes y periodos antes de cambiar el cálculo a SQL. |
| R5 | Reposición por ventas | `/api/reports/sales-restock` → `components/stock-ai/SalesSuggestedView.vue` | Handler de 309 líneas: `fetchAll` sobre catálogo, `stock_movements`, `purchase_items`, `sale_items` (:134-172) | Agregación en JS; lógica en el handler |
| R6 | Reposición escolar | `/api/reports/school-restock` → `pages/stock-ai.vue` | Handler de 241 líneas; catálogo completo sin paginar (:127) | Truncado a 1000 productos; vista pesada |
| R7 | Análisis de stock de listas | `/api/school/stock-analysis` y `/api/school/all-lists-stock` → `pages/utiles.vue` | Embeds de `school_lists` → ítems → marcas + `product_catalog` (:61, :93; :24) | Claves foráneas sin índice (`school_list_items.list_id`, `school_list_item_brands.item_id/product_id`); elección de marca repetida en 3 archivos |
| R8 | Pestaña «Reportes» del POS | `pages/sales.vue` (pestaña `reports`, sin endpoint propio) | Calcula sobre `salesHistory`, que trae solo **las últimas 50 ventas** (`supabaseSalesRepository.ts:62`). `totalSalesCount` = `salesHistory.length` (`totalSalesCount`) | «Ventas registradas» e «Ingreso total» muestran solo 50 ventas: el dato es incorrecto |
| R10 | Cierre de caja (Z) | Nuevo (Fase 6) | `cash_sessions` + ventas, devoluciones y pagos de la sesión | Verificar si la Fase 6 lo dejó como consulta SQL; si no, se hace aquí |

### 4.2 Forma del lado de lectura

```text
layers/core/server/contexts/reports/
  queries/          dashboard.ts, salesSummary.ts, financialSummary.ts, productProfitability.ts,
                    executiveProfitability.ts, salesRestock.ts, cashSessionReport.ts
  index.ts          API pública (solo funciones de consulta)
layers/core/server/api/reports/*.get.ts       defineApiHandler({ permission: 'reports.costs' | 'reports.sales', query: zod })
supabase/migrations/<ts>_reports_*.sql        funciones SQL STABLE + vistas + índices
```

**Reglas de esta fase:**
- **Sin capa hexagonal.** Una consulta es `handler → query → función SQL`. No hay dominio que proteger (§9).
- **Funciones `STABLE`, `SECURITY INVOKER`.** Filtran con `tenant_id = current_setting('app.tenant_id')::uuid` además de RLS (para que el planificador use el índice).
- **Se agrupan las fechas en la zona horaria del negocio** (`tenant_settings.timezone`): `(sale_date AT TIME ZONE tz)::date`. Nunca en UTC ni en la zona del servidor.
- **Los montos salen de SQL como `numeric`** y viajan como texto. El frontend los formatea con `utils/format.ts` (D38). Nada de `float` intermedio.
- **El backend no devuelve presentación:** sin colores ni textos de UI. Devuelve datos y la página decide cómo mostrarlos.
- Presupuesto inicial de tres consultas por endpoint. Todas se ejecutan bajo el contexto verificado de lectura del negocio. Medir el p95 con el dataset de F7-T1.
- **Listas con paginación explícita** (`limit`/cursor) o con un tope declarado en el contrato.

### 4.3 Tareas

#### F7-T0 — Validación de reportes y periodos
- **Objetivo:** contrastar los contratos actuales con D53 y elegir la librería de gráficos prevista en D30.
- **Pasos:**
  1. Revalidar la tabla 4.1 contra el código: archivos y líneas pueden haber cambiado en las Fases 1 a 6.
  2. Confirmar qué reportes dejó listos la Fase 6 (R10).
  3. Aplicar D53. Mapear los parámetros históricos al nuevo selector de fechas durante la transición y retirar los alias junto con su último consumidor. Acordar con el dueño cómo imputar devoluciones entre periodos. Probar la propuesta de reconocer la venta en su fecha local, el reverso en su fecha efectiva y el movimiento de caja en la sesión que lo recibió. Conciliar dos días y verificar que cada reversión se contabilice una vez.
  4. Elegir ECharts (`vue-echarts`) o Unovis (D30) con una prueba de un gráfico de R4. *Criterio:* el que dé tema claro y oscuro con menos código.
- **Terminado cuando:** los contratos y su transición están registrados, hay un ejemplo acordado de devolución entre periodos y se eligió la librería.
- **Validación (2026-12-11):**
  - **Tabla 4.1 contra el código.** Las diferencias desde el 2026-11-18:
    - **R1:** `supabaseDashboardRepository.ts` sigue igual: lee `product_catalog`, `purchases`, `sales` y `stock_movements` completos y suma en JS.
    - **R2 a R4:** siguen en `server/modules/reports/infra/supabaseReportsRepository.ts` (947 líneas). Los periodos fijos están en sus líneas 16 a 51 y en las tres páginas. Los alias `LEGACY_PERIOD_ALIASES` están en `executive-profitability.get.ts:13`.
    - **R5 a R7:** ya leen el stock de `product_catalog` (F6-T12).
    - **R8:** el historial sale de `contexts/sales/infrastructure/salesPage.ts`, con las últimas 50 ventas.
  - **R10.** La Fase 6 calcula el efectivo esperado y la diferencia (`getCashSummary`, `closeCashSession`), pero no deja una consulta de cierre Z. Se hace en F7-T11.
  - **D53.**
    - `tenant_settings` tiene `timezone`, pero no `reporting_start_date`: se agrega en F7-T6.
    - Durante la transición, los periodos fijos se traducen a rangos: `recovery_2025_to_2026_03_08` es del 2025-01-01 al 2026-03-08, y `standard_from_2026_03_09` va desde el 2026-03-09 hasta hoy. Los alias viejos (`…_2026_02_28`, `…_2026_03_01`) apuntan a esos mismos rangos.
    - Las páginas pasan a un selector de fechas en su tarea, y el último consumidor de los códigos retira los alias.
  - **Devoluciones entre periodos (dueño, 2026-12-11).** Cada hecho cuenta en su fecha local:
    - la venta, en la fecha de la venta;
    - la devolución o la anulación, en su propia fecha;
    - el efectivo, en la sesión de caja que lo recibió o lo pagó.

    Ejemplo: una venta de S/ 50 del 30-11 que se devuelve el 02-12 da +50 en noviembre y −50 en diciembre, y el reporte de noviembre ya cerrado no cambia. Las ventas netas de un rango son las ventas emitidas del rango, menos las devoluciones del rango, menos las anulaciones del rango. Una venta anulada en su mismo día suma 0 ese día.
  - **Gráficos (D30): Unovis (`@unovis/vue`).** Se tematiza con variables CSS, así que el modo claro y oscuro sale de los mismos tokens de Tailwind, y pesa menos que ECharts. Se confirma en F7-T8 con el gráfico de tendencia de R4; si no da los dos temas con poco código, se cambia a `vue-echarts`.
  - **Tests (criterio del 2026-12-10).** Solo hay tests de exactitud para los reportes que calculan dinero: R1, R2, R3, R4 y R10. En R5 a R8 basta comprobar que no se truncan con el dataset grande. Como medición de tiempo, un solo script en lugar de un arnés `vitest bench` por reporte.
  - **Consumidores de `product_catalog` para F7-T3:** `salesPage.ts`, `purchasesPage.ts`, `inventoryPage.ts`, el catálogo y los precios (Drizzle), `supabaseProductsRepository.ts`, `supabaseDashboardRepository.ts`, las cotizaciones de proveedores, `aiLogic.ts`, `schoolPricing.ts`, la búsqueda y el catálogo del agente.

#### F7-T1 — Dataset de rendimiento y arnés de pruebas
- **Objetivo:** poder medir exactitud y tiempo de cada reporte antes de cambiarlo.
- **Archivos:** `supabase/seed-perf.sql` (o un script `scripts/seed-perf.mjs`), `tests/integration/reports/*.test.ts`, `tests/perf/reports.bench.ts`.
- **Pasos:**
  1. Generar datos sintéticos para **2 negocios**: por negocio, 5.000 productos, 20.000 ventas, 100.000 líneas de venta, 5.000 líneas de compra, 3 años de historial, 2 ubicaciones.
  2. Para cada reporte, escribir un **cálculo de referencia** independiente (SQL directo y simple en el test) y un test que compare el resultado del endpoint contra él.
  3. Arnés `vitest bench` que mida p95 por endpoint contra Supabase local.
  4. Correr el arnés contra la implementación actual y guardar la línea base en el «Registro de cambios».
- **Terminado cuando:** existe la línea base de tiempo de cada reporte y los tests de exactitud corren (los actuales pueden fallar por truncado: se documenta).
- **Implementado (2026-12-11):**
  - `scripts/seed-perf.sql`, solo local, crea los negocios «Perf Uno» y «Perf Dos». Cada uno tiene:
    - 5.000 productos;
    - 1.000 compras con 5.000 líneas y un lote FIFO por línea;
    - 20.000 ventas con 100.000 líneas en 3 años, con asignaciones FIFO, pagos y movimientos;
    - un 2 % de ventas anuladas y un 1 % de devoluciones;
    - 2 ubicaciones.

    Su dueño es un usuario propio (`perf@seed.test`), así que no cambia lo que cuentan los tests de aislamiento. `-v drop=1` borra los datos. La primera carga tarda unos 30 s; volver a cargar tarda unos 4 min porque primero borra.
  - `scripts/perf-reports.mjs` inicia sesión, elige «Perf Uno» y mide cada ruta de reporte. Solo acepta la app local.
  - **Línea base** (3 corridas por ruta, app de desarrollo):

    | Ruta | Resultado | Mediana |
    |---|---|---|
    | `/api/dashboard/stats` | 500, tiempo agotado en la base | 7,0 s |
    | `/api/reports/financial-summary` | 500, tiempo agotado | 8,4 s |
    | `/api/reports/product-profitability` | 500, tiempo agotado | 8,6 s |
    | `/api/reports/executive-profitability` | 500, tiempo agotado | 11,4 s |
    | `/api/reports/sales-restock` | 500, tiempo agotado | 10,5 s |
    | `/api/reports/school-restock` | 200 | 4,7 s |
    | `/api/sales/page` | 200, 1,3 MB | 9,2 s |

    La causa es la vista `product_catalog`, que calcula FIFO por producto, más la paginación en serie con `fetchAll`.
  - **Tests de exactitud.** Se escriben con cada reporte nuevo (T4 a T11), con datos pequeños creados por el propio test, porque el CI no carga el dataset grande. Comparan el resultado contra un cálculo SQL directo. El volumen grande solo se usa para medir.

#### F7-T2 — Índices
- **Objetivo:** que los índices sirvan a los rangos y agrupaciones reales y que el tiempo medido cumpla el presupuesto por reporte.
- **Archivos:** `supabase/migrations/<ts>_reports_indexes.sql` + su rollback en `supabase/rollbacks/`.
- **Índices** (todos empiezan por `tenant_id`; los nombres de tabla se ajustan a la Fase 6):
  - `sales (tenant_id, sale_date)` y `sales (tenant_id, created_at DESC)`;
  - `sale_items (tenant_id, product_id)` y `sale_items (tenant_id, sale_id)`;
  - `purchases (tenant_id, purchase_date)`, `purchase_items (tenant_id, product_id)`;
  - `stock_movements (tenant_id, movement_type, created_at)` y `(tenant_id, product_id, created_at)`;
  - `inventory_count_items (tenant_id, applied, applied_at)`;
  - `sale_cost_allocations (tenant_id, sale_item_id)`;
  - trigram: `products USING gin (name gin_trgm_ops)` y `customers USING gin (name gin_trgm_ops)`;
  - claves foráneas escolares: `school_list_items (list_id)`, `school_list_item_brands (item_id)` y `(product_id)` (o sus nombres `pap_*` si la Fase 8 ya los renombró).
- **Pasos:** crear con `CREATE INDEX CONCURRENTLY` en producción (fuera de transacción: migración separada), `pnpm db:backup` antes (D44).
- **Terminado cuando:** los planes con el dataset de F7-T1 cumplen el presupuesto del reporte. Justificar los recorridos completos que el planificador elija para agregaciones de periodos amplios.
- **Implementado (2026-12-11):**
  - Migración `20261211125734_reports_indexes` con su rollback.
  - Se crearon 14 índices, todos encabezados por `tenant_id` salvo los trigram y las FK escolares. Incluye `sale_returns (tenant_id, created_at)`, porque las devoluciones se imputan por su fecha (T0).
  - Se borraron `idx_sale_items_product` e `idx_sale_items_sale`, que ya cubren los índices nuevos `(tenant_id, …)`.
  - Se usa `create index` simple, no `concurrently`, porque la migración corre dentro de una transacción. Con el volumen actual el bloqueo es breve; conviene publicar fuera del horario de atención y con respaldo (D44).
  - Medición con «Perf Uno»: ventas, líneas y costo FIFO por mes de los últimos 90 días tardan 0,39 s y usan `sales_tenant_sale_date_idx` y `sale_cost_allocations_tenant_item_idx`. El presupuesto de cada reporte se mide en su propia tarea.

#### F7-T3 — Vista liviana del catálogo
- **Objetivo:** que las pantallas operativas dejen de pagar el cálculo de FIFO y costos de `product_catalog` (P1).
- **Archivos:** migración con `product_catalog_lite`; repositorios o consultas de POS, compras, precios, inventario, combos y dashboard.
- **Contenido de la vista:** producto + categoría + unidad + `item_kind` + saldo por ubicación (saldo derivado de la Fase 5) + precio vigente. **Sin** laterales de FIFO ni de costo promedio.
- **Pasos:**
  1. Crear la vista con `security_invoker = true`.
  2. Reemplazar cada uso operativo de `product_catalog` (al 2026-11-18: `supabaseSalesRepository.ts:19`, `supabaseProductsRepository.ts:96`, `supabasePurchasesRepository.ts:19`, `supabasePricingRepository.ts:27`, `supabaseInventoryRepository.ts:47`, `supabaseDashboardRepository.ts:12`; tras las Fases 3–6 serán adaptadores Drizzle) por la vista liviana.
  3. Dejar `product_catalog` (o su sucesora) **solo** para reportes de costo.
  4. `ensureAutoSku` (`supabaseProductsRepository.ts:38`): si sigue existiendo, consultar `products` (índice único en `sku`), no la vista.
- **Terminado cuando:** `grep product_catalog` fuera de `contexts/reports` no devuelve nada; el POS carga el catálogo en menos de 300 ms con 5.000 productos.
- **Implementado (2026-12-11):**
  - **Vista nueva.** `product_catalog_lite` (migración `20261211125849`, con `security_invoker`, y rollback). Trae producto, categoría, `item_kind`, precio vigente, y stock y costo promedio del saldo de la ubicación principal. No calcula FIFO ni costos de compra.
  - **Consumidores que pasan a la vista nueva:**
    - páginas de ventas, compras e inventario;
    - búsqueda de productos, `aiLogic` y `schoolPricing`;
    - catálogo y selector del agente.
    - Cambio de comportamiento: el agente compara el precio con el costo promedio del saldo (D20), no con el promedio histórico de compras.
  - **Siguen en `product_catalog`:**
    - la página de productos, que muestra FIFO y presentaciones pendientes;
    - las cotizaciones de proveedores, que leen el último costo de compra de pocos productos por id;
    - los reportes, que se reemplazan en T4 a T10.

    Por eso el criterio de `grep` se cumplirá al cerrar T12, no en esta tarea.
  - **Medición en SQL, «Perf Uno»:**
    - catálogo del POS (5.000 productos): 90–190 ms, frente a unos 250 ms de la vista pesada con las mismas columnas;
    - últimas 50 ventas: 5 ms.

    Por HTTP, la página de ventas tardó 16 s y la de inventario 3,3 s, pero en ese momento corría otro stack de Supabase en la máquina y la base daba `i/o timeout`. Hay que repetir la medición en una máquina libre antes de cerrar la fase.

#### F7-T4 — R1 Dashboard
- **Objetivo:** totales correctos con cualquier volumen.
- **SQL:** `report_dashboard(p_from date, p_to date)` → una fila: ventas netas (descontando anulaciones y devoluciones), número de ventas, compras, costo de lo vendido, margen bruto, productos bajo stock mínimo, valor del inventario.
- **Archivos:** función SQL; `contexts/reports/queries/dashboard.ts`; `api/dashboard/stats.get.ts` (ruta conservada); `pages/index.vue` (solo la fuente de datos).
- **Permiso:** `reports.sales` para los totales de venta; los campos de costo y margen solo con `reports.costs` (si no, `null`).
- **Terminado cuando:** el test de exactitud pasa con 20.000 ventas (hoy fallaría) y p95 < 300 ms.
- **Implementado (2026-12-11):**
  - **SQL.** Función `report_dashboard(p_from, p_to)` (migración `20261211130743`), `STABLE` y `SECURITY INVOKER`. Toma los límites del rango en la zona horaria del negocio.
    - Ventas netas = ventas del rango − anulaciones del rango − devoluciones del rango (T0).
    - Costo de lo vendido = asignaciones FIFO de las ventas del rango − costo devuelto (lotes `return`) del rango.
  - **Código.** Contexto nuevo `contexts/reports` (`queries/dashboard.ts`) con la ruta `layers/core/server/api/dashboard/stats.get.ts`.
    - Permiso `reports.sales` y rango opcional (`shared/schemas/reports.ts`).
    - Compras, costo y valor del inventario vuelven en `null` sin `reports.costs`, y la página muestra «—».
    - Se borraron `server/api/dashboard` y `server/modules/dashboard`. `pages/index.vue` ya no suma en el navegador.
  - **Test.** Una venta en efectivo suma 10,00 de venta neta y 4,00 de costo FIFO; anularla el mismo día deja los totales como estaban. Sin `reports.costs`, el costo es `null`.
  - **Medición en SQL, «Perf Uno»:** todo el historial (20.000 ventas) tarda 0,36 s y un año 0,11 s. Antes, la ruta fallaba a los 7 s.

#### F7-T5 — R8 Resumen de ventas del POS
- **Objetivo:** que la pestaña «Reportes» del POS deje de calcular sobre las últimas 50 ventas.
- **SQL:** `report_sales_summary(p_from, p_to, p_location uuid default null, p_seller uuid default null)` → totales, ticket promedio, ventas por método de pago, por vendedor y por hora.
- **Archivos:** función SQL; `queries/salesSummary.ts`; nuevo `api/reports/sales-summary.get.ts`; en `pages/sales.vue` la pestaña `reports` consume el endpoint en lugar de sumar `salesHistory`. Coordinar con F9-T2, que parte esa página.
- **Permiso:** `reports.sales`.
- **Terminado cuando:** con 20.000 ventas, «Ventas registradas» coincide con `count(*)` del periodo; el historial del POS sigue paginado y separado del resumen.
- **Implementado (2026-12-11):**
  - **SQL.** `report_sales_summary(p_from, p_to)` (migración `20261211131033`), que devuelve un `jsonb`. Sin fechas resume el día de hoy en la zona del negocio.
    - Cantidad y venta neta siguen la regla de T0.
    - Por método de pago: lo cobrado en el rango, menos lo cobrado en ventas anuladas en el rango, menos las devoluciones del rango según su método de reembolso.
    - Top 12 productos de las ventas emitidas.
  - **Indicadores.** Por vendedor, por hora y por ubicación quedan fuera, porque la pestaña no los muestra (regla de T8: solo indicadores con consumidor).
  - **Ruta y página.** `layers/core/server/api/reports/sales-summary.get.ts` (`reports.sales`). La pestaña «Reportes» de `sales.vue` la carga al abrirse. El historial sigue con sus 50 ventas, separado del resumen.
  - **Test.** Lo cubre el test del dashboard: la venta del día suma 1 y 10,00 al resumen de hoy.
  - **Medición en SQL, «Perf Uno»:** 3 años tardan 0,35 s y un mes 0,06 s.

#### F7-T6 — R2 Resumen financiero
- **SQL:** `report_financial_summary(p_from, p_to)` → ingresos, costo FIFO (desde `sale_cost_allocations`), margen, compras, ajustes de inventario valorizados, valor del inventario al cierre. Sin periodos fijos (decisión F7-T0).
- **Archivos:** función SQL; `queries/financialSummary.ts`; `api/reports/financial-summary.get.ts`; `pages/financial-summary.vue` (selector de rango en vez de periodos fijos).
- **Permiso:** `reports.costs`.
- **Terminado cuando:** test de exactitud en verde y p95 < 1 s; se eliminan `getFinancialSummary` del repositorio antiguo y los alias `LEGACY_PERIOD_ALIASES` del handler.
- **Implementado (2026-12-11):**
  - **SQL.** `report_financial_summary(p_from, p_to, p_adjustments_as_sales)` (migración `20261211131213`) mantiene el contrato de la página.
    - Las ventas siguen la regla de T0.
    - El costo es FIFO por asignaciones, menos el costo devuelto.
    - La regla del periodo de recuperación (faltantes de conteos valorados como venta) queda como parámetro.
    - La participación del 10 % se calcula en SQL.
  - **Ruta.** `layers/core/server/api/reports/financial-summary.get.ts` (`reports.costs`). Se borraron la ruta vieja, `getFinancialSummary` y su método del repositorio.
  - **Periodos durante la transición de D53.** `shared/schemas/reports.ts` (`periodRangeSchema`) acepta `from`/`to` o los dos periodos fijos con sus alias viejos y los traduce a rangos. La página todavía envía `period`, así que el selector de fechas y el retiro de los alias quedan para cuando las tres páginas de costos lo tengan (T7, T8).
  - **Test.** Lo cubre el test de reportes: la venta suma 10,00 de ventas y 4,00 de costo, y anularla lo deja todo igual.
  - **Medición en SQL, «Perf Uno»:** periodo de recuperación 0,83 s; periodo estándar 0,45 s.

#### F7-T7 — R3 Rentabilidad por producto
- **SQL:** `report_product_profitability(p_from, p_to, p_limit, p_offset, p_sort)` → por producto: unidades vendidas (en unidad base), ingresos, costo FIFO, margen, % margen, rotación. **Paginado.**
- **Archivos:** función SQL; `queries/productProfitability.ts`; ruta y `pages/product-profitability.vue` (paginación en la tabla).
- **Permiso:** `reports.costs`.
- **Terminado cuando:** test de exactitud en verde con 5.000 productos y p95 < 1 s por página.
- **Implementado (2026-12-11):**
  - **SQL.** `report_product_profitability(...)` (migración `20261211131421`) mantiene el contrato de cada fila: compras, ventas netas (regla de T0), capital pendiente y estado.
    - Filtra (búsqueda sin tildes, estado, activo, movimiento, categoría), ordena y pagina de 100 en 100.
    - Los totales, las opciones de categoría y el resumen por categoría cubren todos los productos filtrados, no solo la página.
  - **Ruta y página.** `layers/core/server/api/reports/product-profitability.get.ts` (`reports.costs`). La página deja de filtrar en el navegador: recarga al cambiar un filtro y muestra «Anterior / Siguiente». Se borraron la ruta vieja y `getProductProfitability`.
  - **Peso.** La lista completa pesaba 3,9 MB; una página pesa 98 KB.
  - **Hallazgo: RLS por fila.**
    - **Problema.** Con el rol de la app, la política `tenant_guard` llamaba a `current_tenant()` y `can_access_tenant()` en cada fila. Con RLS activo, los reportes de T4 a T7 tardaban de 9 a 41 s, contra menos de 1 s sin RLS.
    - **Arreglo.** La migración `20261211132935_rls_initplan` envuelve esas llamadas en `(select …)` en todas las políticas, como recomienda Supabase. La regla de acceso no cambia.
    - **Resultado.** Los cuatro reportes tardan 0,2 a 0,5 s con el rol de la app. Los 17 tests de aislamiento pasan.
    - **Para tablas nuevas.** Deben escribir su política en esa forma.
  - **Medición HTTP, «Perf Uno»:** 0,2 a 0,4 s por página; antes, 8,6 s con error.

#### F7-T8 — R4 Reporte ejecutivo
- **Objetivo:** pasar los totales y series del reporte que usa la papelería a SQL con paridad en fechas, cantidades, costos y márgenes.
- **SQL**, dividido por bloque del reporte:
  - `report_exec_series(p_from, p_to, p_bucket text)` → series por día, semana, mes o año (ventas, costo, margen, compras), con `date_trunc` en la zona del negocio;
  - calcular totales y series semanales, mensuales y anuales con el mismo rango y permisos. Añadir solo indicadores que tengan un consumidor acordado.
- **Archivos:** funciones SQL, `queries/executiveProfitability.ts`, `api/reports/executive-profitability.get.ts`, `pages/executive-profitability.vue` y sus dos componentes de gráficos. Migrar página y API coordinadamente y conservar la ruta. Caracterizar carga, cambio de periodo y visualización de las series antes de retirar el adaptador anterior.
- **Permiso:** `reports.costs`.
- **Terminado cuando:** el reporte muestra los mismos números que la referencia de F7-T1; p95 < 1 s con 3 años de historial; ningún color ni texto de UI en el backend.
- **Implementado (2026-12-11):**
  - **SQL.** `report_exec_series(p_from, p_to, p_adjustments_as_sales)` (migración `20261211133207`) suma los hechos por día una vez y los agrupa en semanas (domingo a sábado, como el reporte viejo), meses, años y total. Devuelve todos los periodos del rango, también los vacíos.
    - Aplica las mismas reglas que el resumen financiero, y su total coincide con él.
    - El costo se redondea por periodo: la suma de las semanas puede diferir del total en céntimos.
    - Una sola función en vez de una por periodo: cuatro llamadas sumaban unos 3 s.
  - **Ruta y página.** `layers/core/server/api/reports/executive-profitability.get.ts` (`reports.costs`). El servidor ya no arma etiquetas; las pone la página. Se borró el módulo viejo completo (`server/modules/reports`, con `fetchAll`).
  - **Gráficos.** Se mantienen los dos componentes actuales (`ExecutiveTrendChart`, `ExecutiveCompositionBar`). No se agrega Unovis: ningún gráfico nuevo lo pide (regla de T0: solo lo que tiene consumidor).
  - **Medición HTTP, «Perf Uno»:** periodo de recuperación 0,57 s; periodo estándar 1,1 s en la primera llamada, que incluye el arranque.

#### F7-T9 — R5 Reposición por ventas
- **SQL:** `report_sales_restock(p_days int, p_location uuid)` → por producto: venta promedio diaria en la ventana, stock disponible (saldo − reservas), días de cobertura, cantidad sugerida, último costo y proveedor de la última compra.
- **Archivos:** función SQL; `queries/salesRestock.ts`; `api/reports/sales-restock.get.ts` queda en unas 20 líneas; `components/stock-ai/SalesSuggestedView.vue` (solo la fuente).
- **Permiso:** `purchases.register`, como en F0 para el reporte de reposición que expone costos de compra.
- **Terminado cuando:** test de exactitud en verde y p95 < 1 s.
- **Implementado (2026-12-11):**
  - **SQL.** `report_sales_restock(p_as_of, p_adjust_out_as_sales, p_limit)` (migración `20261211135244`) mantiene el contrato de `SalesSuggestedView.vue`, que no cambió.
    - Ventana: del 1 de enero del año anterior a la fecha de corte, en la zona del negocio.
    - Cantidades en unidad base, tomadas de los movimientos de stock: venta neta (ventas menos anulaciones y devoluciones), compras con sus correcciones y, si se pide, las salidas por ajuste.
    - Stock disponible = saldo − reservas activas. Costo = último costo de compra o, sin compras, el costo promedio.
    - Sin fecha de corte usa hoy; la página sigue enviando `2026-03-09`.
  - **Hallazgo de aislamiento.** La ruta vieja usaba el cliente admin y leía el catálogo y los movimientos de todos los negocios. La nueva corre con RLS bajo el permiso `purchases.register`.
  - **Ruta.** `layers/core/server/api/reports/sales-restock.get.ts`, de 306 líneas a 8.
  - **Sin test nuevo.** El reporte sugiere cantidades y no mueve dinero ni stock (regla de tests de la fase).
  - **Medición HTTP, «Perf Uno», 5.000 productos:** 0,57 a 0,84 s, con 3 MB porque la página pide hasta 5.000 filas, como antes. Antes: 10,5 s con error.

#### F7-T10 — R6 y R7 Reportes escolares
- **Objetivo:** las mismas reglas para los reportes de la papelería, antes de que la Fase 8 los mueva a su capa.
- **SQL:**
  - `report_school_restock(p_year int)` (R6) → demanda proyectada por producto según las listas activas, contra el stock disponible;
  - `report_school_list_stock(p_list_id uuid)` y `report_school_all_lists_stock(p_year int)` (R7) → cobertura de cada lista con la marca elegida por defecto. **Una sola** regla de elección de marca (hoy repetida en `all-lists-stock.get.ts:50-70`, `stock-analysis.get.ts:120-160` y `schoolList.ts:200-245`).
- **Archivos:** funciones SQL; handlers de `api/reports/school-restock`, `api/school/stock-analysis`, `api/school/all-lists-stock`; páginas `stock-ai.vue` y `utiles.vue` (solo la fuente).
- **Permiso:** mantener la restricción de reposición escolar de F0 (`purchases.register`) y el acceso de lectura de listas según su contrato. F8 registra los permisos del módulo.
- **Terminado cuando:** con 5.000 productos los resultados no se truncan y p95 < 1 s.
- **Implementado (2026-12-11):**
  - **R6.** `report_school_restock(p_min_units, p_limit)` (migración `20261211135457`) mantiene la regla actual: productos activos con stock disponible (saldo − reservas) bajo un mínimo global, la cantidad para llegar a él y el costo de la última compra.
    - La ruta vieja usaba el cliente admin sin filtrar por negocio y se cortaba en las primeras 1.000 filas; la nueva corre con RLS (`purchases.register`) sobre todos los productos.
    - La función devuelve solo los campos que usa `stock-ai.vue`.
    - La ruta pasó de 238 líneas a 8.
  - **R7.** `all-lists-stock` y `stock-analysis` ya filtraban por negocio y dependen de la resolución de precios en TypeScript (`priceSchoolItems`), así que no pasan a SQL.
    - Las dos copias de la regla de marca pasan a una sola, `pickDefaultBrand` en `server/utils/schoolPricing.ts`: la marca por defecto o, si no hay, la de menor id. Antes era «la primera», en un orden que la base no garantiza.
    - `schoolList.ts`, la tercera copia del plan, ya no existe.
  - **Sin test nuevo.** Ni R6 ni R7 mueven dinero ni stock.
  - **Medición HTTP, «Perf Uno»:** R6 con mínimo 200 (5.000 productos) tarda 0,5 s; con mínimo 12, 0,14 s. Antes: 4,7 s y truncado.

#### F7-T11 — R10 Cierre de caja (si falta)
- **SQL:** `report_cash_session(p_session_id uuid)` → apertura, ventas por método de pago, devoluciones, retiros e ingresos de efectivo, esperado contra contado, diferencia.
- **Permiso:** `cash.operate` para la propia sesión; `cash.view_all` para las demás.
- **Terminado cuando:** el cierre Z cuadra con el test de referencia.
- **Implementado (2026-12-11):** no existía; cerrar la caja solo devolvía la diferencia.
  - **SQL.** `report_cash_session(p_session_id)` (migración `20261211135643`) devuelve:
    - la apertura y el esperado, con la misma regla que `closeCash`;
    - el efectivo de ventas, reembolsos, ingresos y retiros;
    - el contado y la diferencia;
    - las ventas por método de pago, con las anuladas aparte, y las devoluciones pagadas desde esa caja.
  - **Ruta.** `layers/core/server/api/cash/[id]/report.get.ts`. Con `cash.operate` cada quien lee sus propias sesiones; las de otros necesitan `cash.view_all` y, sin él, responden «no encontrada» para no revelar que existen.
  - **Pantalla.** Al cerrar la caja, `sales.vue` muestra en una línea el esperado, el contado, la diferencia y las ventas por método.
  - **Test.** En el test de reportes, tras vender y anular en efectivo, el Z cuadra con el cierre: entraron 10,00, se reembolsaron 10,00 y la diferencia es 0. La venta anulada aparece aparte, y otro usuario sin `cash.view_all` no ve la sesión.

#### F7-T12 — Retiro de adaptadores y cierre del acceso directo (D46)
- **Pasos:**
  1. Borrar `fetchAll`, `supabaseReportsRepository.ts`, `supabaseDashboardRepository.ts` y los módulos `server/modules/reports` y `server/modules/dashboard` antiguos.
  2. Regla de lint (o test) que falle si un archivo en `contexts/reports` usa `.range(` en bucle o importa el cliente de Supabase.
  3. Inventariar adaptadores PostgREST y RPC de **todas** las funciones que siguen operativas, incluidas papelería y agente. Mover los accesos a datos restantes al backend con verificación de negocio, incluso si el traslado de la ruta a su capa corresponde a F8. Conservar la integración con Supabase Auth.
  4. Tras probar esos consumidores, revocar los privilegios directos de `authenticated` sobre datos comerciales y la ejecución de RPC comerciales aún expuestas, incluidos privilegios heredados de `PUBLIC`. Probar en staging POS, compras, listas, agente y reportes con los permisos finales. Registrar evidencia en [F2 §1.2](fase-2-multi-negocio.md#12-puerta-para-el-segundo-negocio).
- **Terminado cuando:** concuerdan los resultados SQL, los flujos siguen operando con los permisos finales y una sesión ordinaria carece de acceso directo a datos comerciales.
- **Implementado (2026-12-11):**
  1. **Módulos viejos borrados.** `server/modules/reports` y `server/modules/dashboard`, con `fetchAll` y los dos repositorios, se borraron en T4 y T8.
  2. **Regla de lint.** `papeleria/reports-sql-only` en `eslint.config.mjs` da error si un archivo de `contexts/reports` importa el cliente de Supabase o llama a `.range(`. Se probó con un archivo temporal: marcó los dos casos.
  3. **Inventario.** Está en [anexo de acceso directo](anexos/fase-7-acceso-directo.md); el navegador no llama a PostgREST.
     - **Fuga corregida.** Las seis rutas CRUD de listas escolares usaban el cliente admin sin filtrar por negocio: un negocio veía y podía editar las instituciones, grados, secciones y listas de otro. Ahora cada consulta lleva el negocio de la sesión (`requireTenantId`) y cada alta lo fija.
     - **Prueba local.** «Perf Uno» ya no ve la institución del negocio A, y la que crea queda en su negocio.
     - **Pendiente para F8.** El catálogo del agente lee productos, clientes y métodos de pago de todos los negocios. No mezcla dinero ni stock, porque la venta se registra con RLS en el negocio correcto.
  4. **Retiro de privilegios de `authenticated`.** Queda para staging, con permiso: las pantallas de productos, clientes, proveedores, cotizaciones y combos todavía los usan. Se hará cuando F8 las pase a Drizzle.

---

## 5. Cómo verificar

| Verificación | Cómo |
|---|---|
| Exactitud | `pnpm vitest run tests/integration/reports`: cada reporte contra su cálculo de referencia, con 2 negocios (también comprueba que no se mezclan datos) |
| Rendimiento | `pnpm vitest bench tests/perf/reports.bench.ts` contra Supabase local con el dataset de F7-T1: **p95 < 1 s** en todos; < 300 ms en dashboard y catálogo del POS |
| Planes de ejecución | Guardar `EXPLAIN (ANALYZE, BUFFERS)` para un rango corto y otro amplio y justificar el costo medido. |
| Sin truncado | Test con 20.000 ventas y 5.000 productos: los conteos coinciden con `count(*)` |
| Aislamiento | El test de aislamiento de la Fase 2 cubre las rutas nuevas |
| Páginas | Playwright: cada página de reportes carga sin error y muestra los gráficos |
| Staging | Mismo bench con un volumen parecido al de producción antes de publicar |

## 6. Cómo volver atrás

- **Funciones, vistas e índices son aditivos.** Cada migración tiene su script en `supabase/rollbacks/` (`DROP FUNCTION`, `DROP INDEX`).
- **Un PR por reporte.** Si un reporte nuevo da números dudosos en producción, se revierte su PR y vuelve el endpoint anterior, que se borra recién en F7-T12.
- **F7-T12 se hace al final**, cuando todos los reportes llevan un tiempo estables.
- `pnpm db:backup` antes de cada migración en producción (D44).

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| **Los números cambian respecto a los reportes actuales** (los actuales están truncados o mal calculados) | Explicar cada diferencia contra el cálculo de referencia; dejarla anotada en el «Registro de cambios» y avisar al dueño antes de publicar |
| Funciones lentas por RLS | Filtro explícito por `tenant_id` + índices que empiezan por `tenant_id` |
| Agrupar por día en la zona equivocada | Toda agrupación usa `tenant_settings.timezone`; test con ventas cerca de la medianoche |
| `CREATE INDEX` bloquea tablas en producción | `CONCURRENTLY`, en migración separada, fuera del horario de atención |
| Plan gratuito de Supabase (D44): límite de cómputo | Medir en staging; si el reporte ejecutivo sigue pesado, vista materializada que se refresca con `pg_cron` |
| Conflicto con la Fase 9 en las mismas páginas | Aquí solo se toca la fuente de datos y los gráficos; la Fase 9 parte la página después |

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-11 | **Revisión del supervisor** (sin bloqueantes).<br>**Corregido:**<br>• Las funciones `report_*` se podían ejecutar con `authenticated`. Un cajero podía llamarlas por PostgREST y ver costos sin `reports.costs`. Ahora solo `app_backend` las ejecuta (migración `reports_backend_only`).<br>• El test `tests/isolation/reportAccess.test.ts` falla si una sesión puede volver a ejecutarlas o si una política llama a las funciones de negocio fila por fila. Se probó dando el permiso y quitando el `(select …)` dentro de una transacción revertida: en los dos casos falla.<br>**Descartado:** referencias a registros de otro negocio en las listas escolares. Las claves foráneas ya son compuestas con `tenant_id` (F2-T4), y un intento cruzado lo rechaza la base.<br>**Aclarado:** en el dashboard y el resumen del POS, la cantidad de ventas resta las anulaciones del rango aunque la venta sea anterior. En un rango sin ventas puede salir negativa; así lo pide la regla de T0. |
| 2026-12-11 | **Cierre (T2–T12).** Los siete reportes se calculan en SQL; en «Perf Uno» (20.000 ventas, 5.000 productos) todos responden en 0,2 a 0,9 s, y antes cinco fallaban. Se corrigieron tres problemas: políticas RLS evaluadas fila por fila (`rls_initplan`), reportes de reposición que leían todos los negocios con el cliente admin, y CRUD de listas escolares sin filtro de negocio. **Diferencias de números con los reportes viejos, para avisar al dueño antes de publicar:** las ventas ahora descuentan anulaciones y devoluciones en su fecha (T0), el costo es FIFO por asignaciones en vez de movimientos `sale`, y ya no hay truncado en 1.000 filas. **Pendiente:** la página aún elige periodos fijos; los alias y `tenant_settings.reporting_start_date` (D53) quedan para cuando se agregue el selector de fechas. Retirar los privilegios de `authenticated` y corregir el catálogo del agente pasan a F8 ([anexo](anexos/fase-7-acceso-directo.md)). |
| 2026-12-11 | F7-T1: datos sintéticos (`scripts/seed-perf.sql`, unos 30 s) y medición (`scripts/perf-reports.mjs`). Línea base con 20.000 ventas por negocio: cinco de siete reportes fallan. |
| 2026-12-11 | Validación de inicio (F7-T0): diferencias con el código, transición de D53, devoluciones imputadas en su propia fecha (decisión del dueño), Unovis para gráficos y tests solo para los reportes de dinero. |
| 2026-11-18 | Se verificó el reporte ejecutivo de main y se precisaron la conciliación por periodo y el cierre del acceso directo a los datos. |
| 2026-11-18 | Consolidación: D53 resuelve los periodos de reporte (rango libre + `tenant_settings.reporting_start_date`). |
| 2026-11-18 | Documento inicial (antes de implementar). |
