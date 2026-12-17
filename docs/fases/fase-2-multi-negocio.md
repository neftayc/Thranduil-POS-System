# Fase 2 — Multi-negocio

> **Estado:** Publicada el 2026-12-16, con F2-T6 ([registro](../publicacion-2026-12-16.md)) · Terminada en desarrollo (2026-12-02) · Validada el 2026-12-02. · **Detalle:** completo (tablas, datos, RLS).
> Referencias de [`../arquitectura.md`](../arquitectura.md): §5.2, §6.3, §6.4, §7, §10 y D4, D7, D20, D21, D37, D42–D45.
> Las referencias a `baseline.sql` apuntan a `supabase/migrations/20261116120000_baseline.sql` al 2026-11-18.

## 1. Objetivo y alcance

Convertir la base de datos en **multi-negocio**:
- toda tabla de negocio lleva `tenant_id`;
- RLS aísla por negocio;
- los roles pasan a ser por negocio (`memberships`);
- la papelería queda migrada como **negocio #1**, sin pérdida de datos y sin cambios visibles para sus usuarios.

**Entra:**
- tablas de plataforma (`tenants`, `memberships`, `tenant_settings`, `tenant_modules`, `locations`, `platform_admins`, `platform_config`, `membership_permissions`, `session_tenants`);
- `tenant_id` en todas las tablas de negocio y restricciones únicas y FK que lo incluyen;
- RLS reescrita;
- hook de token de Supabase Auth;
- migración de datos;
- borrado de tablas obsoletas;
- test de aislamiento;
- ventana de mantenimiento (D21).

**No entra (y en qué fase va):**

| Tema | Fase |
|---|---|
| `location_id` en stock, FIFO y movimientos | F5. Aquí solo se crea la ubicación #1, así no se toca dos veces el FIFO en PL/pgSQL |
| `document_series` (D42) | F6. Nace junto con el documento de venta; crearla ahora sería diseñarla sin su modelo |
| Revocar los permisos de `authenticated` sobre las tablas | Al terminar F7 (ver §1.1) |
| Prefijos `pap_` de las tablas escolares | F8 |
| Alta de un segundo negocio | Prohibida hasta cumplir la puerta de §1.2 |

### 1.1 La tensión PostgREST ↔ multi-negocio (leer antes de empezar)

Hasta que las Fases 3 a 7 reemplacen el acceso a datos, casi todo el servidor sigue usando **supabase-js / PostgREST** con el JWT del usuario. Por ejemplo, los `server/modules/*/infra/supabase*Repository.ts` y las RPC `create_sale`, `create_purchase`, `pay_sales_order`, etc.

PostgREST **no puede ejecutar `set_config('app.tenant_id')`** por petición. Tampoco se pueden revocar sus permisos en esta fase, porque el sistema dejaría de funcionar. Por eso el negocio debe llegar a la BD por dos caminos, y RLS acepta ambos:

| Camino | Quién lo usa | Cómo llega el negocio |
|---|---|---|
| **JWT** | supabase-js con token de usuario: repositorios actuales, RPC y el vendedor del agente | Claim `tenant_id`, inyectado por un **Custom Access Token Hook** de Supabase Auth a partir de la selección vigente de esa sesión verificada (D64) |
| **`set_config`** | Drizzle con el rol `app_backend` (F1, `UnitOfWork`) | `set_config('app.tenant_id', …, true)` en cada transacción |

`public.current_tenant()` lee primero `app.tenant_id` y, si no existe, el claim del JWT. **Con esto no hay que revocar PostgREST en F2.** Solo se revoca `anon`, que tras la Fase 0 no lee tablas: solo usa la API de Auth. La revocación de `authenticated` se hace cuando ya no quede ningún acceso a datos por supabase-js, al cierre de F7.

