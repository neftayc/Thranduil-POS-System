# Fase 4 — Precios e impuestos

> **Estado:** Terminada en desarrollo (2026-12-05) · **Detalle:** por caso de uso + modelo de dominio
> **Arquitectura:** [`../arquitectura.md`](../arquitectura.md) — D2, D3, D9, D13, D35, D38, D45; §5.1 (contexto `pricing`), §6, §18.1.
> Las referencias `archivo:línea` de §3.0 son del 2026-11-18; las vigentes están en §2.1 (F4-T1).

---

## 1. Objetivo y alcance

Crear el contexto **`pricing`** y llevar al dominio TypeScript, como **función pura**, la resolución de precio que hoy hace `resolve_sale_item_pricing`. Además:
- agregar el **modelo de impuestos** (D9, D38);
- llevar el **ajuste manual** (hoy dentro de `create_sale`) a una función del dominio;
- **unificar el precio de las listas escolares**, que hoy usa otra lógica.

**Entra:**
- `resolvePrice` (una línea) y `resolvePrices` (lote: carrito completo).
- `applyManualAdjustment`, `computeLineTax`, `setBasePrice` y `listPriceOptions`.
- Validaciones al crear o editar reglas, incluidos los solapamientos.
- Cambio de los consumidores en TypeScript: POS, agente, listas escolares.
- Prueba de **paridad** entre TS y SQL mientras `create_sale` siga en la BD.

**No entra:**
- Registrar ventas ni guardar los impuestos en la venta: Fase 6. Aquí solo se calculan.
- Borrar `resolve_sale_item_pricing` y `customer_group_for_sale`: los usan `create_sale` y `create_sales_order` hasta la Fase 6.
- Envío a SUNAT: módulo `einvoice-pe`.

---

## 2. Requisitos previos

- Fase 3 terminada: `catalog.convertUnit` y `resolveUnitCode` disponibles.
- `tenant_settings` (Fase 2) con `currency`, `price_includes_tax`, `default_tax_rate`. Esta fase agrega `default_customer_group` si la Fase 2 no lo hizo.
- `Money` y `Quantity` sobre la librería decimal (D38).
- Permiso `pricing.edit` (D45: solo el dueño).

### 2.1 Validación de inicio (2026-12-05)

**Decisiones del dueño:**
- **Sin interruptor `ENGINE_PRICING`**, como en la Fase 3:
  - primero la caracterización contra el SQL (T4);
  - luego las rutas y los consumidores pasan directo al dominio (T8, T9);
  - la limpieza se hace dentro de la fase (T10);
  - volver atrás es revertir el PR.

  La **prueba de paridad TS = SQL (T7) se mantiene** hasta la Fase 6, porque `create_sale` y `create_sales_order` siguen calculando el precio con `resolve_sale_item_pricing`.
- **IGV:** 18 %, con los precios de lista con IGV incluido. Son los valores por defecto que ya tiene `tenant_settings`.
- **Listas escolares:** usan el grupo del cliente cuando se conoce y, si no, el grupo por defecto del negocio, igual que el POS.
- **§3.5 confirmado tal cual:**
  - el precio base sale solo de `product_prices`; `products.sale_price` queda como copia hasta la Fase 7;
  - las reglas actuales se reproducen exactamente, incluidas las sorprendentes (R4, R7 y R8), que siguen como mejoras propuestas.

**Cierre de la Fase 3 (lo que afecta aquí):**
- `catalog.saveProduct` escribe el precio con `LegacyBasePricePort` (`contexts/catalog/infrastructure/legacy/legacyBasePrice.ts`): historial `retail` en PEN y copia en `products.sale_price`. T6 lo reemplaza por `pricing.setBasePrice`.
- Las unidades se resuelven con `UnitCatalog` y `convertUnit` del índice de `catalog`. El `resolveUnitCode` del §2 es `UnitCatalog.resolve`/`require`.
- Patrones reutilizables: un solo repositorio por contexto, `makeXPorts(tx, tenantId)`, rutas en `layers/core/server/api/` con `defineApiHandler` y un harness de caracterización con la sesión del seed.

**Contraste con el código y la base (`main` al 2026-12-05):**
- **`resolve_sale_item_pricing`:**
  - la definición vigente está en `20261202122721_tenant_columns.sql`;
  - R0–R12 coinciden con §3.0;
  - las reglas se filtran solo por `product_id` (UUID global), sin `tenant_id`;
  - la lee `create_sale` y `create_sales_order`.
- **`customer_group_for_sale`:** devuelve `'minorista'` fijo y comprueba el grupo con `tenant_for_insert()`. Con la clave de servicio (el agente) no hay negocio en la sesión, así que usa el de respaldo de `platform_config`. El dominio lo corrige, porque recibe el negocio de `uow`.
- **`tenant_settings`** ya tiene `currency`, `default_tax_rate` (0,18) y `price_includes_tax` (true). Falta `default_customer_group`; T3 lo agrega.
- **`products.taxable` y `tax_code`** existen y ningún código los usa. Falta `tax_category`.
- **Permisos:** `pricing.edit` (solo el dueño) y `sales.manual_discount` ya están en `permissions.ts`.
- **Rutas de reglas:** 14 rutas en `server/api/pricing/` con `requireOwner` y el repositorio `server/modules/pricing/infra/supabasePricingRepository.ts` (más `app/*`, que solo reenvían).
- **Lectura del precio:** `server/api/sales/resolve-pricing.post.ts` (solo sesión) llama a la RPC con `supabaseSalesRepository.ts:94`.
  - El POS (`app/pages/sales.vue:487`) envía `sale_at` con la hora del navegador.
  - `refreshCartPricing` (`:534`) hace una petición por línea, en serie.
- **Agente:** `server/modules/agent/infra/supabaseAgentCatalog.ts:161` llama a la RPC con la clave de servicio.
- **Listas escolares:**
  - `server/api/school/all-lists-stock.get.ts:36-71`, `stock-analysis.get.ts:40-130` e `item-brands.ts:19` valoran con `products.sale_price`;
  - las columnas `pricing_*` de `school_list_item_brands` no las usa ningún código y están vacías en el seed;
  - los datos de producción se revisan en T2, con permiso para leerla.
- **Reglas en el seed:** 1 de grupo, 9 de presentación, 4 tramos mayoristas y 1 promoción. Grupos `minorista` y `mayorista`, sin ninguno inactivo: T4 los agrega para P4–P23.
- **Índices:** cada tabla de reglas tiene `(product_id)` y `(tenant_id)` por separado. R5 se resuelve en T6 si la medición lo pide.
- **`pnpm test:agent`** (`node --test`) está roto desde que esos tests pasaron a Vitest. Los 136 tests del agente corren en `pnpm test` (proyecto `unit`).

**Tareas ajustadas:**
- **T2:** la auditoría corre en local. En producción solo con permiso para leerla (`db:refresh` o una consulta de solo lectura); hasta entonces el informe es del seed.
- **T3:** agrega `products.tax_category` y `tenant_settings.default_customer_group`. Las demás columnas ya existen.
- **T4:** caracteriza la función SQL (P1–P23) y la ruta `resolve-pricing`, con la sesión del seed.
- **T6:** `setBasePrice` reemplaza a `LegacyBasePricePort` del catálogo, que se borra.
- **T8:**
  - sin interruptor: `resolve-pricing` llama al dominio;
  - las 14 rutas de reglas pasan a `layers/core/server/api/pricing/` con `defineApiHandler({ permission: 'pricing.edit' })`;
  - `sale_at` del cliente solo se respeta para el dueño.
