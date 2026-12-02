# Fase 0 — Seguridad urgente

> Estado: **Terminada en desarrollo** (2026-12-01) · Publicación en producción pendiente por decisión del dueño · Validada el 2026-11-23 contra `main` en `f01aadf`.

## 1. Objetivo y alcance

Cerrar las fallas críticas y altas de la auditoría (`docs/auditoria-2026-11-18.md`) que se pueden corregir **sin refactorizar**. Cada cambio es pequeño, local y reversible.

**Entra:**
- verificación de identidad de la sesión del POS (D64) y autenticación en `/api/school/*` (S1);
- eliminación del flujo de WhatsApp y del relé `send-message` (S2, S8, S9, D17);
- cierre del registro público y bloqueo del cambio de rol (S3);
- `requireOwner` en las APIs de reportes de solo-dueño (S4);
- endurecimiento de las tablas legadas y de las cachés de IA (S6, S7);
- autenticación en `products/search` (S10);
- un hallazgo nuevo (**S11**): un bypass de autenticación en `utiles/*`;
- un hallazgo nuevo (**S12**): acciones de escritura sin validación de rol (compras, productos, conteos, proveedores, precio en pedidos).

**No entra:**
- **S5 (RLS `*_all_auth`):** el backend actual escribe por PostgREST con el cliente de usuario, así que revocar ahora rompería ventas, compras e inventario. F2 introduce aislamiento por negocio; D46 conserva el acceso de `authenticated` durante la transición y lo retira al cierre de F7. **Riesgo residual:** un usuario autenticado que obtenga la anon key puede escribir directo por REST. La anon key no se envía al navegador hoy.
- Cambiar el cliente admin (service-role) de `/api/school/*` por el de usuario. Se hace al mover esas rutas al módulo `papeleria` (Fase 8).
- El guard global y `defineApiHandler`: son de la Fase 1. Aquí cada ruta se protege a mano, como hoy.

## 2. Requisitos previos

| # | Requisito | Quién |
|---|---|---|
| P1 | Verificar la rama de trabajo y contrastar rutas, consumidores y cambios locales contra `main`. Registrar la revisión al iniciar F0-T0. | Equipo |
| P2 | Revisar solapamientos solo en los archivos de la tarea. `claude/reportes-precios-escolares` contiene un reporte alternativo. | Equipo |
| P3 | Respaldar y verificar la base de producción antes de publicar una migración (D44). | Equipo |
| P4 | **Webhook de WhatsApp desactivado en Meta** (panel de la app → WhatsApp → Configuración → Webhook) antes de desplegar F0-T2 | Dueño de la cuenta de Meta |
| P5 | Supabase local funcionando (`pnpm db:start`, `pnpm db:reset`) para verificar las migraciones | Equipo |

## 4. Tareas en orden

Un PR por tarea. Empezar por F0-T0 y F0-T1a. F0-T1, F0-T3 y F0-T8 consumen el verificador de F0-T1a. P3 y P4 son condiciones de publicación de las tareas correspondientes.

### F0-T0 · Guía mínima para agentes de IA: `AGENTS.md` (Codex) y `CLAUDE.md` (Claude)

- **Objetivo:** que cualquier agente (Codex o Claude Code) que ejecute una tarea desde el primer PR tenga el contexto correcto. La guía completa, con reglas de capas, plantillas y comandos, llega en F1-T11; esta es la versión mínima.
- **Archivos (en la raíz del repositorio):**
  - `AGENTS.md`: fuente única del contenido. Codex lo lee automáticamente.
  - `CLAUDE.md`: una sola línea, `@AGENTS.md`. Claude Code importa el contenido de `AGENTS.md`, así no hay dos copias que mantener.
- **Guía preparada en la rama:** [AGENTS.md](../../AGENTS.md) y [CLAUDE.md](../../CLAUDE.md). Comprobar que las referencias siguen siendo válidas al integrar esta entrega documental.
- **Terminado cuando:**
  - los dos archivos están en `main`;
  - Codex y Claude Code, al iniciar en el repositorio, mencionan la fase en curso cuando se les pregunta qué deben leer.
- **Estado:** terminada. Los dos archivos están en `main` desde `94d47f8`.

### F0-T1a · Sesión verificada del POS (D64)

