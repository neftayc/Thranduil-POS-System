# Fase 7 — Inventario de acceso directo a Supabase (F7-T12)

Fecha: 2026-12-11. Método: búsqueda de `getSupabaseUserClient`, `getSupabaseAdminClient` y `.rpc(` en `server/`, `app/` y `layers/`.

**El navegador no llama a PostgREST.** Ninguna página usa el cliente de Supabase. Todo el acceso pasa por el servidor.

## Rutas que todavía usan PostgREST desde el servidor

| Zona | Archivos | Cliente | Aislamiento | Fase que lo mueve |
|---|---|---|---|---|
| Listas escolares (CRUD) | `server/api/school/{institutions,grades,sections,lists,list-items,item-brands}.ts` | admin | **Arreglado en F7-T12:** cada consulta filtra por el negocio de la sesión y cada alta lo fija | F8 (capa papelería) |
| Listas escolares (stock) | `server/api/school/{all-lists-stock,stock-analysis}.get.ts`, `server/utils/schoolPricing.ts` | admin | ya filtraban por negocio | F8 |
| Cotizaciones de proveedor | `server/api/suppliers/quotes/**` (7 archivos) | usuario (RLS) | RLS | F8 |
| Combos | `server/api/combos/plans.{get,put}.ts` | usuario (RLS) | RLS | F8 |
| Útiles con IA | `server/api/utiles/{analyze-image,match}.post.ts` | usuario (RLS) | RLS | F8 |
| Búsqueda de productos | `server/api/products/search.get.ts` | usuario (RLS) | RLS | F8 |
| Productos, clientes, proveedores, mantenimiento | `server/modules/{products,customers,suppliers,maintenance}/infra/*` | usuario (RLS) | RLS | F8 |
| Agente: catálogo | `server/modules/agent/infra/supabaseAgentCatalog.ts` (RPC `search_products_hybrid`) | admin | **Pendiente:** lee el catálogo, los clientes y los métodos de pago sin filtrar por negocio. La venta sí se registra en el negocio correcto (`registerSale` con RLS), así que no mezcla dinero ni stock, pero puede mostrar o proponer productos de otro negocio. El catálogo es uno por proceso (caché e indexación compartidas); hacerlo por negocio es diseño de F8. | F8 |
| Agente: otros | `agentQuote.ts` (`platform_config`), `supabaseSellerAuth.ts` (RPC `user_role`), `agentReview.ts` (`profiles`) | admin / usuario | por usuario | F8 |
| Administración y sesión | `server/modules/admin/infra/*` (RPC `user_id_by_email`), `server/modules/auth/infra/*` (RPC `session_context`) | admin / usuario | por usuario; integración con Supabase Auth, se conserva | — |

## Retiro de privilegios de `authenticated` (paso 4)

**Queda para staging, con permiso.** Las rutas con cliente de usuario de la tabla anterior todavía dependen de los permisos de `authenticated` sobre productos, clientes, proveedores, cotizaciones y combos. Retirarlos hoy rompería esas pantallas.

**Cuándo se hace.** Después de que F8 pase esas rutas a Drizzle con `app_backend`: se revocan los privilegios y las RPC comerciales y se prueban POS, compras, listas, agente y reportes en staging (F2 §1.2).