- **T9:** el criterio «`pnpm test:agent` en verde» pasa a «`pnpm test` en verde»; T10 retira o corrige el script.
- **T10:** sin activación gradual. Borra `server/modules/pricing/` y la lectura por RPC de ventas y agente. **No** borra `resolve_sale_item_pricing` ni `customer_group_for_sale` (Fase 6).
- **Orden:** T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10. Cada tarea es un commit de la rama `claude/fase-4-precios`, y la fase sale en un solo PR. Cada commit con migración regenera `schema.ts`.

---

## 3. Modelo de dominio

### 3.0 Comportamiento actual (reglas exactas)

**`resolve_sale_item_pricing(product, unit, qty_uom, customer, sale_at)`** (`baseline.sql:1467`). Las reglas se aplican **en este orden**, y **cada una sobrescribe a la anterior**:

| # | Regla |
|---|---|
| R0 | **Entradas:** `unit` vacía → unidad base. `qty_uom` nula o ≤ 0 → **1**. `sale_at` por defecto `now()` |
| R1 | **Unidad:** `require_uom_code(unit)`; `factor = resolve_product_uom_factor` (error si no está configurada). `qty_base = qty_uom × factor` |
| R2 | **Grupo de cliente** (`customer_group_for_sale`, `:730`): sin cliente, sin grupo, o grupo inexistente o inactivo → `'minorista'` |
| R3 | **Precio base por unidad base** = el precio `retail` vigente más reciente de `product_prices` (vía la vista `product_catalog`); si no hay, `products.sale_price`; si no, 0. **Moneda** = la de ese precio, o `PEN` |
| R4 | **Precio por grupo de cliente** (`product_customer_group_prices`, por unidad base).<br>• Candidatas: activas; `customer_group` nulo **o** igual al del cliente; `starts_at` nulo o ≤ `sale_at`; `ends_at` nulo o ≥ `sale_at`.<br>• Orden: grupo exacto primero → `priority` asc → `starts_at` desc (nulos al final) → `created_at` desc.<br>• Gana la primera: `price_base = unit_price_base`.<br>• **Una regla con grupo nulo aplica a todos los clientes** |
| R5 | `price_uom = price_base × factor` |
| R6 | **Precio por presentación** (`product_presentation_prices`, por unidad de venta).<br>• Mismos filtros y orden que R4, más `unit_name = unidad resuelta` **por texto exacto**. La FK a `uom_catalog` impide guardar `Caja`, pero una regla con una unidad inactiva o no configurada nunca aplica (F4-T2).<br>• Si hay: `price_uom = price_uom de la regla`; `price_base = price_uom / factor` |
| R7 | **Mayorista** (`product_wholesale_tiers`, por unidad base).<br>• Candidatas: activas, `min_qty_base ≤ qty_base` **de esta línea**, más los filtros de grupo y fechas.<br>• Orden: `min_qty_base` desc (el tramo más alto alcanzado) → grupo exacto → `priority` → `created_at` desc.<br>• Si hay: `price_base = tramo`; `price_uom = price_base × factor`.<br>• **Sobrescribe al precio por presentación aunque este sea más barato** |
| R8 | **Promoción** (`product_promotions`).<br>• Candidatas: activas, `min_qty_base ≤ qty_base`, `starts_at ≤ sale_at` (obligatorio), `ends_at` nulo o ≥, grupo nulo o igual, `unit_name` nulo o igual.<br>• Orden: grupo exacto → unidad exacta → `priority` → `starts_at` desc → `created_at` desc.<br>• `percent`: `price_uom × (1 − v/100)`. `fixed_price_uom`: `price_uom = v`, **aunque sea mayor que el precio que había**.<br>• Luego `price_base = price_uom / factor` |
| R9 | **Redondeo:** `price_uom` y `price_base` a **4 decimales**, mínimo 0. Un porcentaje > 100 da precio 0 |
| R10 | **Salida:** `price_uom`, `price_base`, `factor`, `qty_base`, `unit_name`, `base_unit`, `customer_group`, `currency`, `source` (`base`/`customer_group`/`presentation`/`wholesale`, más `+promo_percent`/`+promo_fixed`) y `rule_type` |
| R11 | La **moneda de las reglas se ignora** (`product_customer_group_prices.currency` no se filtra) |
| R12 | Los límites de fecha son **inclusivos** |

**Ajuste manual** (dentro de `create_sale`, `baseline.sql:326-395`). Lo usará la Fase 6:

| # | Regla |
|---|---|
| M1 | Entradas por línea: `manual_discount_pct ≥ 0`, `manual_discount_amount ≥ 0` (por unidad de venta), `price_unit` explícito opcional (≥ 0) y `manual_discount_reason` |
| M2 | Si `pct > 0`, `amount > 0`, o `|price_unit − automático| > 0.0001`: exige rol dueño o encargado (permiso `sales.manual_discount`) **y** un motivo no vacío |
| M3 | `final = automático × (1 − pct/100) − amount`. Si `price_unit` difiere del automático, **`final = price_unit`** (anula el porcentaje y el monto) |
| M4 | `final` redondeado a 4 decimales; si es < 0, error `Precio final inválido` |
| M5 | `price_base = round(final / factor, 4)` |

**Totales hoy:**
- `total` de la línea = `qty_uom × final`, guardado en `numeric(12,2)`.
- Total de la venta = **suma de las líneas sin redondear**, redondeada al final.
- **No hay IGV:** existen `products.taxable` y `products.tax_code` (`baseline.sql:2235-2236`), pero ningún código los usa.

**Listas escolares en `main`.** `server/api/school/all-lists-stock.get.ts` y `stock-analysis.get.ts` usan `sale_price` para valorar listas y comparar marcas. Los resultados pueden diferir del precio del POS por grupo de cliente, cantidad o promoción. El baseline contiene campos de presentación y precio en `school_list_item_brands`. Verificar su uso y los datos existentes antes de retirarlos.

**Edición de reglas** (`supabasePricingRepository.ts`): sin validaciones más allá de que existan los ids. Se puede guardar una presentación con una unidad no configurada, un porcentaje > 100 o reglas idénticas que se pisan.

### 3.1 Entidades y objetos de valor

| Elemento | Tipo | Contenido |
|---|---|---|
| `BasePrice` | Agregado (historial) | `productId`, `priceList='retail'`, `amount: Money`, `validFrom`, `validTo?`, `isCurrent`. Fuente única del precio base (§3.5) |
| `RuleScope` | Valor | `productId`, `customerGroup \| null` (nulo = todos), `validity {startsAt?, endsAt?}`, `priority`, `active`, `createdAt` |
| `CustomerGroupPrice` | Regla | `scope` + `unitPriceBase: Money` |
| `PresentationPrice` | Regla | `scope` + `unit: UnitCode` + `priceUom: Money` |
| `WholesaleTier` | Regla | `scope` + `minQtyBase: Quantity` + `unitPriceBase: Money` |
| `Promotion` | Regla | `scope` (con `startsAt` obligatorio) + `name` + `unit?: UnitCode` + `kind: percent \| fixed_price_uom` + `value: Decimal` + `minQtyBase: Quantity` |
| `PriceResolution` | Valor (resultado) | Los campos de R10 + `appliedRuleIds` (nuevo, para auditoría en `pricing_detail`) |
| `ManualAdjustment` | Valor | `pct`, `amount`, `explicitPrice?`, `reason?` |
| `LinePrice` | Valor | `autoPriceUom`, `finalPriceUom`, `finalPriceBase`, `adjusted: boolean` |
| `TaxCategory` | Valor | `taxed` (gravado, SUNAT 10) · `exempt` (exonerado, 20) · `unaffected` (inafecto, 30) |
| `TaxBreakdown` | Valor | `category`, `rate`, `taxableAmount`, `taxAmount`, `total` |