**Riesgos que este camino deja abiertos, aceptables solo con un único negocio:**
1. Las rutas con **service-role** (cliente admin) se saltan RLS y no envían JWT. La lista vigente está en [§1.2](#lo-que-debe-desaparecer-f2-t9). Sus inserciones obtienen el negocio por el *fallback* de negocio único (§4, F2-T2).
2. Las funciones de negocio **`SECURITY DEFINER`** (`create_sale`, `create_purchase`, `create_sales_order`, `pay_sales_order`, `upsert_product_catalog`, `replace_product_unit_conversions`, `resolve_sale_item_pricing`…) se saltan RLS. Hoy leen por `id` sin filtrar por negocio. Las FK compuestas de §4 impiden que *escriban* referencias cruzadas, pero no que *lean* datos de otro negocio. Estas funciones se reemplazan en F3–F6 ([lista](#lo-que-debe-desaparecer-f2-t9)).

### 1.2 Puerta para el segundo negocio

Registro único para autorizar el alta en producción. F6-T13 acredita el flujo de venta y las fases posteriores completan las comprobaciones pendientes.

- [ ] Todas las rutas accesibles, búsquedas, reportes y tareas respetan el negocio. Retiradas las RPC de negocio heredadas, el acceso administrativo a datos comerciales y el respaldo de negocio único. F7 acredita la revocación de acceso directo de `authenticated` según D46.
- [ ] Dos negocios sintéticos superan las pruebas de aislamiento. Cada módulo y canal habilitado tiene credenciales y ámbito comprobados. Los que estén pendientes quedan inaccesibles desde API, tareas y eventos.
- [ ] Selector, concesiones, suspensión, invitación y recuperación probados con dos negocios y un usuario con roles diferentes en ambos.
- [ ] Alta en staging con la configuración prevista y recorrido completo de [ventas y caja](fase-6-ventas-caja.md) F6-T13. Sentry activo y siete días de conciliación sin diferencias.
  - 2026-12-11: ensayo local de F6-T13 superado, con el negocio B y un usuario con membresías en A y B. Falta el ensayo en staging.
- [ ] Límites de uso, SMTP, alojamiento comercial, Supabase Pro y restauración PITR ensayada (D26–D28, D44). Registrar fecha, versión, responsable y evidencia antes del alta real.

#### Lo que debe desaparecer (F2-T9)

Inventario al 2026-12-02 (`main` en `295aaf6`). Cada fase tacha sus filas (`~~…~~`) al retirarlas; la puerta exige la tabla entera tachada.

**Cliente service-role** (`grep -rn getSupabaseAdminClient server layers`, más un `createClient` directo con `SUPABASE_SERVICE_ROLE` que ese grep no detecta):

| Elemento | Archivo | Fase |
|---|---|---|
| CRUD escolar (instituciones, grados, secciones, listas, ítems, marcas) | `server/api/school/{institutions,grades,sections,lists,list-items,item-brands}.ts` | F8 (vertical `papeleria`) |
| Cobertura de stock de listas (R7) | `server/api/school/{stock-analysis,all-lists-stock}.get.ts` | F7 |
| Reposición por ventas (R5) | `server/api/reports/sales-restock.get.ts` | F7 |
| Reposición escolar (R6) | `server/api/reports/school-restock.get.ts` | F7 |
| ~~Gestión de usuarios: lee y escribe `profiles.role`~~ | `server/modules/admin/infra/supabaseAdminRepository.ts` | ~~F2-T3 paso 5~~: trabaja sobre las membresías y `profiles.role` ya no existe (T10). `auth.admin` queda como adaptador de plataforma (alta e invitación) |
| Catálogo, stock e indexación de búsqueda del agente | `server/modules/agent/infra/supabaseAgentCatalog.ts` | F8 (agente) |
| Catálogo del selector (`createClient` directo) | `server/modules/agent/infra/supabaseSelectorCatalog.ts` | F8 (agente) |

`supabaseSellerAuth.ts` usa el cliente admin solo para `auth.admin.signOut`, sin datos de negocio: se mantiene como operación de plataforma (arquitectura §service-role).

**Funciones `SECURITY DEFINER` de negocio** (última definición en `supabase/migrations/`, contrastada con `pg_proc.prosecdef` local):

| Elemento | Archivo | Fase |
|---|---|---|
| `upsert_product_catalog`, `replace_product_unit_conversions`, `ensure_product_category` | `permisos_en_funciones.sql`; `baseline.sql:768` | F3 |
| `products_category_guard`, `products_unit_guard` (triggers) | `baseline.sql:1096`, `:1146` | F3 |
| `create_purchase` | `permisos_en_funciones.sql:18` | F5 |
| `purchase_items_sync_base_fields` (huérfana) | `baseline.sql:1160` | F5 |
| `create_sale`, `pay_sales_order` | `baseline.sql:243`, `:925` | F6 |
| `create_sales_order` | `permisos_en_funciones.sql:452` | F6 |
| `resolve_payment_method_code`, `sales_payment_method_guard` (trigger) | `baseline.sql:1385`, `:1683` | F6 |
| `resolve_sale_item_pricing`, `customer_group_for_sale` | `baseline.sql:1467`, `:730` | F6 (F4 las reproduce en TS) |
| `require_uom_code`, `resolve_uom_code`, `resolve_product_uom_factor` | `baseline.sql:1366`, `:1650`, `:1417` | F6 (viven mientras quede una RPC que las use) |
| `search_products_hybrid`, `product_search_pending`, `refresh_product_search_index`, `trg_{products,categories,synonyms}_search_index` | `baseline.sql:1712`, `:1078`, `:1248`, `:1776–1804` | Se quedan en SQL; F2-T4 las limita al negocio y F3 lo prueba (C14) |

Se mantienen a propósito, porque no leen datos de un negocio por parámetro: las de plataforma de F2 (`membership_role`, `session_tenant`, `tenant_role`, `tenant_for_insert`, `custom_access_token_hook`, y `user_id_by_email`, solo para service_role), las de identidad (`user_role`, `is_owner`, `handle_new_user`) y `outbox_trigger_dispatch` (F1-T15, solo lee el vault y llama al despachador).

## 2. Requisitos previos

- **Fase 0 terminada.** Registro público cerrado (`profiles_update_own` ya no permite cambiar `role`). Webhook de WhatsApp desactivado (D17). Los `stg_*` y las cachés quedan con RLS o borrados.
- **Fase 1 terminada:**
  - Nuxt 4;
  - rol `app_backend` (NOBYPASSRLS) + Drizzle + `UnitOfWork` con `set_config('app.tenant_id' | 'app.user_id')`;
  - guard + `defineApiHandler`;
  - Vitest;
  - `supabase/seed.sql`;
  - **staging operativo (D43)**, con `scripts/db.sh` capaz de apuntar a staging.
- Ensayo completo de esta fase en staging, con una copia del esquema y datos sintéticos de volumen parecido al real.
- Ventana de mantenimiento acordada con la papelería (D21). La duración estimada sale del ensayo.

## 3. Validación de inicio (2026-12-02)

**Cierre de F1.** Terminada en desarrollo; T7 (staging), T9 (Sentry) y T10 (Renovate) aplazadas. Sin staging, el ensayo de la fase, la ventana (D21) y F2-T6 se hacen al publicar en producción, que requiere permiso del dueño. El requisito de staging queda dispensado mientras se trabaje solo en desarrollo.

**Decisiones del dueño:**
- **Sin código de transición.** Todo llega a producción en una sola publicación, así que el servidor pasa directo al modo por membresías. No hay modo de negocio único en la aplicación ni reconciliación al entrar en la ventana (F2-T3, pasos 1 y 3). El respaldo `tenant_for_insert()` de la BD se mantiene: lo necesitan las rutas service-role y las RPC antiguas.
- **Invitaciones y recuperación, después.** Entran ahora memberships, selección por sesión, cambio de negocio, permisos concedidos (D57) y gestión de usuarios desde las membresías. La invitación con cuenta pendiente y los enlaces de recuperación canjeados en el servidor (F2-T3, paso 5) pasan a la puerta §1.2, que ya los exige.
- **Código mínimo:** sin capas ni abstracciones que no pidan los criterios de terminado.

**Contraste con el código (`main` en `b139e05`):**
- F1-T18 ya borró `stg_*`, `import_batches` y `whatsapp_sessions`: salen de F2-T4 y F2-T10.
- `outbox_events` (F1-T15) ya tiene `tenant_id`, sin FK: F2-T4 le añade la FK y el `DEFAULT`. `outbox_deliveries` hereda el negocio de su evento.
- `image_cache` y `match_cache` siguen vivas (D49): `match_cache` recibe `tenant_id`, como indica el registro de 2026-11-18.
- Rutas service-role vigentes (`grep getSupabaseAdminClient`): `server/api/reports/{sales,school}-restock.get.ts`, las 8 de `server/api/school/*`, `supabaseAdminRepository.ts`, `supabaseAgentCatalog.ts` y `supabaseSellerAuth.ts`. Ya no existen `utiles/embed-catalog.post.ts` ni `webhook/notify-order-ready.post.ts`, y `products/search.get.ts` no usa el cliente admin.
- El baseline tiene 49 FK entre tablas de negocio (el plan decía 48) y 15 hacia `auth.users` o `profiles`.
- El rol sale hoy de `profiles.role` vía `getUserRole` (`server/utils/auth.ts`) y el guard fija `tenantId = DEFAULT_TENANT_ID`. El hook está comentado en `supabase/config.toml`.

**Orden de PR ajustado:** T2 → T3 → T4 (incluye el seed de T1, escrito contra el esquema final) → T5 → T8 → T9 → T10. F2-T7 se reparte: cada PR con migración regenera `schema.ts` (`pnpm db:schema`). F2-T6 se hace en la publicación.

## 4. Tareas en orden

**Despliegue de la fase:**
- **F2-T1 a F2-T3** son **aditivas**: no cambian el comportamiento y se despliegan antes de la ventana.
- **F2-T4 a F2-T7** se aplican **dentro de la ventana**.
- **F2-T8 a F2-T10** van después.

---

### F2-T1 · Datos de prueba de dos negocios

- **Objetivo:** que los tests y staging tengan siempre al menos dos negocios.
- **Archivos:** `supabase/seed.sql`.
- **Pasos:** sembrar el negocio A (papelería sintética) y el B (ferretería sintética), cada uno con:
  - 2 usuarios (dueño y cajero) y 1 usuario con membresía en ambos;
  - productos con el **mismo `sku`** en A y B;
  - categorías, unidades, métodos de pago y grupos de cliente con los **mismos `code`**;
  - una compra, una venta, un pedido y un conteo.

  El seed se escribe contra el esquema final de F2 y se activa junto con F2-T4.
- **Terminado:** `pnpm db:reset` deja ambos negocios cargados, sin errores.

---

### F2-T2 · Migración A: tablas y funciones de plataforma (aditiva)

- **Objetivo:** crear la estructura de plataforma y el negocio #1 sin tocar las tablas existentes.
- **Archivos:** `supabase/migrations/<ts>_platform_tenancy.sql`; `supabase/rollbacks/<ts>_platform_tenancy_down.sql`.

**Tablas:**

```sql
tenants (
  id uuid PK DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,               -- 'papeleria-kuska'; futuro subdominio
  name text NOT NULL,
  business_type text NOT NULL,             -- 'papeleria' | 'ferreteria' | 'taller' | …
  plan text NOT NULL DEFAULT 'free',       -- D15
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id)
)

memberships (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','manager','cashier')),   -- matriz §10.1
  is_default boolean NOT NULL DEFAULT false,   -- preferencia para el selector; la selección efectiva pertenece a la sesión
  active boolean NOT NULL DEFAULT true,
  invited_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
)
-- UNIQUE (user_id) WHERE is_default  ·  INDEX (user_id)

tenant_settings (
  tenant_id uuid PK REFERENCES tenants(id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'PEN',            -- D13
  timezone text NOT NULL DEFAULT 'America/Lima',
  locale text NOT NULL DEFAULT 'es-PE',
  default_tax_rate numeric(6,4) NOT NULL DEFAULT 0.18,   -- D9
  price_includes_tax boolean NOT NULL DEFAULT true,      -- D9
  money_decimals smallint NOT NULL DEFAULT 2,
  quantity_decimals smallint NOT NULL DEFAULT 3,         -- D38
  updated_at timestamptz NOT NULL DEFAULT now()
)

tenant_modules (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  module_id text NOT NULL,                 -- 'papeleria' | 'kits' | 'agent' | …
  enabled boolean NOT NULL DEFAULT true,
  config jsonb NOT NULL DEFAULT '{}',
  enabled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, module_id)
)

locations (                                -- D7; F5 le cuelga el stock
  id uuid PK DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'store' CHECK (kind IN ('store','warehouse')),
  is_default boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
)
-- UNIQUE (tenant_id) WHERE is_default

platform_admins (user_id uuid PK REFERENCES auth.users(id), created_at timestamptz DEFAULT now())  -- §7.3

platform_config (                          -- fila única; se elimina en la puerta §1.2
  id boolean PK DEFAULT true CHECK (id),
  single_tenant_mode boolean NOT NULL DEFAULT true,
  fallback_tenant_id uuid REFERENCES tenants(id)
)
```

**Permisos y selección.** `membership_permissions(tenant_id, user_id, permission)` tiene PK en las tres columnas y FK a la membresía. Solo el dueño autorizado concede o revoca permisos en su negocio. `session_tenants(session_id PK, user_id, tenant_id)` referencia la membresía. Para elegir negocio el servidor usa el usuario y el identificador de sesión verificados. La consulta inicial enumera solo las membresías de esa persona, aun si todavía no hay negocio seleccionado. Activar RLS y restringir permisos desde la migración que crea estas tablas, antes de exponerlas en la API. El hook recibe lectura explícita de las filas necesarias. Solo el backend verifica y guarda la selección o modifica concesiones.

**Funciones de lectura.** Usar `STABLE` donde corresponda y `search_path` fijo. Conceder ejecución según la función. El hook se reserva a `supabase_auth_admin`. Revocar permisos implícitos de `PUBLIC`.

| Función | Hace |
|---|---|
| `current_tenant()` | `coalesce(nullif(current_setting('app.tenant_id', true),'')::uuid, nullif(auth.jwt()->>'tenant_id','')::uuid)`. **Estricta, sin respaldo: es la que usa RLS** |
| `current_app_user()` | `coalesce(nullif(current_setting('app.user_id', true),'')::uuid, auth.uid())` |
| `has_tenant_role(roles text[])` | Comprobar membresía y negocio activos y el rol permitido. Por PostgREST, exigir que el claim coincida con la selección vigente de ese usuario y sesión. Encapsular la consulta en una función de solo lectura sin recursión de políticas. |
| `can_access_tenant()` | Comprueba membresía y negocio activos para el usuario de la transacción. Por PostgREST contrasta también sesión y selección vigente. Encapsular la lectura de las tablas de identidad para evitar recursión. Las tareas internas autorizadas usan su propio ámbito de ejecución. |
| `tenant_for_insert()` | `coalesce(current_tenant(), <fallback_tenant_id si single_tenant_mode>)`. Si sigue en NULL lanza error. **Solo para DEFAULT de columnas** |
| `user_role()` | Preparar la función por negocio con otro nombre en T2. Conservar la firma pública y sustituir su implementación en la ventana, al activar el contexto nuevo. |
| `is_owner()` | Conservar la versión actual durante T2/T3. En la ventana pasa a consultar la membresía activa del negocio. |
| `custom_access_token_hook(event jsonb)` | Leer la selección del usuario y `session_id` emitidos por Auth. Con selección válida emitir negocio y rol. Sin selección, emitir identidad para cuenta y selector. El backend selecciona automáticamente si hay una sola membresía activa, guarda la fila y renueva el token antes de abrir el POS. Con varias, espera la elección del usuario. |

**Datos:**
1. Insertar el negocio #1 (papelería, `business_type='papeleria'`).
2. Crear su `tenant_settings` con los valores por defecto.
3. Activar los módulos `papeleria`, `kits` y `agent`.
4. Crear la ubicación «Tienda» (`is_default`).
5. Crear `platform_config` (`single_tenant_mode=true`, `fallback_tenant_id` = negocio #1).
6. Crear `memberships` desde `profiles`: `role` = `profiles.role`, `is_default=true`.
7. Dar de alta únicamente los UUID de operadores de plataforma designados explícitamente. Verificar que un dueño ordinario solo administra su tienda.

**Supabase Auth:**
- Local: habilitar `[auth.hook.custom_access_token]` en `supabase/config.toml`.
- Producción: el hook se activa desde el panel **en la ventana** (F2-T6), no antes.

**Terminado:** `pnpm db:reset` aplica todo. Las funciones devuelven el negocio #1 para un JWT con claim. El sistema sigue funcionando igual porque nada usa todavía estas tablas.

**Implementación (2026-12-02).**
- Migración `20261202120952_platform_tenancy` (rollback en `supabase/rollbacks/`): las nueve tablas, las funciones y los datos del negocio #1 (id de D47, módulos `papeleria`, `kits` y `agent`, ubicación «Tienda», respaldo de negocio único y una membresía por perfil). `platform_admins` queda vacía.
- **Simplificaciones respecto al plan:**
  - `memberships` sin `is_default` ni `invited_by`: la selección es de la sesión y las invitaciones pasaron a §1.2.
  - `platform_config` solo guarda `fallback_tenant_id`; sin él (NULL) no hay respaldo.
  - `session_tenants.session_id` es FK a `auth.sessions` con `ON DELETE CASCADE`: la selección desaparece con la sesión.
  - Sin fila de selección, la persona con **una** membresía activa queda seleccionada en ella (`session_tenant()`), sin escribir fila ni renovar el token. Solo con varias hace falta elegir.
  - Un único `tenant_role()` resuelve el rol vigente por los dos caminos. `can_access_tenant()` y `has_tenant_role()` se apoyan en él. Por PostgREST, el claim debe coincidir con la selección vigente de la sesión, así que un token anterior, una membresía suspendida o un negocio suspendido pierden el acceso en la consulta siguiente.
- Las funciones que leen membresías son `SECURITY DEFINER` con `search_path` vacío, para que las políticas no entren en recursión. Se revoca `EXECUTE` a `PUBLIC`, `anon` y a los demás roles, y se concede solo lo que usan RLS y el DEFAULT. El hook es exclusivo de `supabase_auth_admin`.
- RLS: lectura de negocios propios, membresías propias o del negocio para su dueño, concesiones, ajustes, módulos y ubicaciones del negocio actual. Por la API solo se escribe la selección de la propia sesión y solo hacia una membresía activa. `platform_admins` y `platform_config` no son accesibles.
- `user_role()` e `is_owner()` no cambian todavía: pasan a las membresías en F2-T3, junto con el servidor.
- Local: hook activado en `supabase/config.toml`. El seed crea las membresías de sus tres usuarios.
- `scripts/db-schema-finish.sh` también apunta las FK a `auth.sessions` (drizzle-kit no emite el esquema `auth`).
- Pruebas: `tests/integration/tenancy.test.ts` (7): selección automática con una membresía, espera y selección por sesión con dos, token anterior, selección ajena o sin membresía, suspensión, camino `set_config`, respaldo de `tenant_for_insert()` y tablas de plataforma cerradas. Un inicio de sesión real con `dueno@seed.test` y `cajero@seed.test` trae `tenant_id` y `tenant_role` en el token.

---

### F2-T3 · Código de aplicación compatible (aditivo)

- **Objetivo:** que el servidor ya entienda negocios antes de la ventana.
- **Archivos:**
  - `server/utils/auth.ts` (o su sucesor de F1 en `layers/core/server/shared/infrastructure/auth`);
  - el guard de F1;
  - `server/modules/admin/infra/supabaseAdminRepository.ts`;
  - `server/modules/agent/infra/supabaseSellerAuth.ts` (solo verificar).
- **Pasos:**
  1. Antes de la ventana conservar el modo de negocio único y la lectura del rol del perfil. Al entrar en mantenimiento reconciliar los cambios de altas y roles ocurridos desde T2.
  2. Preparar el modo por membresías de D64. Identidad sin membresía → 403 al operar; una membresía → selección automática; varias → elegir por terminal. Al cambiar, persistir la selección, renovar y verificar el JWT antes de habilitar escrituras. Rechazar operaciones de un carrito o token de otro contexto.
  3. En el modo nuevo, cargar rol y concesiones vigentes; pasar el mismo negocio a PostgREST y Drizzle. Renovar una vez los tokens anteriores al despliegue. Una selección pendiente se dirige al selector.
  4. Exponer en Nitro la consulta de membresías propias y el cambio de negocio. Ambos requieren identidad verificada y deben funcionar antes de seleccionar negocio. En el cambio, verificar pertenencia y estado en el servidor. Devolver el contexto renovado al frontend.
  5. Administrar usuarios desde las membresías del negocio. La invitación vincula una cuenta existente o crea una pendiente de aceptación. Un reintento tras un fallo parcial completa la misma invitación. Los enlaces de invitación y recuperación vuelven por un callback permitido y se canjean en el servidor. Probar enlaces usados o vencidos, renovación que falla después de guardar la selección y suspensión con sesiones abiertas. Al reintentar el cambio emitir el contexto vigente.
- **Terminado:** ensayar en staging el periodo con el hook apagado y el modo por membresías activo después de la ventana. El dueño conserva su acceso en ambos estados.
- **Implementación (2026-12-02).** Sin modo de negocio único en la aplicación (sección 3): el servidor usa siempre las membresías.
  - Migración `20261202121939_membership_roles`: `user_role()` devuelve `tenant_role()`, así que `is_owner()` y las RPC que ya la llaman quedan por negocio sin tocarlas. `session_context()` devuelve en una sola llamada el negocio seleccionado, el rol vigente, las concesiones (D57) y los negocios de la persona.
  - Servidor: `getSessionContext` (una lectura por petición) reemplaza la lectura del rol; `getUserRole` responde 403 `tenant_required` si falta elegir negocio. El guard fija `tenantId` desde ese contexto y deja pasar sin negocio solo `/api/auth/me` y `/api/auth/tenant`. `defineApiHandler` toma de ahí el negocio y las concesiones. `DEFAULT_TENANT_ID` ya no se usa en la petición.
  - `POST /api/auth/tenant` guarda la selección de la sesión por PostgREST (la política exige membresía activa), renueva el token y devuelve el contexto nuevo. `/api/auth/me` añade `tenants` y devuelve `tenantId` y `role` nulos mientras no haya selección.
  - El inicio de sesión rechaza (403 y revocación) a quien no tiene ninguna membresía activa. Con varias entra al selector.
  - Usuarios (`/users`): listar, crear y cambiar rol trabajan sobre las membresías del negocio actual; el perfil solo guarda el nombre.
  - Frontend: estado `select` en el store y en el middleware global, página `/seleccionar-negocio` y «Cambiar negocio» en el menú de cuenta cuando hay más de un negocio. Al cambiar se recarga la aplicación para no arrastrar carritos ni pantallas del negocio anterior.
  - El fixture E2E crea las membresías de sus usuarios.
  - `supabaseSellerAuth.ts` (agente): sin cambios. Los vendedores con una sola membresía reciben el negocio en el token automáticamente.
  - Pendiente para T4: probar el selector de extremo a extremo con dos negocios del seed.
- **Implementación del paso 5: invitaciones y recuperación (2026-12-02).**
  - Alta en `/users`: si el correo ya tiene cuenta (de otro negocio, o un reintento tras un fallo a medias) solo se crea o actualiza la membresía. Si no, se crea con la contraseña indicada o, sin contraseña, se envía una invitación por correo. La membresía es un upsert, así que repetir el alta completa la misma. `user_id_by_email()` (SECURITY DEFINER, solo service_role) busca la cuenta, porque la API de administración de Auth no busca por correo.
  - Recuperación: «¿Olvidaste tu contraseña?» en `/login` llama a `POST /api/auth/recover`, que responde igual exista o no la cuenta.
  - Los dos correos enlazan a `GET /api/auth/confirm?token_hash=…&type=…`: el servidor canjea el token (un solo uso, vence en una hora), deja la sesión en las cookies y lleva a `/cuenta/clave`, donde se crea la contraseña (`POST /api/auth/password`, ruta de cuenta). Un enlace usado, vencido o falso vuelve a `/login` con un aviso. `/cuenta/clave` funciona antes de elegir negocio.
  - Plantillas en `supabase/templates/` y URL de la app en la lista de redirecciones de `config.toml`. **En producción** hay que configurar las mismas plantillas y la URL en el panel de Supabase, y el SMTP (D27) para que los correos salgan.
  - E2E `account.spec.ts`: invitación leída del correo (Mailpit), contraseña creada, enlace reutilizado rechazado, recuperación e ingreso con la contraseña nueva. CI levanta Mailpit en el job E2E.
  - Sin probar todavía: renovación que falla después de guardar la selección y suspensión con sesiones abiertas desde la interfaz (la base lo cubre en el test de aislamiento). Quedan en la puerta §1.2, con dos negocios.

- **Alta mediante enlace de un solo uso (2026-12-17).** El dueño abre **Gestión → Usuarios**, completa un correo válido, elige el rol y selecciona **Enviar invitación**. La invitación de una cuenta nueva se envía sin contraseña. La persona verifica que tiene acceso al correo al aceptar el enlace y guarda su contraseña antes de usar el dashboard. La membresía queda inactiva hasta ese momento, de modo que también se bloquean las operaciones del negocio en el servidor.
  - Mientras el estado sea **Pendiente de activar**, el dueño puede reenviar el enlace desde la misma pantalla. Si la persona ya aceptó la invitación y le falta crear su contraseña, recibe un enlace para completar ese paso. Si la persona ya tiene una cuenta activa, se agrega al negocio con el rol elegido y conserva su contraseña. Repetir el alta de un miembro no cambia su rol.
  - La plantilla de invitación abre `/cuenta/invitacion`. El enlace se canjea después de pulsar **Aceptar invitación**. En producción, configura el correo transaccional de D27, publica las plantillas del repositorio y añade las URL de `/cuenta/invitacion` y `/api/auth/confirm` a las redirecciones permitidas de Supabase.

---

### F2-T4 · Migración B: `tenant_id` en todas las tablas (ventana)

- **Archivos:** `supabase/migrations/<ts>_tenant_columns.sql` + su archivo en `rollbacks/`.
- **Patrón por tabla:**

```sql
ALTER TABLE x ADD COLUMN tenant_id uuid;
UPDATE x SET tenant_id = '<negocio #1>';
ALTER TABLE x ALTER COLUMN tenant_id SET NOT NULL,
              ALTER COLUMN tenant_id SET DEFAULT public.tenant_for_insert(),
              ADD CONSTRAINT x_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
CREATE INDEX x_tenant_idx ON x (tenant_id);
```

  El `DEFAULT tenant_for_insert()` permite que **las funciones PL/pgSQL y las rutas service-role actuales sigan insertando sin cambios**: con JWT toman el claim; sin JWT, el respaldo de negocio único.

#### Clasificación de las tablas existentes

| Tabla | Acción | Notas |
|---|---|---|
| `products`, `product_categories`, `product_unit_conversions`, `product_prices`, `product_presentation_prices`, `product_wholesale_tiers`, `product_promotions`, `product_customer_group_prices`, `product_search_index`, `product_search_synonyms` | `tenant_id` | — |
| `inventory_balances`, `stock_movements`, `stock_cost_layers`, `inventory_count_sessions`, `inventory_count_items` | `tenant_id` | `location_id` en F5 |
| `purchases`, `purchase_items`, `suppliers`, `supplier_quotes`, `supplier_quote_items` | `tenant_id` | — |
| `sales`, `sale_items`, `sale_cost_allocations`, `sales_orders`, `sales_order_items`, `customers` | `tenant_id` | — |
| `uom_catalog`, `payment_method_catalog`, `customer_groups` | `tenant_id` + **PK `(tenant_id, code)`** | **Decisión:** por negocio, no globales. Cada giro usa unidades (m, kg, gal…), medios de pago (Yape, Plin…) y grupos propios. Se copian al negocio #1. Las plantillas de giro (§8.5) siembran las de los negocios nuevos |
| `combo_workspaces` | `tenant_id` + **PK `(tenant_id, user_id)`** | — |
| `institutions`, `school_grades`, `school_sections`, `school_lists`, `school_list_items`, `school_list_item_brands` | `tenant_id` | Vertical papelería; el prefijo `pap_` va en F8 |
| `outbox_events` (creada en F1) | `tenant_id` | — |
| `profiles` | **Global** | Datos de la persona. Se borra `role` en F2-T10 |
| `stg_productos_import`, `stg_compras_ayrampo_import`, `stg_compras_tania_import`, `import_batches` | **DROP** | Restos de importación, sin RLS (auditoría S6) |
| `whatsapp_sessions` (+ `update_whatsapp_last_interaction`) | **DROP** | D17 |
| `image_cache`, `match_cache` (+ `match_products`, `products.embedding` e índice `products_embedding_idx`) | **DROP si F0/F1 ya retiraron `aiLogic`; si no, `tenant_id` y PK `(tenant_id, hash)`** | `match_cache` guarda IDs de producto: compartido entre negocios filtraría el catálogo de otro. **Ver informe** |

#### Restricciones únicas que pasan a incluir `tenant_id` (baseline)

| Antes | Después |
|---|---|
| `products_sku_key (sku)` | `UNIQUE (tenant_id, sku)` |
| `product_categories_code_key (code)` | `UNIQUE (tenant_id, code)` |
| `sales_orders_order_code_key (order_code)` + `idx_sales_orders_order_code` | `UNIQUE (tenant_id, order_code)`; borrar el índice redundante |
| `inventory_count_sessions_code_key (code)` | `UNIQUE (tenant_id, code)` |
| `school_lists_…_year_key (institution_id, grade_id, section_id, year)` | Se mantiene: los padres ya son de un único negocio |
| `product_search_synonyms (product_id, phrase_norm)`, `uq_product_unit_conversions_product_unit`, `inventory_count_items (session_id, product_id)`, `stock_cost_layers_purchase_item_id_key` | Se mantienen: la clave ya está dentro de un negocio |

Adaptar en la misma publicación `ensure_product_category` y su `ON CONFLICT (code)`, y el `onConflict: 'user_id'` de `server/api/combos/plans.put.ts`, a las nuevas claves. Probar la misma categoría y el mismo usuario guardando combos en A y B.

#### FK compuestas (defensa contra referencias cruzadas)

**Decisión:** toda FK entre tablas de negocio pasa a ser **compuesta `(tenant_id, x)`**. Así la BD rechaza, por ejemplo, una venta del negocio A con un producto del negocio B, aunque una función `SECURITY DEFINER` o un bug lo intente.

Cada tabla padre recibe `UNIQUE (tenant_id, id)`, o usa su nueva PK compuesta en los catálogos por código. Se reemplazan las 48 FK internas del baseline, entre ellas:
- `sales(customer_id)`, `sale_items(sale_id | product_id)`;
- `products(category_id)`;
- `customers(customer_group)` → `customer_groups (tenant_id, code)`;
- `product_presentation_prices(unit_name)` y `product_promotions(unit_name)` → `uom_catalog (tenant_id, code)`;
- `stock_cost_layers(purchase_id | purchase_item_id | product_id)`;
- `sale_cost_allocations(*)`, `sales_orders(paid_sale_id)`;
- las cadenas de `school_*`.

**Siguen simples** las FK a `auth.users` (`created_by`, `sold_by`, `approved_by`, `applied_by`, `closed_by`, `combo_workspaces.user_id`) y `supplier_quotes.created_by → profiles`: los usuarios son globales.

#### Funciones de búsqueda (se quedan en SQL a largo plazo)

- La búsqueda limita los resultados al negocio autorizado. Los trabajos de indexación reciben un contexto de negocio validado en el backend; un parámetro de usuario no puede ampliar ese ámbito.
- `refresh_product_search_index` y los triggers `trg_*_search_index` propagan `tenant_id` de la fila origen.
- El agente (service-role) pasa `p_tenant_id` explícito en `supabaseAgentCatalog.ts`.

**Terminado:**
- `SELECT table_name FROM information_schema.tables t WHERE table_schema='public' AND table_type='BASE TABLE' AND NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_name=t.table_name AND c.column_name='tenant_id')` devuelve solo las tablas de plataforma y `profiles`.
- `count(*) WHERE tenant_id IS NULL` = 0 en todas las tablas.
- El seed de F2-T1 (SKU y códigos repetidos entre A y B) carga sin conflictos.

**Implementación (2026-12-02), incluye F2-T1.**
- Migración `20261202122721_tenant_columns`. Un solo bloque recorre el catálogo en lugar de repetir SQL por tabla:
  1. `tenant_id` en toda tabla de `public` salvo plataforma, `profiles`, `outbox_deliveries` (hereda el negocio de su evento) e `image_cache` (respuestas de IA sobre una imagen, sin IDs del catálogo). Los datos actuales pasan al negocio #1, con `DEFAULT tenant_for_insert()`, FK a `tenants` e índice.
  2. Las FK entre tablas de negocio se guardan, se borran y se recrean compuestas `(tenant_id, x)` con las mismas acciones. `SET NULL` anula solo la columna propia (`SET NULL (x)`, PG 15+). Cada tabla referida recibe `UNIQUE (tenant_id, …)` si no la tenía. Quedan 50 FK compuestas (48 convertidas y 2 de plataforma). `supplier_quotes.created_by → profiles` sigue simple.
  3. Claves por negocio: PK `(tenant_id, code)` en unidades, medios de pago y grupos de cliente; `(tenant_id, user_id)` en combos; `(tenant_id, hash)` en `match_cache`; `UNIQUE (tenant_id, …)` para `sku`, códigos de categoría, pedido y conteo. Se borra `idx_sales_orders_order_code`.
- Funciones `SECURITY DEFINER` que buscaban por SKU o código en todos los negocios ahora filtran por `tenant_for_insert()`: `upsert_product_catalog`, `ensure_product_category`, `customer_group_for_sale`, `resolve_payment_method_code` y `resolve_uom_code`. La FK compuesta lo detectó: el seed de B intentó actualizar el producto de A con el mismo SKU.
- Búsqueda: `refresh_product_search_index` toma el negocio del producto; `search_products_hybrid` filtra por `definer_tenant()` (el negocio válido de la sesión o, para service-role, el de respaldo). El agente no cambia de código.
- Combos: el upsert usa `(tenant_id, user_id)` y la lectura filtra por negocio.
- Rollback sin sentencias: con datos de dos negocios las claves globales ya no son posibles. En la ventana se vuelve atrás restaurando el respaldo (§6).
- Seed (F2-T1): negocio B «Ferretería Seed» con dueño, cajera y un usuario con membresía en A (encargado) y B (cajero); los mismos SKU (`SEED-001…003`) y códigos de catálogo que A; una compra, una venta, un pedido y un conteo. Las RPC se llaman con `pg_temp.act_as(usuario, negocio)`, que fija los claims con `tenant_id` y una sesión de Auth del seed.
- Verificado: solo plataforma, `profiles`, `outbox_deliveries` e `image_cache` quedan sin `tenant_id`; A tiene 30 productos y 10 ventas, B 3 y 1; el mismo SKU tiene stock distinto en cada negocio; una venta de A con un producto de B falla por FK incluso como `postgres`; la búsqueda como B solo devuelve productos de B.

---

### F2-T5 · Migración C: RLS por negocio (ventana)

- **Archivos:** `supabase/migrations/<ts>_tenant_rls.sql` + su archivo en `rollbacks/`.

**Patrón.** Una política **RESTRICTIVE** por tabla, que se combina con AND con cualquier otra política:

```sql
CREATE POLICY tenant_guard ON x AS RESTRICTIVE FOR ALL TO authenticated, app_backend
  USING (tenant_id = public.current_tenant() AND public.can_access_tenant())
  WITH CHECK (tenant_id = public.current_tenant() AND public.can_access_tenant());
```

Aplicar este patrón a los datos comerciales. Las tablas de identidad tienen políticas específicas para resolver la cuenta y el selector antes de elegir un negocio. Reemplazar `app_backend_all` de F1 y definir la política permisiva que habilita cada operación legítima del backend.

**Políticas permisivas existentes.** Se conservan, pero «autenticado» pasa a significar «miembro del negocio»:
- `*_all_auth` (`auth.uid() IS NOT NULL`) → `has_tenant_role('{owner,manager,cashier}')`.
- `*_owner` / `*_insert_owner` / `*_update_owner` / `*_delete_owner` siguen con `is_owner()`, ya reescrita por negocio.
- `combo_workspaces_*_own` conservan `auth.uid() = user_id`.
- El endurecimiento a «escritura solo por casos de uso» (auditoría S5) no es de esta fase: llega cuando cada tabla deja de escribirse por PostgREST (F3–F6).

**Tablas de plataforma:**

| Tabla | Lectura | Escritura |
|---|---|---|
| `tenants` | Si existe una membresía del usuario | Solo backend / `platform_admins` |
| `memberships` | Las del negocio actual (`is_owner()`) o las propias | Solo backend con `users.manage` |
| `tenant_settings`, `tenant_modules`, `locations` | Miembros del negocio | `is_owner()` |
| `session_tenants`, `membership_permissions` | Contexto y concesiones autorizados | Selección propia o gestión del dueño, respectivamente |
| `platform_admins`, `platform_config` | Sin acceso para `authenticated` | Sin acceso para `authenticated` |

**`profiles` (global).**
- SELECT: el propio perfil, o los de usuarios con membresía en el negocio actual. Hoy cualquier autenticado ve **todos** los perfiles (`baseline.sql:4011`), y entre negocios eso sería una fuga.
- UPDATE: el propio, solo `full_name`.

**Vistas.** `product_catalog` ya es `security_invoker` (`baseline.sql:2326`), así que hereda RLS. Toda vista nueva debe serlo.

**Permisos:**
- Revocar a `anon` los privilegios sobre tablas, secuencias y funciones de `public` con sentencias separadas. Verificar privilegios efectivos, incluidos los de `PUBLIC`.
- `ALTER DEFAULT PRIVILEGES … REVOKE … FROM anon`.
- `authenticated` **conserva** sus permisos hasta el cierre de F7 (§1.1).

**Terminado:**
- `pg_policies` muestra `tenant_guard` en todas las tablas con `tenant_id`.
- Ninguna política usa `auth.uid() IS NOT NULL` como única condición.
- El test de aislamiento (F2-T8) pasa.

**Implementación (2026-12-02).**
- Migración `20261202124218_tenant_rls`, con un bucle sobre el catálogo como en T4:
  - `tenant_guard` RESTRICTIVE para `authenticated` y `app_backend` en cada tabla con `tenant_id`. `app_backend_all` (F1-T14) sigue siendo la permisiva del backend: combinada con el guard, solo ve el negocio fijado.
  - Excepción: `outbox_events`, interna y sin acceso por la API; el despachador la recorre para todos los negocios.
  - Las permisivas `auth.uid() IS NOT NULL` pasan a `can_access_tenant()`. Las de dueño siguen con `is_owner()`, ya por negocio (T3). Las de combos conservan `auth.uid() = user_id`.
  - `profiles`: lectura del propio perfil y de los miembros del negocio actual; se borra `profiles_update_owner`, sin efecto desde F0.
  - `anon`: sin privilegios en tablas ni secuencias de `public`, y sin `EXECUTE` en sus funciones, tampoco el heredado de `PUBLIC`. Las funciones que lo heredaban se conceden explícitamente a `authenticated`, `service_role` y `app_backend`, salvo las de extensiones. Los privilegios por defecto hacen lo mismo con los objetos futuros.
- `current_tenant()` y `current_app_user()` pasan a `SECURITY DEFINER`: leen `auth.jwt()` y `auth.uid()`, y `app_backend` no tiene `USAGE` sobre el esquema `auth` (`postgres` no puede concederlo). Lo detectó el test de aislamiento (T8) por el camino `set_config`.
- Verificado: solo las tablas de plataforma y `outbox_events` quedan sin `tenant_guard`; ninguna política usa `auth.uid() IS NOT NULL`; `anon` no tiene privilegios en tablas ni funciones propias.

---

### F2-T6 · Activar el hook de token en producción (ventana)

- **Pasos:**
  1. Activar el *Custom Access Token Hook* en el panel de Supabase, con la función `public.custom_access_token_hook`.
  2. Bajo mantenimiento, sincronizar las últimas membresías, activar las funciones y el modo T3 y renovar las sesiones anteriores antes de reabrir.
  3. El agente: las sesiones de vendedor (`supabaseSellerAuth`) obtienen el claim en su próximo refresh. Hay que verificar con una vinculación nueva por `/vincular`.
- **Terminado:** el token renovado tras la selección trae `tenant_id` y `tenant_role`. La sesión pendiente llega al selector. El POS vende y el agente registra en dry-run.

---

### F2-T7 · Esquema de Drizzle (ventana o inmediatamente después)

- **Archivos:** el esquema de Drizzle de F1 (`layers/core/server/shared/infrastructure/db/schema.ts`).
- **Pasos:** `drizzle-kit pull` contra local con las migraciones de F2 aplicadas (D37). Revisar el diff y no editarlo a mano.
- **Terminado:** typecheck en verde; `UnitOfWork` hace una lectura con `set_config` y solo ve el negocio fijado.

---

### F2-T8 · Test de aislamiento en CI

- **Archivos:** `tests/isolation/*.test.ts` (Vitest) y `.github/workflows/ci.yml`.
- **Diseño:** sobre el seed de dos negocios, por cada tabla con `tenant_id`, por los dos caminos (JWT por PostgREST y `app_backend` con `set_config`), comprobar:
  1. Un usuario de A no **lee** filas de B (SELECT → 0 filas).
  2. Un usuario de A no **inserta** con `tenant_id` de B (error RLS) ni **actualiza o borra** filas de B (0 filas afectadas).
  3. Una FK cruzada (`sale_items` de A con un `product_id` de B) falla por la FK compuesta, **incluso ejecutada como `postgres`**.
  4. Con dos terminales y dos membresías, cambiar de A a B en uno y comprobar que el otro sigue en A. Probar ambos caminos con token anterior, membresía suspendida y negocio suspendido. Solo el flujo de cuenta y selector acepta una selección pendiente.
  5. Sin negocio (`app_backend` sin `set_config`, JWT sin claim) se ven **0 filas**.
  6. `anon` no lee ninguna tabla de `public`.
  7. Toda tabla nueva sin `tenant_guard` hace fallar el test. Se detecta consultando el catálogo, así cubre las tablas futuras.
- **Terminado:** el job corre en CI y es requisito del merge.
- **Implementación (2026-12-02).**
  - `tests/isolation/tenantIsolation.test.ts` (16 casos) sobre el seed de dos negocios, por los dos caminos: `authenticated` con claims y `app_backend` con `set_config`. Cada caso corre en una transacción que se revierte.
  - Las tablas salen del catálogo (toda tabla con `tenant_id`), así que una tabla nueva queda cubierta sin tocar el test. Excepciones explícitas: las de plataforma y `outbox_events`.
  - Cubre los puntos 1 a 7: sin lectura, actualización ni borrado de B desde A en cada tabla; inserción en B rechazada por RLS; FK cruzada rechazada como `postgres`; dos terminales de la misma persona con negocios distintos, token anterior, selección pendiente y suspensión de membresía o negocio; sin negocio, 0 filas; `anon` sin lectura; y `tenant_guard` RESTRICTIVE obligatoria.
  - Para el camino backend, la transacción concede `app_backend` a `postgres` (se revierte con ella). `GRANT … TO current_user` provoca un fallo de segmentación en Postgres 17.6 local; se usa el nombre explícito.
  - CI: el job «Migraciones aplican limpio» instala dependencias, fija una clave aleatoria a `app_backend` y ejecuta `pnpm test:integration` (integración y aislamiento) sobre la base sembrada. Hasta ahora esas pruebas se omitían en CI por falta de `DATABASE_URL`. Script nuevo: `pnpm test:isolation`.
  - El test encontró un fallo real de T5: `app_backend` no podía evaluar `tenant_guard`.

---

### F2-T9 · Registro de la puerta del segundo negocio

- **Pasos:** dejar en «Registro de cambios» la lista exacta de rutas service-role y funciones `SECURITY DEFINER` pendientes (§1.1), con el archivo y la fase que las elimina. Cada fase posterior las tacha.
- **Terminado:** la lista existe y coincide con `grep getSupabaseAdminClient` y `pg_proc.prosecdef`.

---

### F2-T10 · Limpieza

- **Pasos:**
  - `ALTER TABLE profiles DROP COLUMN role` (verificar antes que `grep -rn "role" … profiles` no encuentre lecturas).
  - `handle_new_user` pasa a crear solo el perfil (sin rol). En un sistema con registro cerrado, la membresía la crea quien invita.
  - Borrar `idx_sales_orders_order_code`.
  - Borrar tablas y funciones marcadas DROP que hayan quedado vivas para el rollback de la ventana.
- **Terminado:** la migración aplica limpio en CI y staging; la app funciona igual.
- **Implementación (2026-12-02).**
  - Migración `drop_profiles_role`: borra `profiles.role` (con su CHECK) y `handle_new_user` crea solo el perfil. Antes se verificó que nada la leyera: `user_role()` usa la membresía desde T3 y la fixture E2E ya no escribe el rol. `tests/sql/stub-schema.sql` (suite heredada) tiene su propio esquema y no depende de la migración.
  - `idx_sales_orders_order_code` ya se borró en T4, y F1-T18 eliminó las tablas marcadas DROP: no queda nada más que limpiar.
  - Se regenera `schema.ts`, que además recoge las `tenant_guard` de T5.
  - Rollback en `supabase/rollbacks/`: recupera el rol desde la membresía del negocio #1.

## 9. Cierre de la fase (2026-12-02)

**Hecho en desarrollo (un PR por tarea):** T2, T3 (con invitaciones y recuperación), T4 (con T1), T5, T7, T8, T9 y T10, más `create_sale` validando al vendedor por membresía. Lo que hizo cada tarea está en su bloque «Implementación».

**Estado verificado (CI de `main` y local):**
- **Calidad:** lint, typecheck, dependency-cruiser y build en verde.
- **Base de datos:** las migraciones aplican limpio. Integración y aislamiento (17 casos, los dos caminos) corren en CI contra la base sembrada con dos negocios; `UnitOfWork` solo ve el negocio que recibe (T7).
- **Token:** uno emitido por Auth local trae `tenant_id`, `tenant_role` y `session_id`.
- **E2E:** 12/12, incluidas invitación y recuperación.
- **CI obligatorio (T8):** `main` está protegida desde el 2026-12-02. No admite pushes directos ni `--force`, también para administradores, y solo acepta commits con los tres jobs en verde («Build y tests», «Migraciones aplican limpio» y «Recorridos E2E»). `pnpm db:release` sigue funcionando: ya exigía el CI en verde del commit que publica.

**Criterios de «Terminado» que no se cumplen:**
- **T3 y T10:** piden ensayo en staging, que no existe mientras se trabaje solo en desarrollo.
- **T6:** activar el hook en producción, con la ventana de mantenimiento (D21) y respaldo previo (D44). Requiere permiso del dueño.

**Correcciones al plan descubiertas al ejecutar:**
- `current_tenant()` y `current_app_user()` deben ser SECURITY DEFINER: `app_backend` no tiene USAGE en `auth` (T5, lo detectó T8).
- Las funciones que buscan por código o SKU (`upsert_product_catalog`, `resolve_*`, `customer_group_for_sale`) deben filtrar por negocio, o las FK compuestas rechazan la fila (T4).
- `supabase migration new` espera el contenido por stdin: en scripts, `< /dev/null`.

**Al publicar en producción:** T6 y la ventana; plantillas de correo, URL de redirección y SMTP (D27) en el panel de Supabase.

**Siguiente:** Fase 3.

## 5. Cómo verificar

| Qué | Cómo |
|---|---|
| Migraciones desde cero + lint SQL | `pnpm db:reset`; `supabase db lint --local --level error` (ya en CI) |
| Aislamiento | `pnpm test:isolation` (F2-T8) y CI |
| Columnas | Consulta de F2-T4 (solo plataforma y `profiles` sin `tenant_id`); `tenant_id IS NULL` = 0 |
| Políticas | `SELECT tablename, policyname, permissive FROM pg_policies WHERE schemaname='public' ORDER BY 1` |
| Claim | Decodificar un access token nuevo: trae `tenant_id` |
| Regresión funcional | Playwright: login, venta, compra, conteo y cierre (F1), en staging y después en producción |
| Conteo de datos | Antes y después de la ventana, `count(*)` por tabla. Deben coincidir (salvo las tablas borradas) |

## 6. Cómo volver atrás

- **F2-T1 a F2-T3 (aditivas):** se revierten con su archivo de `supabase/rollbacks/`, o simplemente no se continúa. El hook no está activo en producción.
- **Dentro de la ventana:** no hay escrituras de usuarios (POS cerrado). Si algo falla:
  1. desactivar el hook en el panel;
  2. restaurar el respaldo tomado al inicio de la ventana (`pnpm db:backup` / `db:release` paso 4; `schema.sql` + `data.sql` + `roles.sql` en `$PAPELERIA_BACKUP_DIR/prod-<fecha>`);
  3. volver a desplegar en Vercel el commit anterior.

  El procedimiento de restauración **se ensaya en staging** antes de la ventana.
- **Después de la ventana:** errores puntuales se corrigen hacia adelante con una migración nueva. La restauración completa ya implicaría perder ventas, así que solo se usa como último recurso.

### Guion de la ventana de mantenimiento (D21)

1. **T-7 días.** Ensayo completo en staging: migraciones B y C, hook, Playwright, restauración del respaldo. Anotar la duración real.
2. **T-1 día.** Avisar a la papelería. Verificar que F2-T2 y F2-T3 están en producción y estables.
3. **T0.** Cerrar el POS (cajas cerradas, sin pedidos en curso). Poner la app en modo mantenimiento: página estática o variable que el guard respeta.
4. `pnpm db:backup`. Guardar la ruta del respaldo y los conteos por tabla.
5. Aplicar B y C con `pnpm db:release`. Publicar el commit compatible con `pnpm dlx vercel --prod` y verificar la versión antes de reabrir.
6. Activar el hook (F2-T6).
7. Verificaciones de §5 en producción: conteos, columnas, políticas y claim.
8. Verificar en producción login, negocio, permisos, catálogo y reportes. Las operaciones de venta, compra y reversión se ensayan en staging con datos sintéticos.
9. Quitar el modo mantenimiento.
10. **Criterio de abortar:** si cualquier paso del 5 al 8 falla y no se resuelve en 30 minutos, se aplica §6.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Fuga entre negocios por rutas service-role o funciones `SECURITY DEFINER` | Solo un negocio hasta la puerta §1.2; FK compuestas; lista F2-T9 |
| Sesión anterior a la ventana | Renovar una vez y distinguir selección pendiente de credencial inválida (D64). |
| Una función PL/pgSQL inserta sin negocio | `DEFAULT tenant_for_insert()` con respaldo de negocio único; test de inserción de cada RPC en staging |
| Migración B lenta (backfill + FK compuestas sobre tablas grandes) | Medir en el ensayo; crear las FK con `NOT VALID` + `VALIDATE CONSTRAINT` |
| La búsqueda vectorial (HNSW) con filtro por negocio devuelve menos resultados | Medir en el ensayo; subir `hnsw.ef_search` o activar el escaneo iterativo de pgvector si hace falta |
| La política `tenant_guard` olvidada en una tabla futura | Test F2-T8.7 sobre el catálogo |
| Restaurar el respaldo nunca se probó | Ensayo obligatorio en staging (paso 1 del guion) |
| El hook de Auth falla y nadie puede iniciar sesión | Probarlo en staging; desactivarlo es inmediato desde el panel |

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-02 | **F2-T8** completa: protección de `main` con los tres jobs de CI obligatorios, decidida por el dueño. |
| 2026-12-02 | **F2-T3 paso 5** implementado: alta por invitación o con contraseña, recuperación de cuenta y enlaces canjeados en el servidor. Test de `UnitOfWork` por negocio (T7), fila de T9 tachada y cierre corregido con los criterios que no se cumplen. |
| 2026-12-02 | `create_sale` valida el vendedor (`p_sold_by`) contra la membresía activa del negocio de la venta, no contra `profiles`. Caso nuevo en el test de aislamiento. El resto de la función sigue igual hasta la Fase 6. |
| 2026-12-02 | **Cierre de la fase** (sección 9): terminada en desarrollo; F2-T6 y la ventana quedan para la publicación. |
| 2026-12-02 | **F2-T10** implementada: se borra `profiles.role` y `handle_new_user` crea solo el perfil. |
| 2026-12-02 | **F2-T8** implementada: test de aislamiento por catálogo en los dos caminos y pruebas de base de datos en CI. |
| 2026-12-02 | **F2-T5** implementada: `tenant_guard` restrictiva en cada tabla de negocio, permisivas por membresía, `profiles` por negocio y `anon` sin acceso a `public`. |
| 2026-12-02 | **F2-T4** (con F2-T1) implementada: `tenant_id`, claves por negocio y FK compuestas en todas las tablas de negocio; búsquedas SECURITY DEFINER limitadas al negocio; seed de dos negocios. |
| 2026-12-02 | **F2-T3** implementada: el rol sale de la membresía (`user_role()` por negocio, `session_context()`), selector y cambio de negocio por sesión, y usuarios por membresía. |
| 2026-12-02 | **F2-T2** implementada: tablas y funciones de plataforma, hook de token y negocio #1. La selección es por sesión, con selección automática si hay una sola membresía. |
| 2026-12-02 | **F2-T9:** inventario de lo que debe desaparecer antes del segundo negocio en [§1.2](#lo-que-debe-desaparecer-f2-t9): 7 grupos de archivos service-role (incluido `supabaseSelectorCatalog.ts`, con `createClient` directo) y 23 funciones `SECURITY DEFINER` de negocio, con la fase que retira cada una. |
| 2026-12-02 | **Validación de inicio** (sección 3): sin código de transición; invitaciones y recuperación pasan a la puerta §1.2; T1 se integra en T4 y T7 en cada migración; referencias actualizadas tras F1-T18. Estado: Validada. |
| 2026-11-18 | Se define selección por terminal, transición de roles, asignación de plataforma y criterio único para el segundo negocio. |
| 2026-11-18 | Consolidación: el negocio #1 usa el id de D47 (`DEFAULT_TENANT_ID` de la Fase 1) y `fallback_tenant_id` apunta a él; la Fase 2 **reemplaza** la política temporal `app_backend_all` creada en la Fase 1; se agrega la tabla `membership_permissions(tenant_id, user_id, permission)` (D57); la transición de acceso a datos queda registrada como D46. `image_cache`/`match_cache` se conservan hasta la Fase 8 (D49): `match_cache` recibe `tenant_id` porque guarda IDs de producto. |
| 2026-11-18 | Documento inicial (antes de la validación de inicio de fase) |