- **Archivos.** `server/utils/auth.ts`, `server/api/auth/{sign-in.post,me.get,sign-out.post}.ts`, `server/modules/auth/{app,infra}` y los middlewares de navegación.
- **Punto de partida en `main`.** `signIn.ts` devuelve `cashier` si falla la consulta de rol. `requireAccessToken` puede aceptar la cookie sin verificación y `getUserIdFromAccessToken` usa su `sub` decodificado. El adaptador de salida intenta un cierre `global` y omite los errores. Estos tres comportamientos forman parte de esta tarea.
- **Entrada y uso.** Conservar `signInWithPassword` y las cookies `HttpOnly`. Verificar la identidad en Supabase (por ejemplo con `auth.getUser(token)`) antes de usar el usuario o ejecutar efectos. Reutilizar el resultado en la misma petición, también en `/me`, `getUserRole` y `getUserIdFromAccessToken`. Mantener la firma pública de `requireAccessToken` para sus consumidores. Eliminar el `cashier` por defecto en el login. Si falla la consulta de rol, impedir la operación y distinguir indisponibilidad de ausencia de permiso.
- **Renovación y salida.** Renovar cuando corresponda, distinguir credencial inválida (401) de fallo transitorio del proveedor (503, conservar la posibilidad de reintentar). El botón Salir revoca la renovación de la sesión local y limpia las cookies. Conservar `SameSite=Lax`, `Secure` en HTTPS y protección de origen en las escrituras del navegador. Probar renovación concurrente desde dos pestañas sin borrar una sesión válida. Si vence el token de acceso durante la salida, intentar revocar la sesión correcta usando la renovación disponible. Limpiar las cookies locales también cuando el proveedor no confirme la revocación y comunicar ese resultado. [Alcances de cierre de Supabase Auth](https://supabase.com/docs/guides/auth/signout). Los middlewares redirigen al login por sesión inválida y muestran un error recuperable por indisponibilidad.
- **Aceptación local.** Probar login válido e inválido, identidad ausente o inválida, renovación válida y definitivamente rechazada, fallo temporal y cierre en un terminal mientras otro sigue operativo. Verificar que el cliente administrativo y el proveedor de IA solo reciben la llamada después de autenticar. En F0 los permisos se obtienen del perfil vigente. F2 incorpora la membresía.
- **Implementación.**
  - El núcleo está en `server/modules/auth/app/session.ts` (`resolveSession`, `signOutSession`, `makeRefreshCoalescer`). El adaptador de Supabase clasifica cada respuesta como `ok`, `invalid`, `unavailable` o `reused`.
  - `server/utils/auth.ts` verifica una vez por petición y guarda el resultado en `event.context`. Añade `requireSession` y `requireRole(event, roles)`, que usará F0-T9. `requireOwner` pasa a ser `requireRole(event, ['owner'])`.
  - Las renovaciones simultáneas con el mismo token comparten la llamada en curso dentro de la instancia; el resultado no se guarda después, para que una salida posterior no deje sesiones vivas. Los reintentos cercanos y las otras instancias se apoyan en `refresh_token_reuse_interval`. Un token ya rotado responde 401 sin borrar las cookies nuevas.
  - La salida usa el alcance `local` y responde `{ revoked, reason }`.
  - Las llamadas a Supabase Auth tienen un límite de 5 s. La renovación es una sola llamada directa a `/auth/v1/token`, porque `refreshSession` de auth-js reintenta hasta unos 30 s. Una caída del proveedor responde 503 en unos 5 s.
  - Los middlewares consultan la sesión con `checkSession` (`utils/sessionGuard.ts`) y navegan dentro de su propio cuerpo, donde Nuxt conserva el contexto tras el `await`. Con 401 o 403 llevan al login; con cualquier otro fallo muestran `error.vue` con «Reintentar», sin borrar la sesión.
  - Verificación local (2026-12-01): login válido, inválido y sin rol; token falsificado; renovación concurrente; salida en un terminal con el otro operativo; salida con el token de acceso vencido; Auth detenido (503 en unos 5 s y «Reintentar» recupera la sesión). Fuera de esta tarea: `/api/products/page` responde 500 «URI too long» con la base local.
  - Pruebas: `tests/authSession.test.mjs` (`node:test` con un proveedor simulado), incluido en `pnpm test:agent`.

### F0-T1 · Autenticación en `/api/school/*` (S1)

- **Objetivo:** hoy ninguna de estas rutas valida la sesión y todas usan `getSupabaseAdminClient()` (salta RLS). Cualquiera en Internet puede crear, editar y borrar listas escolares.
- **Archivos:**
  - **Lectura y escritura:**
    - `server/api/school/institutions.ts` (GET, POST)
    - `server/api/school/grades.ts` (GET, POST)
    - `server/api/school/sections.ts` (GET, POST)
    - `server/api/school/lists.ts` (GET, POST, PATCH)
    - `server/api/school/list-items.ts` (POST y DELETE `:33`)
    - `server/api/school/item-brands.ts` (GET, POST y DELETE `:110`)
  - **Solo lectura:**
    - `server/api/school/all-lists-stock.get.ts`
    - `server/api/school/stock-analysis.get.ts`
- **Llamadas desde el frontend:** comprobar las escrituras en `pages/school-lists.vue` y las consultas de listas y stock en `pages/utiles.vue`.
- **Pasos:**
  1. Verificar con el helper de F0-T1a antes de crear el cliente administrativo y antes de cualquier salida temprana.
  2. En los métodos POST, PATCH y DELETE, además:
     ```ts
     const role = await getUserRole(event)
     if (!['owner', 'manager'].includes(role)) throw createError({ statusCode: 403, statusMessage: 'Acceso denegado' })
     ```
     Así queda alineado con la matriz §10.1 (`products.edit`: dueño y encargado).
  3. **No** cambiar el cliente admin en esta fase.
- **Terminado cuando:**
  - todas las rutas rechazan la sesión ausente o inválida con 401 antes de acceder a datos;
  - un cajero recibe 403 en POST, PATCH y DELETE y 200 en GET;
  - `school-lists.vue` y `utiles.vue` funcionan igual con un dueño.
- **Implementación.**
  - Las seis rutas de lectura y escritura llaman a `requireSessionOrRoleForWrite(event, ['owner', 'manager'])` (nuevo en `server/utils/auth.ts`) antes de `getSupabaseAdminClient()`. GET y HEAD exigen sesión verificada; cualquier otro método exige dueño o encargado.
  - `all-lists-stock` y `stock-analysis` llaman a `requireAccessToken` en la primera línea, antes de validar `list_id`.
  - El frontend no cambia: el menú ya muestra «Listas Escolares» solo al dueño, y `utiles.vue` solo lee.
  - Pruebas: `tests/schoolRoutes.test.mjs`, incluido en `pnpm test:agent`. Recorre las 8 rutas y sus métodos con cada rol y comprueba que la ruta se detiene antes del cliente admin.
  - Verificación local (2026-12-01), con matriz por rol y `curl`:
    - sin sesión, 401 en todas las rutas;
    - el cajero recibe 200 en las lecturas y 403 en las 9 escrituras;
    - encargado y dueño pasan la protección;
    - en el navegador, el dueño lista y guarda instituciones y abre el detalle de stock en `/utiles`.

### F0-T2 · Eliminar el flujo de WhatsApp y el relé de mensajes (S2, S8, S9, D17)

- **Objetivo:** `send-message` envía cualquier texto a cualquier número desde la cuenta de WhatsApp Business sin autenticación. El webhook acepta mensajes sin firma y crea pedidos. El POS usa la notificación de pedido listo; se retira en esta misma tarea.
- **Archivos a borrar:**
  - **Rutas:**
    - `server/api/webhook/send-message.post.ts`
    - `server/api/webhook/whatsapp.get.ts` (verify token con valor por defecto fijo en `:10`)
    - `server/api/webhook/whatsapp.post.ts`
    - `server/api/webhook/notify-order-ready.post.ts`
    - `server/api/utiles/modify-cart.post.ts` (sin llamadas desde el frontend)
    - `server/api/utiles/embed-catalog.post.ts` (sin llamadas desde el frontend; el script `scripts/embed-catalog.mjs` **se conserva** porque mantiene los embeddings de `match_products`, que usa `utiles/match`)
  - **Utilidades:**
    - `server/utils/whatsappFormatter.ts`
    - `server/utils/whatsappMedia.ts`
    - `server/utils/transcribeAudio.ts`
    - `server/utils/schoolList.ts` (solo lo importaba `whatsapp.post.ts`)
- **Archivos a editar:**
  - `server/utils/aiLogic.ts`: borrar `modifyCartCore` (`:361`) y `createSalesOrderFromWhatsApp` (`:534`), que quedan sin uso. **Conservar** `analyzeImageCore` y `matchProductsCore`, que usa `pages/utiles.vue`.
  - `package.json`: quitar `form-data` y `@types/form-data` (solo los usaba `transcribeAudio.ts:2`).
  - `.env.example`: quitar `WHATSAPP_*`.
  - `pages/sales.vue`: quitar la función de notificar al cliente `handleNotifyFileChange` (llama a `/api/webhook/notify-order-ready`), su `activeNotifyOrderId`, el `<input type="file">` y el botón que la abren en la vista de pedidos.
- **Pasos manuales:**
  - P4 (webhook desactivado en Meta) **antes** de desplegar.
  - Borrar las variables `WHATSAPP_*` en Vercel.
- **Fuera de esta tarea:** la tabla `whatsapp_sessions` (solo service-role tiene acceso) se borra en la Fase 1 (F1-T18).
- **Terminado cuando:**
  - las cuatro rutas de webhook responden 404;
  - `pnpm build` y `pnpm test:agent` pasan;
  - `grep -r "whatsapp" server` no devuelve código vivo, salvo comentarios.
- **Implementación.**
  - Se borraron las 6 rutas y las 4 utilidades indicadas.
  - En `aiLogic.ts` se quitaron `modifyCartCore`, `createSalesOrderFromWhatsApp`, el esquema `CartModificationSchema`, que no se usaba, y el import de `zod`. Se conservan `analyzeImageCore` y `matchProductsCore`.
  - Se quitaron `form-data` y `@types/form-data` de `package.json` y del lockfile, y las variables `WHATSAPP_*` de `.env.example`.
  - En `pages/sales.vue` se quitó la notificación de pedido listo, que estaba en la línea 1564 y no en la 2119: el botón, el aviso, el `<input type="file">` y sus funciones.
  - **Hallazgo:** con `ssr: false`, Nitro devuelve el HTML de la SPA con 200 para cualquier ruta desconocida, también bajo `/api`, en desarrollo y en el build. Para que las rutas borradas respondan 404, se añadió `server/api/[...].ts`, que devuelve 404 JSON en las rutas `/api` sin handler. Un barrido de las 90 rutas existentes confirmó que ninguna queda tapada.
  - Pruebas: `tests/apiNotFound.test.mjs`, incluido en `pnpm test:agent`.
  - Verificación local (2026-12-01):
    - las 6 rutas borradas responden 404 JSON;
    - la vista de pedidos de `/sales` carga sin el botón de notificar;
    - `grep -ri whatsapp server` no devuelve resultados.
  - **Pendiente al publicar:** P4 (desactivar el webhook en Meta) y borrar las variables `WHATSAPP_*` en Vercel.
  - **Fuera de esta tarea:** `pages/school-lists.vue` aún muestra textos sobre WhatsApp («Alias WhatsApp», «Activa en WhatsApp»).

### F0-T3 · Quitar el bypass `x-webhook-token` en `utiles/*` (S11, hallazgo nuevo)

- **Objetivo:** `server/api/utiles/analyze-image.post.ts:5-17` y `server/api/utiles/match.post.ts:5-17` aceptan **cualquier** valor en el header `x-webhook-token` (o un `Authorization: Bearer` arbitrario) en lugar de la sesión. Con un token inválido la consulta a Supabase falla, pero la llamada a OpenAI puede ejecutarse igual. Eso es **gasto de IA sin autenticación**. El único que usaba ese header era el webhook borrado en F0-T2.
- **Archivos:** los dos anteriores.
- **Pasos:** reemplazar el bloque `authHeader` / `internalToken` por `const token = await requireAccessToken(event)`.
- **Terminado cuando:**
  - `curl -X POST -H 'x-webhook-token: x' …/api/utiles/match` responde 401;
  - `pages/utiles.vue` sigue analizando fotos y emparejando productos con sesión.
- **Implementación.**
  - Las dos rutas llaman a `requireAccessToken(event)` en la primera línea, antes de leer el cuerpo o llamar a OpenAI.
  - Se eliminó la lectura de `x-webhook-token` y de `Authorization: Bearer`. Solo vale la cookie de sesión verificada (F0-T1a).
  - Se añadieron imports explícitos de `h3` para probar las rutas fuera de Nuxt.
  - Pruebas: `tests/utilesRoutes.test.mjs`, incluido en `pnpm test:agent`. Comprueban que el cabecero, el `Bearer` arbitrario y la cookie falsificada responden 401 sin leer el cuerpo.
  - Verificación local (2026-12-01):
    - `x-webhook-token: x`, `Bearer falso` y la petición sin cookie responden 401 en las dos rutas;
    - con sesión de cajero, la petición pasa a la validación del cuerpo (400);
    - no se ejecutó un análisis ni un emparejamiento completos, para no consumir la clave de OpenAI.

### F0-T4 · Cerrar el registro público (S3, parte 1)

- **Objetivo:** cerrar el registro público. En el baseline, `handle_new_user` asigna `owner` si `profiles` está vacía y `cashier` a las altas siguientes. El dueño existente puede crear usuarios por `/api/admin/create-user`.
- **Archivos:**
  - **Borrar:** `server/api/auth/sign-up.post.ts` y `server/modules/auth/app/signUp.ts`.
  - `server/modules/auth/infra/supabaseAuthRepository.ts:34`: quitar el método `signUp`, su firma en `server/modules/auth/ports.ts:26` y el tipo `SignUpResult` (`:18`).
  - `pages/login.vue`: quitar `isSignUp` (`:7`), la rama de registro (`:15-25`), el campo de nombre (`:79-82`) y el botón «Crear cuenta» (`:98-100`).
  - `supabase/config.toml`: `enable_signup = false` en `[auth]` (`:165`). **No** en `[auth.email]` (`:200`): en la CLI de Supabase esa opción activa o desactiva todo el proveedor de correo, y en `false` el login responde «Email logins are disabled» (verificado el 2026-12-01).
- **Primer acceso y publicación.** Preservar al dueño existente. Para una instalación vacía con el registro cerrado, el operador autorizado crea expresamente la primera identidad mediante administración de Auth y verifica su perfil de dueño antes de habilitar el POS. Probar por separado el alta posterior desde `/users`. En producción, desactivar «Allow new users to sign up» en Supabase Auth al publicar el cierre de la ruta.
- **Terminado cuando:**
  - `POST /api/auth/sign-up` responde 404;
  - en producción, `POST {SUPABASE_URL}/auth/v1/signup` con la anon key responde «Signups not allowed»;
  - el dueño sigue creando usuarios desde `/users`.
- **Implementación.**
  - Se borraron la ruta y el caso de uso. Se quitaron `signUp` y `SignUpResult` del puerto y del adaptador.
  - `login.vue` queda solo con «Ingresar» y la nota «¿No tienes cuenta? Pídela al dueño del negocio».
  - En `config.toml`, `[auth] enable_signup = false`; `[auth.email] enable_signup` sigue en `true`, con un comentario que explica el motivo.
  - Prueba de regresión en `tests/apiNotFound.test.mjs`.
  - Verificación local (2026-12-01), tras reiniciar Supabase:
    - `POST /api/auth/sign-up` responde 404;
    - `POST /auth/v1/signup` con la anon key responde 422 «Signups not allowed for this instance»;
    - el dueño entra, crea un cajero con `/api/admin/create-user` (`auth.admin.createUser`) y ese cajero entra.
  - **Pendiente al publicar:** desactivar «Allow new users to sign up» en el panel de Supabase de producción. En el mismo panel, el proveedor Email debe quedar **activo**. Después, comprobar `POST {SUPABASE_URL}/auth/v1/signup`.

### F0-T5 · Bloquear el cambio de rol propio (S3, parte 2)

- **Objetivo:** la política `profiles_update_own` (`baseline.sql:4015`) deja que cada usuario haga UPDATE de su fila, **incluida la columna `role`**, y `GRANT ALL ON profiles TO authenticated/anon` (`:5594-5595`) lo permite. Hoy ningún código actualiza `profiles` con el cliente de usuario: los cambios de rol y nombre pasan por el cliente admin (`supabaseAdminRepository.ts:59` y `:78`).
- **Archivos:**
  - nueva migración: `pnpm db:new bloquear_cambio_de_rol`;
  - rollback en `supabase/rollbacks/<timestamp>_bloquear_cambio_de_rol_down.sql`, siguiendo la convención existente.
- **SQL:**
  ```sql
  DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
  REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
  ```
  Se revoca la tabla completa y no solo la columna, porque un `GRANT` a nivel de tabla cubre todas las columnas y el `REVOKE UPDATE (role)` no tendría efecto.
- **Terminado cuando:** en local, como `authenticated`, el UPDATE falla con «permission denied»:
  ```sql
  begin;
  set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"<uid-cajero>","role":"authenticated"}', true);
  update public.profiles set role = 'owner' where id = '<uid-cajero>';
  rollback;
  ```
  Además, desde `/users` el dueño sigue cambiando roles.
- **Implementación.**
  - Migración `20261202022750_bloquear_cambio_de_rol.sql`: borra `profiles_update_own` y revoca `INSERT`, `UPDATE`, `DELETE` y `TRUNCATE` a `anon` y `authenticated`. Se añadió `TRUNCATE`, que también venía del `GRANT ALL`.
  - Rollback: `supabase/rollbacks/20261202022750_bloquear_cambio_de_rol_down.sql`, marcado como no recomendado.
  - `profiles_update_owner` se conserva: sin el privilegio `UPDATE` ya no tiene efecto, y desaparece con las membresías de F2.
  - Siguen escribiendo `handle_new_user` (`SECURITY DEFINER`), el cliente admin de `/users` y el `ON DELETE CASCADE` desde `auth.users`.
  - Verificación local (2026-12-01), aplicada con `supabase migration up --local`:
    - como `authenticated`, el UPDATE del propio rol, el INSERT y el DELETE fallan con «permission denied», también para el dueño; el SELECT sigue funcionando;
    - por REST, con el JWT real del cajero, `PATCH /rest/v1/profiles` responde 403 (42501);
    - el dueño cambia roles con `/api/admin/update-role` y crea usuarios; el trigger crea el perfil;
    - `supabase db lint` no encuentra errores;
    - el rollback reabre la escritura y la migración se puede reaplicar.
  - La reconstrucción completa desde cero (`db reset`) la ejecuta el CI.
  - **Pendiente al publicar:** respaldo verificado (D44, P3) y después `pnpm db:release`.

### F0-T6 · Reportes de solo-dueño protegidos en el servidor (S4)

- **Objetivo:** las páginas de reportes usan `middleware: ['owner']`, pero sus APIs aceptan cualquier sesión (`requireAccessToken`).
  - **Ya correcto (verificado):** `maintenance*`, `pricing/*` y `admin/*` usan `requireOwner`; `agent/sessions*` exige dueño o encargado.
- **Archivos:**

  | Ruta | Página que la llama | Cambio |
  |---|---|---|
  | `server/api/reports/financial-summary.get.ts:19` | `financial-summary.vue` (owner) | `requireOwner` |
  | `server/api/reports/product-profitability.get.ts:19` | `product-profitability.vue` (owner) | `requireOwner` |
  | `server/api/reports/executive-profitability.get.ts` | `pages/executive-profitability.vue` en `main` | Conservar la ruta y exigir `requireOwner` |
  | `server/api/reports/sales-restock.get.ts:112` | `components/stock-ai/SalesSuggestedView.vue:351` | dueño o encargado (`purchases.register`) |
  | `server/api/reports/school-restock.get.ts:118` | `pages/stock-ai.vue:372` | dueño o encargado |

- **Pasos:** en los reportes restringidos al dueño, usar el `accessToken` del objeto que devuelve `requireOwner(event)`. En los dos de reposición, verificar dueño o encargado antes de consultar datos.
- **Cambio visible:** un cajero ya no puede ver «Compra Escolar» (`/stock-ai`). Hay que ocultar el ítem del menú para cajeros en `app.vue:47`, o aceptar el 403 hasta la Fase 1, cuando el menú se arma con permisos.
- **Terminado cuando:**
  - con la cookie de un cajero, las 5 rutas responden 403;
  - con la de un encargado, `sales-restock` y `school-restock` responden 200;
  - con la del dueño, todas responden 200.
- **Implementación.**
  - Los tres reportes de dueño usan el `accessToken` que devuelve `requireOwner(event)`.
  - `sales-restock` y `school-restock` llaman a `requireRole(event, ['owner', 'manager'])` antes del cliente admin.
  - «Compra Escolar» pasa al bloque de menú de dueño y encargado en `app.vue`. `/stock-ai` usa el middleware `owner-or-manager`, que es el antiguo `reviewer` renombrado, también usado por `/ventas-por-confirmar`.
  - Pruebas: `tests/reportRoutes.test.mjs`.
  - Verificación local (2026-12-01) con `curl`:
    - sin sesión, las 5 rutas responden 401;
    - el cajero recibe 403 en las 5;
    - el encargado recibe 403 en los 3 reportes de dueño y 200 en los 2 de reposición;
    - el dueño recibe 200 en las 5.

### F0-T7 · Tablas legadas y cachés de IA (S6, S7)

- **Objetivo:**
  - `stg_productos_import`, `stg_compras_tania_import`, `stg_compras_ayrampo_import` e `import_batches` no tienen RLS y tienen `GRANT ALL` a `anon` (p. ej. `baseline.sql:5462`, `:5648`). Ningún código las usa (verificado).
  - `image_cache` y `match_cache` permiten INSERT, SELECT y UPDATE a **cualquier rol**, incluido `anon` (`baseline.sql:3768-3788`).
- **Archivos:** migración `pnpm db:new endurecer_tablas_legadas` + rollback.
- **SQL:**
  ```sql
  -- Tablas de importaciones pasadas: sin acceso por API (se borran en F1-T18).
  ALTER TABLE public.stg_productos_import ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.stg_compras_tania_import ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.stg_compras_ayrampo_import ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.stg_productos_import, public.stg_compras_tania_import,
    public.stg_compras_ayrampo_import, public.import_batches FROM anon, authenticated;

  -- Cachés de IA: solo usuarios autenticados (utiles usa el cliente de usuario).
  DROP POLICY "Allow insert for all users" ON public.image_cache;
  DROP POLICY "Allow read for all users"   ON public.image_cache;
  DROP POLICY "Allow update for all users" ON public.image_cache;
  DROP POLICY "Allow insert for all users" ON public.match_cache;
  DROP POLICY "Allow read for all users"   ON public.match_cache;
  DROP POLICY "Allow update for all users" ON public.match_cache;
  CREATE POLICY image_cache_auth ON public.image_cache TO authenticated USING (true) WITH CHECK (true);
  CREATE POLICY match_cache_auth ON public.match_cache TO authenticated USING (true) WITH CHECK (true);
  REVOKE ALL ON public.image_cache, public.match_cache FROM anon;
  ```
- **Terminado cuando:**
  - `pnpm db:reset` aplica limpio y el CI (`supabase db lint`) pasa;
  - con la anon key, `GET /rest/v1/stg_productos_import` y `GET /rest/v1/image_cache` devuelven error o una lista vacía;
  - `utiles` sigue usando la caché.
- **Implementación.**
  - Migración `20261202024517_endurecer_tablas_legadas.sql` con el SQL de la tarea, más `revoke truncate` sobre las cachés para `authenticated`.
  - Se usa `drop policy if exists` para que la migración no falle si una política no existe.
  - Rollback en `supabase/rollbacks/`.
  - Verificación local (2026-12-01):
    - por REST, la anon key recibe 401 (42501) en las 4 tablas de importación y en las 2 cachés, tanto en lectura como en escritura;
    - un usuario autenticado recibe 403 en las tablas de importación;
    - un usuario autenticado lee las cachés (200) y escribe en ellas (prueba dentro de una transacción revertida);
    - `supabase db lint` no encuentra errores.
- **F0-T7b (2026-12-01, hallazgo al validar F1).** El baseline crea otras tres tablas de importación que la tarea no listaba: `stg_stock_actual_hoja2_import`, `stg_ventas_hoja2_import` y `stg_ventas_hoja2_zero_import`. No tenían RLS y `anon` tenía todos los privilegios: con la anon key se leían por REST (200), y una contiene ventas importadas.
  - La migración `20261202031323_endurecer_tablas_hoja2` (+ rollback) les aplica el mismo tratamiento: RLS y `revoke all`.
  - Verificación local: la anon key recibe 401; ya no queda ninguna tabla de `public` sin RLS que alcancen `anon` o `authenticated` (consulta a `pg_class`); `supabase db lint` no encuentra errores.
  - F1-T18 debe borrar también estas tres tablas.

### F0-T8 · Autenticación en `products/search` (S10)

- **Objetivo:** `server/api/products/search.get.ts` no valida la sesión y usa `getSupabaseAdminClient()` (`:20`). Expone el catálogo con precios y stock. La llaman `pages/utiles.vue` y `pages/school-lists.vue`.
- **Pasos:** `const token = await requireAccessToken(event)` y `getSupabaseUserClient(token)`. La política `products_all_auth` ya permite SELECT a usuarios autenticados.
- **Terminado cuando:** sin cookie responde 401; con sesión, los resultados son los mismos que antes.
- **Implementación.**
  - `requireAccessToken` va en la primera línea, antes de la salida temprana para consultas de menos de 2 caracteres, y la ruta usa `getSupabaseUserClient(token)`.
  - Los consumidores son `pages/school-lists.vue` y `pages/ventas-por-confirmar.vue`. `utiles.vue` ya no la llama.
  - Pruebas: `tests/productsSearchRoute.test.mjs`.
  - Verificación local (2026-12-01):
    - sin cookie, la ruta responde 401, también con `q=x`;
    - con sesión de cajero, seis consultas devuelven respuestas idénticas byte a byte a las anteriores.

### F0-T9 · Permisos por rol en las acciones de escritura (S12, hallazgo nuevo)

- **Objetivo:** al detallar las fases se encontró que varias acciones de escritura solo exigen sesión (`requireAccessToken`), y que sus funciones de BD tampoco validan el rol (solo `auth.uid()`). Cualquier cajero, y antes de F0-T4 cualquier usuario autoregistrado, puede registrar compras, editar productos y stock, o aplicar conteos. Se revisaron **todas** las rutas de escritura de `server/api` contra la matriz §10.1.
- **Acciones a corregir:**

  | Acción | Rutas | Función de BD | Permiso §10.1 | Quién podrá |
  |---|---|---|---|---|
  | Registrar y corregir compras | `purchases/create.post.ts`, `purchases/items.patch.ts` | `create_purchase` | `purchases.register` | dueño, encargado |
  | Crear y editar productos (incluye fijar stock y costo) | `products/catalog-upsert.post.ts`, `products/conversions-replace.post.ts` | `upsert_product_catalog`, `replace_product_unit_conversions` | `products.edit` | dueño, encargado |
  | Aplicar y cerrar conteos | `inventory/apply.post.ts`, `inventory/close.post.ts` | (TS directo) | `inventory.apply` | dueño, encargado |
  | Proveedores y cotizaciones de proveedor | `suppliers/save.post.ts`, `suppliers/quotes/create.post.ts`, `suppliers/quotes/[id].patch.ts`, `suppliers/quotes/[id]/items.post.ts`, `suppliers/quotes/[id]/items/[itemId].delete.ts` | — | `suppliers.edit` / `purchases.register` | dueño, encargado |
  | **Precio en pedidos** | `sales/hold.post.ts` | `create_sales_order` | `sales.manual_discount` | dueño, encargado (y, desde la Fase 2, usuarios con el permiso concedido: D57) |

- **Ya correctas (verificado):** `admin/*`, `maintenance/*`, `pricing/*` (dueño); `agent/sessions/revoke` (dueño o encargado); `sales/create-sale` (la RPC `create_sale` valida rol para descuento, venta a nombre de otro y aprobación); `customers/save` e `inventory/start` (todos los roles, según la matriz); `combos/plans.put` (planificador propio del usuario); `products/verify-brand` (solo lectura).
- **Pasos:**
  1. Usar `requireRole` en compras, edición y ajustes restringidos. En `sales/hold`, cualquier vendedor puede crear el pedido al precio automático. Autorizar el ajuste manual según el precio calculado en el servidor y verificar el motivo.
  2. **BD** (migración `pnpm db:new permisos_en_funciones` + rollback), por defensa en profundidad, ya que hoy se puede llamar a las RPC directo con la anon key:
     - En `create_purchase`, `upsert_product_catalog` y `replace_product_unit_conversions`, exigir explícitamente un rol vigente `owner` o `manager`. Rechazar también el resultado SQL `NULL` y verificarlo con una prueba.
     - `create_sales_order`: aplicar a `price_unit` la misma regla que `create_sale`. Si el precio enviado difiere del que resuelve `resolve_sale_item_pricing`, se exige rol `owner`/`manager` y un motivo. Si no, se usa el precio resuelto.
  3. **UI:** ocultar o deshabilitar para el cajero los botones de compra, de edición de producto y de aplicar conteo (`pages/purchases.vue`, `pages/products.vue`, `pages/inventory.vue`, `pages/supplier-quotes.vue`), para que no vea un 403.
- **Terminado cuando:**
  - un cajero recibe 403 en las escrituras restringidas y puede guardar un pedido al precio automático;
  - con la de un encargado, responden 200;
  - en local, llamar a `create_purchase` como cajero por `rpc` falla;
  - un cajero que envía un `price_unit` distinto al resuelto en `sales/hold` recibe error, y uno que envía el precio resuelto puede crear el pedido;
  - el POS del cajero sigue vendiendo y creando pedidos normales.
- **Implementación.**
  - Al iniciar la tarea (2026-12-01) se repitió el barrido de todas las rutas de escritura. La lista coincide.
  - `agent/review/*` usa `requireReviewer`, que exige dueño o encargado.
  - `sales/held/[id]/delete` borra un pedido abierto, forma parte de `sales.register` y se deja abierto a todos los roles.
  - **Rutas:** las 11 restringidas usan `requireRole(event, ['owner', 'manager'])`. `sales/hold` sigue abierta a cualquier vendedor.
  - **Base de datos** (migración `20261202025505_permisos_en_funciones` + rollback):
    - Los cuerpos se copian del baseline y se añaden bloques marcados «F0-T9».
    - `create_purchase`, `upsert_product_catalog` y `replace_product_unit_conversions` exigen `coalesce(user_role(), '') in ('owner', 'manager')`; el `coalesce` rechaza también el `NULL` de un usuario sin perfil. Devuelven 42501 (403).
    - `create_sales_order`: dentro de la tolerancia (0.0001) guarda el precio resuelto. Un precio distinto exige dueño o encargado (42501) y `manual_discount_reason` (22023). El motivo y el autor quedan en `pricing_detail`.
  - **Interfaz:**
    - El pedido de `sales.vue` envía el motivo cuando el precio difiere, igual que la venta directa.
    - El nuevo `composables/useSessionRole.ts` oculta al cajero «Nueva compra», guardar compra, «Editar detalle», «Importar», «Añadir producto», «Editar» y el precio editable en línea de productos, aplicar y cerrar conteos, y crear o editar proveedores.
    - Las cotizaciones de proveedor ya eran solo para dueño y encargado desde F0-T6.
  - Pruebas: `tests/writeRoutes.test.mjs`.
  - Verificación local (2026-12-01):
    - en las 11 rutas, sin sesión 401, el cajero 403, encargado y dueño pasan;
    - por REST, el cajero recibe 403 en las 3 RPC; el encargado pasa la comprobación de rol;
    - en pedidos, el cajero guarda sin precio y con el precio resuelto (200), y recibe 403 con otro precio;
    - el encargado recibe 400 sin motivo y 200 con motivo, que queda guardado;
    - en el navegador, el cajero no ve los botones restringidos y el dueño sí.

### F0-T10 · Verificación integral y despliegue

- **Objetivo:** confirmar que no quedó ninguna ruta abierta y publicar.
- **Pasos:**
  1. Script ad hoc con `curl`, sin cookie, a cada ruta de `server/api`. Solo deben responder distinto de 401/404:
     - `auth/sign-in` y `auth/sign-out`;
     - `agent/identification/lookup` y `agent/identification/approve` (devuelven 415/400 sin cuerpo JSON válido);
     - `agent/context`, `agent/instructions` y `agent/identification` (devuelven 401 o 503 por el token del conector).
  2. Matriz de roles: crear en local un cajero y un encargado con `/api/admin/create-user` y repetir las pruebas de T1, T5, T6 y T9 con `curl -c/-b` (cookie jar tras `POST /api/auth/sign-in`).
  3. Con respaldo verificado, `pnpm db:release` aplica migraciones y actualiza `main`. Publicar el commit aprobado con `pnpm dlx vercel --prod` y confirmar el despliegue que atiende el dominio.
  4. Repetir el paso 1 contra producción.
- **Terminado cuando:** las pruebas anteriores se cumplen en producción y queda anotado el resultado en «Registro de cambios».
- **Resultado en desarrollo (2026-12-01).**
  - **Paso 1, barrido sin cookie:** queda como `pnpm security:sweep` (`scripts/security/sweep-api.sh [url]`), que sale con error si alguna ruta fuera de la lista responde algo distinto de 401 o 404. En local, las 89 rutas responden 401 o 404 salvo las previstas: `auth/sign-in` (400), `auth/sign-out` (200), `agent/identification/lookup` (400) y `agent/identification/approve` (400). `agent/context`, `agent/instructions` y `agent/identification` responden 401.
  - **Paso 2, matriz de roles** con dueño, encargado y cajero de prueba y `curl -c/-b`, consolidada:
    - T1: el cajero lee `school/*` (200) y recibe 403 al escribir;
    - T6: los reportes de dueño responden 403 al encargado, y los de reposición le responden 200;
    - T9: compras, catálogo, conteos y proveedores responden 403 al cajero;
    - T8: `products/search` responde 401 sin sesión y 200 con ella;
    - T5: el UPDATE del propio rol falla con «permission denied»;
    - `admin/update-role` solo lo acepta el dueño.
  - **Pasos 3 y 4, publicación:** **pendientes**. El 2026-12-01 el dueño decidió seguir solo en desarrollo. Al publicar, en este orden:
    1. desactivar el webhook en Meta (P4);
    2. `pnpm db:backup` y verificar el respaldo (D44, P3);
    3. `pnpm db:release` (migraciones de T5, T7 y T9);
    4. `pnpm dlx vercel --prod` y comprobar la versión servida;
    5. en Supabase, desactivar «Allow new users to sign up» y dejar activo el proveedor Email (T4);
    6. borrar `WHATSAPP_*` en Vercel (T2);
    7. `pnpm security:sweep https://<dominio>`.

## 5. Cómo verificar

```bash
pnpm db:reset && pnpm build && pnpm test:agent
```

```bash
curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:3000/api/school/institutions"   # 401
```

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "http://localhost:3000/api/webhook/send-message"   # 404
```

```bash
curl -s -c /tmp/caj.txt -H 'content-type: application/json' -d '{"email":"cajero@test.local","password":"…"}' http://localhost:3000/api/auth/sign-in
```

```bash
curl -s -o /dev/null -w "%{http_code}\n" -b /tmp/caj.txt "http://localhost:3000/api/reports/financial-summary"   # 403
```

## 6. Cómo volver atrás

- **Código:** cada tarea es un PR; se revierte con `git revert <merge>` y se vuelve a publicar.
- **Migraciones (T5, T7):** se aplica el SQL de `supabase/rollbacks/…_down.sql` en una migración nueva (no se edita la migración publicada).
  - El rollback de T5 recrea `profiles_update_own` y el GRANT, pero **no se recomienda**: reabre S3.
- **WhatsApp:** reactivarlo exige restaurar los archivos desde git y el webhook en Meta. Por D17, no se planea.
- **Registro público:** reactivar la opción en Supabase y revertir T4.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un cajero pierde acceso a `/stock-ai` (T6) | Es intencional según la matriz §10.1; ocultar el menú o avisar al equipo |
| Un encargado o cajero editaba listas escolares | Tras T1 solo dueño y encargado pueden escribir; confirmar con el negocio |
| Algún cliente seguía escribiendo por WhatsApp | P4 + aviso a clientes; el canal vuelve como parte del agente (D17) |
| Un usuario sin cuenta no puede registrarse | Es el comportamiento deseado (D14); el dueño crea los usuarios |
| Escrituras directas mientras convive PostgREST | Revisar permisos efectivos por tabla y RPC en F2 y verificar su retirada al cierre de F7 (D46). |

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-01 | **F0-T7b**: tres tablas `stg_*hoja2*` del baseline seguían sin RLS y abiertas a `anon`; se cierran con la migración `20261202031323_endurecer_tablas_hoja2`. F1-T18 también las borra. |
| 2026-12-01 | **F0-T10 en desarrollo** y cierre de la fase en desarrollo: barrido (`pnpm security:sweep`) y matriz de roles en verde en local. La publicación (pasos 3 y 4) queda pendiente por decisión del dueño. Tareas fusionadas: #3 a #12. |
| 2026-12-01 | **F0-T9** implementada: `requireRole` en 11 rutas, migración `20261202025505_permisos_en_funciones` e interfaz por rol. `supplier-quotes.vue` redirige a `/stock-ai`, que ya está restringida. |
| 2026-12-01 | **F0-T7** implementada: migración `20261202024517_endurecer_tablas_legadas` y rollback. Las líneas citadas del baseline coinciden. |
| 2026-12-01 | **F0-T6** implementada. Se ocultó el menú en lugar de aceptar el 403, y el middleware `reviewer` pasó a llamarse `owner-or-manager`. |
| 2026-12-01 | **F0-T5** implementada: migración `20261202022750_bloquear_cambio_de_rol` y rollback. Se revoca también `TRUNCATE`. Las líneas citadas del baseline (`:4015`, `:5594-5595`) coinciden. |
| 2026-12-01 | **F0-T4** implementada. Se corrige la tarea: `[auth.email] enable_signup` debe quedar en `true`, porque desactiva el proveedor de correo y bloquea el login. |
| 2026-12-01 | **F0-T3** implementada: `utiles/analyze-image` y `utiles/match` solo aceptan sesión verificada. Las líneas citadas (`:5-17`) coinciden. |
| 2026-12-01 | **F0-T2** implementada. Se agrega `server/api/[...].ts` (404 en las rutas `/api` desconocidas) porque la SPA respondía 200 en cualquier ruta. La llamada de `sales.vue` estaba en la línea 1564. |
| 2026-12-01 | **F0-T1** implementada: autenticación en `/api/school/*` con `requireSessionOrRoleForWrite`. Las referencias de la tarea coinciden con el código. `list-items` no tiene GET y `item-brands` también tiene GET. |
| 2026-11-23 | **Validación de inicio** contra `main` (`f01aadf`). Todos los archivos citados en T1–T9 existen. F0-T0 ya está en `main` (`94d47f8`). Diferencias: (1) `requireRole`, que usa F0-T9, no existía; se crea en F0-T1a. (2) Vitest llega en F1, así que las pruebas de F0-T1a usan `node:test` + `jiti` como `tests/sellerSessions.test.mjs`, y el stub `tests/stubs/h3.mjs` gana helpers de cookies. (3) 73 archivos del servidor usan los helpers de `server/utils/auth.ts`; F0-T1a conserva sus firmas. Estado: **En curso**. |
| 2026-11-18 | Se añade F0-T1a, se conserva el reporte ejecutivo activo y se explicita la publicación manual de Vercel. |
| 2026-11-18 | Se agrega **F0-T0**: guía mínima para agentes, con `AGENTS.md` (Codex) como fuente y `CLAUDE.md` que lo importa con `@AGENTS.md`. Pedido del usuario. |
| 2026-11-18 | Consolidación: se agrega **F0-T9 (S12)** tras revisar todas las rutas de escritura contra la matriz §10.1 (decisión del usuario: corregir compras sin rol y cualquier acción con el mismo problema; el precio en pedidos solo para usuarios con permiso). F0-T2 ahora también quita la llamada a `notify-order-ready` desde `pages/sales.vue:2119`. La verificación pasa a F0-T10. |
| 2026-11-18 | Documento inicial. Hallazgos al verificar: S4 era menor de lo indicado en la auditoría (`pricing/*` y `maintenance*` ya usan `requireOwner`); se agrega **S11** (bypass `x-webhook-token` en `utiles/*`). |