### 3.2 Funciones puras del dominio

```ts
resolvePrice(input: {
  product: { id; baseUnit; conversions; taxCategory },
  basePrice: Money,
  rules: { customerGroup[]; presentation[]; wholesale[]; promotions[] },
  customerGroup: string,          // ya resuelto (R2)
  unit: UnitCode, qtyUom: Quantity, at: Date
}): PriceResolution                // R0–R12, idéntico a SQL

applyManualAdjustment(auto: PriceResolution, adj: ManualAdjustment,
  canAdjust: boolean): LinePrice   // M1–M5

computeLineTax(lineTotal: Money, category: TaxCategory,
  settings: { rate; priceIncludesTax }): TaxBreakdown

resolveCustomerGroup(customer?, activeGroups, defaultGroup): string   // R2
```

### 3.3 Modelo de impuestos (nuevo, D9, D13, D38)

1. **Configuración por negocio:**
   - `tenant_settings.price_includes_tax = true`;
   - `default_tax_rate = 0.18` (IGV de Perú; configurable porque la tasa puede cambiar por ley);
   - `default_customer_group = 'minorista'`. Hoy está fijo en `customer_group_for_sale`; pasa a ser configurable.
2. **Por producto:** `products.tax_category`, inicializada desde `taxable` (`true` → `taxed`, `false` → `exempt`). Se elimina `taxable` y `tax_code` en la Fase 7.
3. **Por línea** (redondeo por línea, D38):
   - `lineTotal = round2(qty_uom × finalPriceUom)`;
   - si la categoría es `taxed` y el precio incluye impuesto: `taxable = round2(lineTotal / (1 + rate))` y `tax = lineTotal − taxable`;
   - si es `taxed` y el precio excluye impuesto: el importe calculado es la base, `tax = round2(base × rate)` y `lineTotal = base + tax`;
   - si la categoría es `exempt` o `unaffected`: `taxable = lineTotal` y `tax = 0`.
4. **Documento:**
   - `total = Σ lineTotal`;
   - `taxTotal = Σ tax`;
   - `taxableTotal = Σ taxable`, agrupado por categoría.
5. El motor histórico redondea la suma al final; el nuevo suma líneas redondeadas. Cinco líneas de 1,004 dan respectivamente 5,02 y 5,00. Los tests comparan cada resultado exacto contra su regla (D56).
6. **SUNAT** exige reglas finas de redondeo (valor unitario con hasta 10 decimales). Se **validan con el proveedor de facturación** antes del módulo `einvoice-pe`; esta fase deja `computeLineTax` aislada para poder ajustarla sin tocar `resolvePrice`.

### 3.4 Invariantes de las reglas (validaciones al crear y editar)

| # | Validación | Hoy |
|---|---|---|
| V1 | Montos ≥ 0; `minQtyBase > 0`; `value > 0` | Lo cumplen los `CHECK` |
| V2 | `percent`: `0 < value ≤ 100` | No se valida (R9 lo convierte en 0) |
| V3 | `PresentationPrice.unit` y `Promotion.unit` deben ser la base o una conversión **activa** del producto, guardadas como **código canónico** | No se valida (R6 falla en silencio) |
| V4 | `startsAt < endsAt` cuando ambas existen | No se valida |
| V5 | `customerGroup` existe y está activo en el negocio | No se valida |
| V6 | **Solapamiento:** se rechaza una regla del mismo tipo, producto y grupo (y unidad, o `minQtyBase` en mayorista) con **la misma prioridad** y vigencias que se cruzan. Con prioridad distinta se permite, porque el orden es explícito | No se valida (el empate se resuelve en silencio por `created_at`) |

### 3.5 Decisiones de esta fase (confirmadas en F4-T1, §2.1)

- **Fuente única del precio base:** `product_prices` (historial), del contexto `pricing`.
  - `products.sale_price` queda como **copia derivada** hasta la Fase 7, porque la vista y `create_sale` la usan, y luego se elimina.
  - `catalog.saveProduct` deja de usar `LegacyBasePricePort` y llama a `pricing.setBasePrice`.
- **Las reglas actuales se conservan tal cual,** incluidas las sorprendentes (R4 con grupo nulo, R7 sobre la presentación, R8 fijo mayor que el precio). Cambiarlas es una decisión de negocio aparte («Mejoras propuestas»).
- **Listas escolares:**
  - el precio se calcula con `resolvePrice` en el momento de la cotización (grupo por defecto del negocio, o el del cliente si se conoce);
  - `pricing_rule_id` y `pricing_unit_name` se conservan como **presentación preferida**;
  - `pricing_price_uom` deja de usarse y se elimina en la Fase 8, cuando la papelería pase a ser un módulo vertical.

### 3.6 Eventos

| Evento | Cuándo |
|---|---|
| `BasePriceChanged` | `setBasePrice` cambia el precio vigente |
| `PriceRuleChanged` | Alta, edición o baja de cualquier regla (incluye tipo y producto) |

Se usan para invalidar cachés del POS y del agente y, en el futuro, para avisos al módulo de cotizaciones.

### 3.7 Casos de uso

| Caso de uso | Reemplaza | Notas |
|---|---|---|
| `resolvePrice(productId, unit, qty, customerId?, at?)` | `resolve_sale_item_pricing` (para el código TS) | Carga datos y llama a la función pura |
| `resolvePrices(lines[], customerId?)` | N llamadas en serie desde `pages/sales.vue` (`refreshCartPricing`) (auditoría P6) | **Una** consulta de reglas para todos los productos |
| `setBasePrice(productId, amount)` | Pasos 8–9 de `upsert_product_catalog` (puerto temporal de la Fase 3) | Historial + copia derivada |
| `createRule` / `updateRule` / `deleteRule` (por tipo) | `supabasePricingRepository.ts` y `server/modules/pricing/app/*` | Con las validaciones V1–V6 |
| `getRules(productId)` / `getCatalogs()` | Lecturas actuales | Consultas |
| `listPriceOptions(productId, customerId?)` | Nuevo contrato de consulta para los consumidores que requieran elegir presentación | Una opción por unidad con su precio resuelto |
| `applyManualAdjustment` / `computeLineTax` | Parte de `create_sale` | Expuestas en `pricing/index.ts`; las consume la Fase 6 |

---

## 4. Tareas

### F4-T1 — Validación de inicio de fase
Aplicar la regla de `fases/README.md`. Además:
- confirmar las decisiones de §3.5;
- confirmar la tasa de IGV vigente;
- decidir si la cotización escolar usa el grupo del cliente cuando se conoce.

