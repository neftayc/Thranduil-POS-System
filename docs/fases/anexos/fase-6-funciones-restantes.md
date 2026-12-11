# Fase 6: funciones SQL que quedan en `public`

> Inventario del 2026-12-11 sobre la base local, después de la T12. Se cuentan las llamadas por `rpc()` desde el código y las referencias en otras funciones, políticas RLS, triggers, valores por defecto y tareas `cron`.

## Se conservan

| Finalidad | Funciones | Quién las usa |
|---|---|---|
| Aislamiento y membresías | `current_tenant`, `current_app_user`, `tenant_for_insert`, `can_access_tenant`, `definer_tenant`, `tenant_role`, `has_tenant_role`, `membership_role`, `is_owner`, `user_role` | Políticas RLS, valores por defecto de `tenant_id`, el guard de rutas y el agente (`user_role`) |
| Auth y sesión | `custom_access_token_hook`, `session_context`, `session_tenant`, `handle_new_user` (trigger), `user_id_by_email` | Hook de Supabase Auth, login y administración de usuarios |
| Ubicaciones y stock | `default_location_id`, `set_default_location` (trigger), `expire_due_reservations` | Casos de uso de inventario y ventas, y el barrido de reservas |
| Eventos | `outbox_trigger_dispatch`, `outbox_pending_alert` | Tarea `cron` del despachador y su alerta |
| Búsqueda | `search_normalize`, `refresh_product_search_index` y sus tres triggers, `search_products_hybrid`, `product_search_pending`, `match_products` | Índice de búsqueda y catálogo del agente; `match_products` todavía lo usa `aiLogic` |

## Se retiran al publicar, en una migración aparte y última

No se borran todavía. Producción sigue con estas funciones hasta que se despliegue el código nuevo. Además, `reconcile_stock()` lee `products.stock_on_hand` para conciliar el saldo, así que el orden es:

1. Correr la conciliación en producción.
2. Desplegar el código.
3. Aplicar esta migración.

| Función | Reemplazo |
|---|---|
| `create_sale` | `registerSale` (T5, T10) |
| `create_sales_order`, `pay_sales_order`, `generate_sales_order_code` | `createOrder`, `payOrder` y la serie `P001` (T7) |
| `create_purchase` | `registerPurchase` (Fase 5) |
| `resolve_sale_item_pricing`, `customer_group_for_sale` | `resolvePrices` (Fase 4) |
| `resolve_payment_method_code`, `sales_payment_method_guard` y su trigger | La validación del método de pago en `registerSale` |
| `reconcile_stock` | Se usa una sola vez al publicar |

Hay otras cuatro funciones que solo usan las que se retiran: `require_uom_code`, `resolve_product_uom_factor`, `resolve_uom_code` y `normalize_uom_code`. El catálogo ya resuelve las unidades en el dominio. Antes de borrarlas hay que confirmar que ninguna restricción `check` ni ningún índice las use.

En la misma migración se borran `products.stock_on_hand` y `products.avg_cost` (D20). Desde la T12 ninguna lectura del código las usa: todas leen `product_catalog`, que calcula el stock con el saldo de la ubicación principal.