**Terminado cuando:** el estado de la fase es «Validada».

### F4-T2 — Auditoría de datos de reglas
- **Objetivo:** saber qué datos actuales violan V2–V6 antes de activar las validaciones.
- **Archivos:** `scripts/audit/pricing-rules.sql` (solo lectura).
- **Pasos:** consultas que listan:
  - presentaciones o promociones con `unit_name` que no es un código canónico o no está configurado;
  - porcentajes > 100;
  - `starts_at ≥ ends_at`;
  - grupos inexistentes;
  - empates de solapamiento;
  - reglas con moneda ≠ la del negocio.
- **Terminado cuando:** existe un informe revisado con el dueño y los datos corregidos o aceptados. Las reglas con unidad mal escrita **hoy no aplican**: corregirlas **cambia precios**, y el dueño decide cada una.
- **Implementación (2026-12-05).**
  - **Resultado con datos reales y decisión del dueño (2026-12-16):** [4 precios con unidad sin configurar](anexos/fase-4-precios-sin-unidad.md); se corrigen al publicar.
  - `scripts/audit/pricing-rules.sql` corre en una transacción de solo lectura: `psql "$DATABASE_ADMIN_URL" -f scripts/audit/pricing-rules.sql`. Devuelve tres resultados:
    - una fila por hallazgo;
    - los clientes de grupos inactivos;
    - un resumen de reglas por negocio y tipo.
  - **Hallazgo: las FK ya cubren parte de V3 y V5.** `unit_name` (presentaciones y promociones) y `customer_group` (las cuatro tablas y `customers`) tienen FK compuestas a `uom_catalog` y `customer_groups`, desde el baseline. No se puede guardar `Caja` ni un grupo inexistente.
    - Lo que sí puede pasar es una unidad o un grupo **inactivos**, o una unidad que el producto no tiene configurada.
    - En los tres casos la regla no aplica hoy.
    - P11 (§4, F4-T4) se reformula: presentación con una unidad inactiva.
  - **Comprobaciones:**
    - V2: porcentaje mayor que 100;
    - V3: unidad inactiva o no configurada;
    - V4: inicio mayor o igual que el fin;
    - V5: grupo inactivo;
    - V6: empate de solapamiento;
    - R11: moneda distinta de la del negocio;
    - R2: clientes de un grupo inactivo.
  - **Prueba de la auditoría:** en una transacción revertida se insertó un caso de cada tipo y aparecieron los siete hallazgos más el cliente. Después no quedó nada en la base.
  - **Resultado sobre el seed local:** sin hallazgos. El negocio A tiene 1 regla de grupo, 9 de presentación, 4 tramos mayoristas y 1 promoción, todas activas. El negocio B no tiene reglas.
  - **Pendiente:** correrla sobre los datos de producción. Para eso hace falta tu permiso para leerla, con `pnpm db:refresh` o una consulta de solo lectura. Después, revisar contigo cada hallazgo. Hasta entonces el criterio de terminado queda abierto.

### F4-T3 — Migración de impuestos y configuración
- **Archivos:** `supabase/migrations/<fecha>_pricing_tax_settings.sql`, esquema Drizzle.
- **Pasos:**
  1. `products.tax_category text NOT NULL DEFAULT 'taxed' CHECK (...)`, inicializada desde `taxable`.
  2. Columnas de `tenant_settings` que falten (`price_includes_tax`, `default_tax_rate`, `default_customer_group`).
- **Terminado cuando:** las migraciones aplican limpias y se hizo `pnpm db:backup` antes de producción.
- **Implementación (2026-12-05).**
  - Migración `20261205225708_pricing_tax_settings.sql` y su vuelta atrás en `supabase/rollbacks/`.
    - `products.tax_category`: `text not null default 'taxed'`, solo con los valores `taxed`, `exempt` o `unaffected`. Los productos con `taxable = false` pasan a `exempt`; en el seed todos son gravados.
    - `tenant_settings.default_customer_group`: `text not null default 'minorista'`, un código en minúsculas y no vacío.
  - `default_customer_group` va **sin FK** a `customer_groups`, porque los ajustes de un negocio se crean antes que sus grupos (lo hace así el seed del negocio B). El dominio valida que el grupo exista y esté activo al cambiarlo, y `resolveCustomerGroup` (T5) recibe los grupos activos.
  - `catalog.saveProduct` no escribe `tax_category`: un producto nuevo queda gravado. Editarla desde la pantalla de productos queda para cuando la use el cálculo de impuestos de la venta (Fase 6).
  - `schema.ts` regenerado. Con cada `db reset`, drizzle-kit reordena las FK del archivo; la regeneración es estable mientras no se reinicie la base.
  - `tests/integration/pricingTaxSettings.test.ts`: los valores por defecto y las restricciones, en transacciones revertidas.

### F4-T4 — Tests de caracterización (matriz de precios)
- **Archivos:** `tests/characterization/pricing/resolvePrice.test.ts`, datos en `seed.sql`.
- **Producto de prueba P:**
  - base `unidad`; `caja = 12`; `paquete = 6`;
  - precio `retail` vigente 1,50; `products.sale_price` = 1,40, a propósito distinto;
  - grupos `minorista` y `mayorista` (activos) e `institucional` (inactivo).

| # | Caso | Esperado (`price_uom` / `source`) |
|---|---|---|
| P1 | Sin reglas, 1 unidad | 1,5000 / base |
| P2 | Producto sin `product_prices` | 1,4000 (`sale_price`) |
| P3 | Sin reglas, 1 caja | 18,0000; `price_base` 1,5000 |
| P4 | Sin cliente | grupo `minorista` |
| P5 | Cliente del grupo `institucional` (inactivo) | grupo `minorista` |
| P6 | Regla `mayorista` 1,20; cliente mayorista | 1,2000 / customer_group |
| P7 | Regla de grupo nulo (prio 50) a 1,30 + regla `mayorista` (prio 100) a 1,20; cliente mayorista | 1,2000 (gana el grupo exacto) |
| P8 | Regla de grupo nulo a 1,30; cliente minorista | 1,3000 (aplica a todos) |
| P9 | Regla vencida ayer / que empieza mañana / `ends_at = sale_at` | se ignora / se ignora / aplica |
| P10 | Presentación caja 16,00 | 16,0000; `price_base` 1,3333 / presentation |
| P11 | Presentación con una unidad inactiva del catálogo (la FK impide guardar `Caja`, F4-T2) | Error de unidad al vender en esa unidad; en unidad base, 1,5000 |
| P12 | Grupo 1,20 + presentación caja 16,00; 1 caja, cliente mayorista | 16,0000 (la presentación sobrescribe) |
| P13 | Presentación caja 12,00 + tramo `min 24` a 1,10; 2 cajas | 13,2000 / wholesale (sobrescribe a la presentación más barata) |
| P14 | Tramos `min 12` a 1,30 y `min 24` a 1,10; 20 u / 30 u | 1,3000 / 1,1000 |
| P15 | Tramo `min 24`; dos líneas de 12 u | Cada línea a 1,50 (el tramo es por línea) |
| P16 | Promoción 10 % | 1,3500 (unidad) / 16,2000 (caja) |
| P17 | Promoción `fixed_price_uom` 20,00 en caja (automático 18,00) | 20,0000 (sube el precio) |
| P18 | Promoción 150 % | 0,0000 |
| P19 | Promoción general 10 % + promoción solo caja 5 %; 1 caja | 17,1000 (gana la unidad exacta) |
| P20 | Promoción `min_qty_base 12`; 1 unidad | No aplica |
| P21 | `qty` 0 o negativa | Se evalúa como 1 |
| P22 | Unidad `''` / `docena` (sin configurar) | Base / error |
| P23 | Presentación 10,00 con factor 3 | `price_base` 3,3333 |

- **Ajuste manual** (pruebas de `applyManualAdjustment`, contrastadas con `create_sale` en la Fase 6):
  - M-a: cajero con `pct > 0` → error de rol.
  - M-b: encargado sin motivo → error.
  - M-c: 18,00 con 10 % y 0,50 → 15,7000.
  - M-d: `price_unit` 15 con 10 % → 15,0000.
  - M-e: `price_unit` igual al automático, cajero → permitido sin motivo.
  - M-f: resultado negativo → error.
- **Impuestos** (nuevos, sin equivalente actual):
  - T-a: 3 × 1,35 = 4,05 gravado al 18 % → base 3,43; IGV 0,62.
  - T-b: exonerado → base 4,05; IGV 0.
  - T-d: precio sin impuesto de 10,00 al 18 % → base 10,00, impuesto 1,80, total 11,80. Comprobar también el ejemplo de cinco líneas de §3.3.
  - T-c: venta de 3 líneas → totales iguales a la suma de líneas.
- **Terminado cuando:** P1–P23 pasan contra la función SQL (llamada directa a `resolve_sale_item_pricing`).
- **Implementación (2026-12-05).**
  - `tests/characterization/pricing/resolvePrice.test.ts`: P1–P23 en 16 casos contra `resolve_sale_item_pricing`, llamada como el negocio A por `app_backend`. Todos en verde sin tocar el SQL.
  - **Datos en una transacción, no en el seed (cambio respecto al plan).** P, P2, el grupo `institucional` inactivo y su cliente se crean en una transacción que se revierte al terminar el archivo, y cada caso agrega sus reglas bajo un `savepoint`. El seed y sus conteos (aislamiento, catálogo) no cambian, y los casos no se pisan entre sí.
  - Fecha de venta fija (`2026-06-15T12:00Z`), así P9 no depende del reloj. P11 usa una unidad inactiva (`rollo`), porque la FK impide `Caja` (F4-T2). P23 usa `metro = 3`.
  - Mensajes de error fijados: unidad inactiva da «Unidad "rollo" no existe en catálogo» (P11) y unidad sin configurar da «Unidad "docena" no configurada para este producto» (P22).
  - `tests/characterization/pricing/resolvePricingRoute.test.ts` caracteriza la ruta `POST /api/sales/resolve-pricing` (R1–R4):
    - la respuesta `{ pricing }` usa el precio vigente y no `sale_price` (SEED-030: 12 frente a 13);
    - unidad vacía o cantidad 0 dan 400 «Datos inválidos» en la ruta, aunque el SQL las aceptaría;
    - una unidad sin configurar da 500 con el mensaje del SQL;
    - la ruta respeta el `sale_at` del cliente (T8 lo restringe al dueño).
  - `tests/characterization/http.ts`: la llamada a una ruta con la sesión del dueño del seed, ahora común a catálogo y precios.
  - **Ajuste manual (M-a–M-f) e impuestos (T-a–T-d)** no tienen equivalente consultable hoy: el ajuste vive dentro de `create_sale` y el IGV no existe. Pasan a T5 como tests unitarios de `applyManualAdjustment` y `computeLineTax`. El contraste con `create_sale` queda en la Fase 6.

### F4-T5 — Dominio
- **Archivos:** `layers/core/server/contexts/pricing/domain/{rules.ts, resolvePrice.ts, manualAdjustment.ts, tax.ts, customerGroup.ts, errors.ts}` + tests.
- **Pasos:**
  1. Implementar §3.1–§3.4 con `Money`/`Quantity`.
  2. La matriz P1–P23 como tests unitarios de la función pura.
  3. Tests de propiedades: el precio nunca es negativo; la misma entrada da la misma salida.
- **Terminado cuando:** el dominio no tiene imports externos y la matriz está en verde.
- **Implementación (2026-12-05).**
  - `contexts/pricing/domain/`, sin imports fuera de su dominio y `shared/domain` (`pnpm depcruise` en verde):
    - `rules.ts`: tipos de regla de §3.1 (unión con `kind`), vigencia inclusiva (R12) y `validateRule` con V1–V6;
    - `resolvePrice.ts`: R0 y R3–R12 en el mismo orden y con los mismos desempates que el SQL; además devuelve `appliedRuleIds`, la regla ganadora de cada paso;
    - `customerGroup.ts`: `resolveCustomerGroup` (R2) con el grupo por defecto del negocio;
    - `manualAdjustment.ts`: `applyManualAdjustment` (M1–M5), con los mensajes de `create_sale`;
    - `tax.ts`: `computeLineTax` (§3.3) sobre `Money.lineTax` y `summarizeTaxes` para los totales del documento.
  - **La unidad (R1) no se repite:** `resolvePrice` recibe la unidad y el factor ya resueltos por `catalog.factorFor`, que tiene los mismos mensajes de error. T6 las compone.
  - **Precios como texto decimal exacto, no `Money` (cambio respecto a §3.1).** Los precios unitarios llevan 4 decimales y `qty_base` hasta 9 (cantidad × factor `numeric(12,6)`); `Money` sale con 2 y `Quantity` con 3. Se calcula con `parseBig` de `shared/domain`, sin `number`. Los importes de línea e impuestos sí usan `Money`.
  - **Impuesto incluido:** `Money.lineTax` calcula `tax = round2(total × r / (1 + r))` y la base como resto. Da lo mismo que `round2(total / (1 + r))` salvo en empates exactos, que al 18 % no ocurren.
  - `tests/unit/pricing/domain.test.ts` (32 tests): la matriz P1–P23 con los mismos valores que la caracterización; M-a–M-f; T-a–T-d y el ejemplo de cinco líneas; V1–V6; y propiedades con 300 entradas pseudoaleatorias reproducibles (precio nunca negativo y el mismo resultado con las reglas en otro orden).
  - Glosario (§18.1 de la arquitectura): `resolveCustomerGroup`, `validateRule`, `applyManualAdjustment`, `computeLineTax` y `summarizeTaxes`.

### F4-T6 — Aplicación, puertos e infraestructura
- **Archivos:** `contexts/pricing/application/*`, `contexts/pricing/infrastructure/drizzle*.ts`, `contexts/pricing/index.ts`.
- **Puertos:** `PriceRuleRepository` (carga en lote por lista de productos), `BasePriceRepository`, `CustomerGroupRepository`, `TenantSettingsPort`, `CatalogPort` (usa `catalog/index.ts`: `convertUnit`, conversiones), `EventPublisher`, `UnitOfWork`, `Clock`.
- **Pasos:**
  1. `resolvePrices` hace **una** consulta por tipo de regla para todos los productos del lote.
  2. Las consultas filtran por `active` y vigencia en SQL, y la decisión final se toma en la función pura.
  3. `setBasePrice` escribe el historial y la copia derivada `products.sale_price`.
- **Terminado cuando:** hay tests de integración en verde y `resolvePrices` de 20 líneas responde en < 150 ms en local.
- **Implementación (2026-12-05).**
  - **Puertos** (`application/ports.ts`), menos que los planeados:
    - `PricingRepository`: reglas, precio base, grupos y ajustes del negocio. Reúne los repositorios de reglas, precio base, grupos y ajustes, porque comparten transacción y negocio.
    - `UnitsPort`: unidades de los productos del lote. Su adaptador aplica `UnitCatalog` y `factorFor` del catálogo (por su `index.ts`) y lee unidades y presentaciones en tres consultas. Solo lee; las tablas siguen siendo del catálogo.
    - `PricingEvents` (outbox) y `now` (reloj). La transacción la da `uow` en la ruta, como en el catálogo.
  - **Casos de uso:**
    - `resolvePrices({ lines, customerId?, at? })`: una consulta por tipo de regla para todo el lote, con `active` y vigencia filtrados en SQL; la decisión final la toma `resolvePrice` (T5). Un producto ajeno o inexistente da «Producto no encontrado».
    - **No hay un `resolvePrice` de aplicación (cambio respecto a §3.7):** un precio suelto es `resolvePrices` con una línea, y así no choca con la función pura del mismo nombre.
    - `listPriceOptions`: una opción por unidad (la base primero) con su precio para una unidad.
    - `setBasePrice`: historial `retail` en PEN solo si el precio cambió, con evento `BasePriceChanged`, y siempre la copia en `products.sale_price`.
    - `saveRule` (crear con `id` nulo o editar), `deleteRule` y `getRules`. **`createRule`/`updateRule` se unen en `saveRule` (cambio respecto a §3.7).** La unidad se guarda como código canónico (`Cajas` → `caja`), se aplican V1–V6, una edición no cambia de producto y cada cambio publica `PriceRuleChanged` (`created`/`updated`/`deleted`).
    - `getCatalogs` pasa a T8 con su ruta, porque solo junta listas para la pantalla.
  - **Catálogo:** `LegacyBasePricePort` pasa a llamarse `BasePricePort` y su adaptador llama a `pricing.setBasePrice`. Se borra `legacy/legacyBasePrice.ts`. Guardar un producto ahora publica también `BasePriceChanged` cuando el precio cambia.
  - **Fechas con milisegundos:** las reglas creadas en el mismo milisegundo empatan en `createdAt`, mientras que el SQL desempata con microsegundos. T7 lo vigila.
  - `tests/integration/pricing/drizzlePricing.test.ts` (7 tests):
    - `resolvePrices` coincide con `resolve_sale_item_pricing` en los 30 productos del seed, en cada unidad, con cantidades 1, 12 y 50 y con o sin cliente;
    - 20 líneas en menos de 150 ms, después de una llamada de calentamiento;
    - productos y unidades inválidos; opciones por unidad; historial y evento de `setBasePrice`;
    - alta, validación, edición y baja de reglas; aislamiento de las reglas del negocio B.

### F4-T7 — Prueba de paridad en CI (hasta la Fase 6)
- **Objetivo:** mientras `create_sale` use la función SQL, el POS (TS) y la venta registrada (SQL) deben dar el mismo precio.
- **Archivos:** `tests/parity/pricing.test.ts`.
- **Pasos:**
  1. Ejecutar P1–P23 y una muestra aleatoria de productos y reglas del seed contra **ambas** implementaciones.
  2. Comparar los campos de R10.
  3. Afirmar por separado el resultado exacto de impuestos y redondeo de §3.3 tanto para el cálculo vigente como para el nuevo.
- **Terminado cuando:** la prueba es obligatoria en CI. **Se elimina en la Fase 6**, junto con la función SQL.
- **Implementación (2026-12-05).**
  - `tests/parity/pricing.test.ts`, dentro del proyecto `integration` de Vitest. Corre en el trabajo «Migraciones aplican limpio» del CI, que es un check obligatorio de `main`. Todo pasa como `app_backend` del negocio A, en transacciones revertidas.
  - **Matriz:** el producto P de T4 (más `metro = 3`) y P2, con las reglas de P1–P23 agrupadas en 10 escenarios. Cada escenario se evalúa con 6 unidades (vacía, base, presentaciones, una inactiva y una sin configurar), 6 cantidades (incluidas 0 y negativas) y 3 clientes. Compara los diez campos de R10, o el mensaje de error cuando falla.
  - **Muestra aleatoria reproducible:** 40 escenarios con hasta 6 reglas al azar sobre los productos del seed. Varían el tipo, el grupo, la prioridad, las fechas, si está activa, la unidad, la cantidad mínima y el valor. Cada uno se evalúa con todas las unidades del producto, 4 cantidades y 3 clientes.
  - **`created_at` distinto por regla:** las reglas insertadas en una misma transacción comparten `now()`, y entonces el orden del SQL entre ellas queda indefinido. El test les da segundos distintos. En producción, dos reglas con el mismo instante de creación podrían desempatar distinto (T6).
  - **Impuestos y redondeo (§3.3), cada uno exacto:**
    - cálculo vigente: el SQL de `create_sale` (`numeric(12,2)` por línea y la suma sin redondear redondeada al final) y `Money.sumThenRound`;
    - cálculo nuevo: `computeLineTax` y `summarizeTaxes`;
    - casos: cinco líneas de 1,004 (5,02 frente a 5,00, IGV 0,75), T-a y T-c.
  - Resultado: las dos implementaciones coinciden en todos los casos, sin tocar el SQL. Tarda unos 27 s en local.

### F4-T8 — Rutas HTTP
- **Archivos:**
  - `layers/core/server/api/sales/resolve-pricing.post.ts` (compatible)
  - `layers/core/server/api/pricing/resolve-batch.post.ts` (nuevo)
  - `layers/core/server/api/pricing/**` (reglas, catálogos)
  - esquemas en `shared/schemas/pricing.ts`
- **Pasos:**
  1. Lectura de precios: cualquier sesión del negocio.
  2. Edición de reglas: `permission: 'pricing.edit'`.
  3. Interruptor `ENGINE_PRICING=db|domain` en `resolve-pricing`.
  4. La edición de reglas pasa directo al dominio, porque solo agrega validaciones (V2–V6).
  5. En `resolve-pricing`, ignorar `sale_at` enviado por el cliente salvo para el dueño (hoy el POS puede enviar cualquier fecha).
- **Terminado cuando:** las pruebas de las rutas están en verde y la página de precios funciona con los mensajes de validación nuevos.
- **Implementación (2026-12-05).** Sin interruptor (§2.1): las rutas llaman al dominio.
  - **Rutas** en `layers/core/server/api/`, todas con `defineApiHandler`. Esquemas y traducción de nombres en `shared/schemas/pricing.ts`.
    - `sales/resolve-pricing.post.ts`: mismo cuerpo y respuesta `{ pricing }` que usa el POS. Permiso `products.view` (cualquier sesión del negocio).
    - `pricing/resolve-batch.post.ts` (nueva): `{ lines[], customer_id?, sale_at? }` → `{ pricing[] }` en el orden de las líneas, de 1 a 200 líneas.
    - `pricing/catalogs.get.ts` y `pricing/rules.get.ts`: las mismas formas que leía la pantalla de precios. Permiso `pricing.edit`.
    - Las 12 rutas de reglas pasan a 3 archivos con el tipo en la URL: `pricing/[kind].post.ts`, `pricing/[kind]/[id].patch.ts` y `pricing/[kind]/[id].delete.ts`. Los tipos son `presentation`, `wholesale`, `promotion` y `customer-group-price`, como antes; un tipo desconocido da 404. Permiso `pricing.edit`.
    - Se borran las 15 rutas de `server/api/pricing/` y `server/api/sales/resolve-pricing.post.ts`. `server/modules/pricing/` y la lectura por RPC de ventas quedan sin uso hasta T10.
  - **Cambios de comportamiento:**
    - una unidad sin configurar en `resolve-pricing` da **400** con el mismo mensaje (antes 500);
    - los importes de `pricing` salen como texto decimal (`"12.0000"`, `factor: "1"`), y se agrega `applied_rule_ids`. El POS ya los pasa por `round4`/`toNumber`;
    - `sale_at` del cliente solo se respeta para el dueño; los demás reciben el precio de ahora;
    - el PATCH de cualquier tipo de regla cambia solo los campos enviados y nunca cambia de producto. Antes solo el de presentación era parcial, y los otros ponían valores por defecto en los campos omitidos;
    - crear o editar una regla aplica V1–V6, con mensajes «Regla de precio inválida: …», y guarda la unidad como código canónico;
    - las reglas de cada tipo se listan por prioridad y luego la más nueva. Antes los tramos se ordenaban por cantidad mínima y las promociones por inicio.
  - `tests/integration/pricing/routes.test.ts` (6 tests, con sesiones reales del seed):
    - R1–R4 de `resolve-pricing` con los cambios de arriba (el dueño respeta `sale_at`, el cajero no);
    - `resolve-batch` igual a las llamadas sueltas;
    - permisos (el encargado recibe 403);
    - alta, lectura, edición parcial y baja de una regla, más los errores 400 y 404.
  - Reemplaza a `tests/characterization/pricing/resolvePricingRoute.test.ts`. `tests/characterization/http.ts` ahora acepta el usuario del seed y la consulta (`{ as, query }`).
  - **Pendiente de verificar en el navegador:** la pantalla de precios con los mensajes nuevos. Se hace en T9, al cambiar los consumidores.

### F4-T9 — Cambiar los consumidores
- **Archivos:**
  - `server/modules/sales/infra/supabaseSalesRepository.ts:94`
  - `server/modules/agent/infra/supabaseAgentCatalog.ts:161`
  - `server/api/school/{all-lists-stock.get.ts,stock-analysis.get.ts}`
  - `pages/sales.vue` (`refreshCartPricing`)
- **Pasos:**
  1. POS y agente → `pricing.resolvePrice` / `resolvePrices`, con interruptor.
  2. El agente sigue verificando el precio oficial (principio «la IA interpreta, el código verifica»).
  3. Listas escolares → `listPriceOptions` / `resolvePrices`.
  4. Verificar que la valoración de la lista y el POS aplican el mismo precio para igual negocio, cliente, cantidad, unidad y momento.
  5. El POS reprecia el carrito con **una** llamada a `resolve-batch`.
- **Terminado cuando:**
  - `pnpm test:agent` está en verde;
  - un cambio de regla se ve **al momento** en la cotización escolar;
  - el repreciado del carrito usa una sola petición.
- **Implementación (2026-12-05).**
  - **Agente:** `server/modules/agent/infra/agentQuote.ts` (`makeAgentQuote`) cotiza con `pricing.resolvePrices` en lugar de la RPC.
    - Sigue verificando cada precio dictado contra el oficial.
    - Como el agente aún no tiene negocio en su sesión, usa el negocio de respaldo (`platform_config.fallback_tenant_id`), igual que hacía la RPC.
    - El usuario es el vendedor (o el revisor en la mesa de revisión), porque las políticas RLS piden un miembro del negocio.
    - `makeSupabaseAgentCatalog` ya no cotiza. `server/utils/agent.ts` y `agentReview.ts` añaden la cotización por petición, y `getReviewDesk` recibe al revisor completo.
  - **Listas escolares:** `server/utils/schoolPricing.ts` (`priceSchoolItems`) pone en cada marca el precio que cobraría el POS: su unidad base, la cantidad del ítem, el grupo por defecto del negocio y el momento actual. Así el cálculo de las rutas no cambia.
    - `all-lists-stock.get.ts` y `stock-analysis.get.ts` pasan a `defineApiHandler` (`products.view`).
    - **Corrección de aislamiento:** estas rutas leían con el cliente de servicio las listas de **todos** los negocios. Ahora filtran por el negocio de la sesión.
    - `pricing_unit_name` / `pricing_rule_id` (presentación preferida) siguen sin usarse: están vacías en el seed y no tienen pantalla. Usarlas queda para cuando la papelería sea un módulo vertical (Fase 8).
    - `item-brands.ts` sigue mostrando `sale_price` como referencia en la edición de la lista; no valora nada.
  - **POS** (`app/pages/sales.vue`): `refreshCartPricing` reprecia el carrito con **una** llamada a `resolve-batch`. Si el lote falla (por ejemplo, una línea con una unidad que el producto ya no tiene), cada línea se cotiza por separado, y solo esa cae al precio base. Al agregar o cambiar una línea se sigue usando `resolve-pricing`. Se quita el aviso de «función de precios no encontrada», que ya no aplica.
  - **CI:** el trabajo de integración recibe `SUPABASE_SERVICE_ROLE` para probar las rutas escolares, y el de E2E recibe `DATABASE_URL` (corregido en T8).
  - **Tests:**
    - `tests/integration/pricing/agentQuote.test.ts`: la cotización del agente coincide con el SQL y conserva los errores de unidad;
    - `tests/integration/pricing/schoolPricing.test.ts`: un ítem con una promoción vigente se valora al precio del POS para su cantidad, no a `sale_price`;
    - `pnpm test` en verde, incluidos los 327 tests del agente y de rutas heredadas.
  - **Criterio de «un cambio de regla se ve al momento»:** no hay caché. Cada cotización escolar consulta las reglas al calcular, como prueba `schoolPricing.test.ts`.

### F4-T10 — Activación gradual y limpieza
- **Pasos:**
  1. `ENGINE_PRICING=domain` primero en staging y luego en producción, con 2 semanas de observación.
  2. Borrar `server/modules/pricing/app/*` (solo reenvían) y el repositorio antiguo.
  3. **No** borrar `resolve_sale_item_pricing` ni `customer_group_for_sale`: van en la lista de limpieza de la Fase 6.
- **Terminado cuando:** CI está en verde, la paridad está en verde y nada de TS llama a la RPC.
- **Implementación (2026-12-05).** Sin activación gradual (§2.1).
  - Se borran `server/modules/pricing/` (puertos, repositorio Supabase y los `app/*` que solo reenviaban), `server/modules/sales/app/resolvePricing.ts` y la lectura por RPC `resolvePricing` de `supabaseSalesRepository.ts` y su puerto.
  - Ningún código TS llama a `resolve_sale_item_pricing`. Los comentarios del agente nombran ahora `pricing.resolvePrices`. La función SQL y `customer_group_for_sale` siguen, porque las usan `create_sale` y `create_sales_order` (limpieza de la Fase 6), y la paridad (T7) las vigila.
  - Se retira el script `pnpm test:agent`, roto desde que sus archivos pasaron a Vitest; esos tests corren en `pnpm test` (proyecto `unit`). Se actualizan `AGENTS.md` y `docs/yachay-agent-api.md`.
  - Se eliminan 72 avisos de ESLint del código heredado.
- **Revisión del supervisor (2026-12-05), corregido:**
  - editar una promoción con el inicio vacío daba 500: `validateRule` lo rechaza con «la promoción necesita fecha de inicio» (test de dominio y de ruta);
  - una lista escolar fallaba entera si un producto no se podía cotizar (por ejemplo, unidad base inactiva): `priceSchoolItems` reintenta cada producto por separado, y el que falla conserva `sale_price` (test).
- **Deuda declarada (no bloquea la fase):**
  - la pantalla de precios muestra «Datos inválidos» sin detalle cuando zod rechaza el cuerpo, porque solo lee `statusMessage`; los mensajes de V1–V6 sí se ven. Se arregla con la pantalla (Fase 9);
  - el agente cotiza en `platform_config.fallback_tenant_id`, que se borra al abrir el segundo negocio: antes de esa puerta, el agente necesita el negocio de su sesión;
  - en `sales.vue`, un repreciado en curso puede cruzarse con un cambio del carrito (la línea nueva se cotiza aparte y no se pierde);
  - la paridad (T7) compara `factor` y `qty_base` como `Number`, y la muestra aleatoria no fuerza empates de `created_at` (§T6);
  - `catalog` y `pricing` se importan entre sí por sus `index.ts` (el catálogo guarda el precio con `pricing`; `pricing` usa `UnitCatalog`/`factorFor`). No hay ciclo en tiempo de carga.

---

## 5. Cómo verificar

```bash
pnpm vitest run layers/core/server/contexts/pricing
```
```bash
pnpm vitest run tests/characterization/pricing tests/parity/pricing.test.ts
```
```bash
pnpm test:agent
```

Playwright:
1. Crear una promoción del 10 % para la caja.
2. En el POS, agregar 2 cajas: se ve el precio con promoción.
3. Cambiar al cliente mayorista: el carrito se reprecia con **1** petición.
4. Abrir una cotización escolar: refleja la promoción.

---

## 6. Cómo volver atrás

- `ENGINE_PRICING=db` devuelve el POS y el agente a la RPC. Las listas escolares no tienen interruptor: se revierte su PR.
- Las validaciones V2–V6 solo afectan a reglas **nuevas o editadas**; quitarlas es revertir un PR.
- F4-T3 es aditiva.

---

## 7. Riesgos

| # | Riesgo | Mitigación |
|---|---|---|
| R1 | TS y SQL divergen y el POS muestra un precio distinto del que registra la venta | Prueba de paridad obligatoria (F4-T7) hasta la Fase 6 |
| R2 | Corregir unidades mal escritas en reglas (F4-T2) cambia precios reales | Cada corrección la aprueba el dueño; se comunica antes |
| R3 | Las cotizaciones escolares cambian de precio porque dejan de usar el precio guardado | Avisar al dueño; comparar las cotizaciones de las listas activas antes y después |
| R4 | El redondeo del IGV no coincide con SUNAT | `computeLineTax` aislada; validar con el proveedor antes de `einvoice-pe` |
| R5 | Rendimiento del lote con muchas reglas | Consultas por lote y con índices `(tenant_id, product_id, active)` en las tablas de reglas (coordinar con la Fase 7) |
| R6 | Las RPC antiguas y `auth.uid()` con conexión directa | Mismo R1 de la Fase 3, resuelto en la Fase 2 |

### Mejoras propuestas (decisión de negocio, fuera de esta fase)

- Que el mayorista **no** sobrescriba un precio por presentación más barato: usar el menor, o un orden configurable.
- Que una promoción de precio fijo nunca suba el precio.
- Que una regla de grupo nulo se distinga de forma explícita como «para todos» en la interfaz.
- Tramos mayoristas por **carrito** (suma de líneas del mismo producto) en lugar de por línea.
- Filtrar las reglas por moneda cuando haya varias monedas (D13).

---

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-05 | **F4-T10:** limpieza: se borran `server/modules/pricing/` y la lectura por RPC de ventas; nada de TS llama a `resolve_sale_item_pricing`; se retira `pnpm test:agent`. |
| 2026-12-05 | **F4-T9:** agente, listas escolares y POS sobre `pricing` (cotización del agente por dominio, valoración escolar al precio del POS y aislada por negocio, carrito en una sola petición). |
| 2026-12-05 | **F4-T8:** rutas de precios con `defineApiHandler` sobre el dominio (`resolve-pricing` compatible, `resolve-batch` nueva, reglas en 3 archivos por tipo, catálogos y reglas). Se borran las 15 rutas antiguas. |
| 2026-12-05 | **F4-T7:** prueba de paridad TS frente a SQL (matriz P1–P23, 40 escenarios aleatorios del seed, impuestos y redondeo de §3.3), obligatoria en CI hasta la Fase 6. |
| 2026-12-05 | **F4-T6:** puertos, casos de uso (`resolvePrices`, `listPriceOptions`, `setBasePrice`, `saveRule`, `deleteRule`, `getRules`) y adaptadores Drizzle. El catálogo guarda el precio con `pricing.setBasePrice`. Coincide con el SQL en todo el seed y 20 líneas tardan menos de 150 ms. |
| 2026-12-05 | **F4-T5:** dominio puro de precios (reglas y V1–V6, `resolvePrice`, grupo de cliente, ajuste manual e impuestos) con la matriz P1–P23, M, T y propiedades en verde. Precios como decimales exactos de 4 cifras; la unidad la resuelve `catalog.factorFor`. |
| 2026-12-05 | **F4-T4:** caracterización P1–P23 contra `resolve_sale_item_pricing` (datos en una transacción revertida, no en el seed) y R1–R4 de la ruta `resolve-pricing`; M y T pasan a T5. |
| 2026-12-05 | **F4-T3:** `products.tax_category` (desde `taxable`) y `tenant_settings.default_customer_group` (sin FK), con su vuelta atrás y tests. |
| 2026-12-05 | **F4-T2:** auditoría de solo lectura `scripts/audit/pricing-rules.sql`, probada con un caso por comprobación; el seed está limpio. Las FK impiden unidades y grupos inexistentes, así que P11 se reformula. Falta correrla sobre producción (con permiso). |
| 2026-12-05 | **F4-T1:** fase validada (§2.1). Sin interruptor (T7 de paridad se mantiene), IGV 18 % incluido, listas escolares con el grupo del cliente y §3.5 confirmado. Referencias al día y tareas ajustadas. |
| 2026-11-18 | Se documentan ambos modos de precio y casos exactos de redondeo acumulado. |
| 2026-11-18 | Consolidación: D51 (fuente única del precio, `tax_category`, `default_customer_group`) y D56 (diferencia de ±0,01 por redondeo por línea, tolerada en los tests). El precio manual queda sujeto a `sales.manual_discount`, concedible por usuario (D57). |
| 2026-11-18 | Documento inicial, escrito antes de implementar. |
