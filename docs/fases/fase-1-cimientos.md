# Fase 1 — Cimientos

> Estado: **Terminada en desarrollo** (2026-12-02) · Validada el 2026-12-01 · Aplazadas por decisión del dueño: T7, T9, T10 y las verificaciones que requieren staging o Vercel.

## 1. Objetivo y alcance

Dejar listo el terreno para la refactorización **sin cambiar la funcionalidad del negocio**:
- framework actualizado (D34);
- estructura `layers/` (D36);
- herramientas de calidad que bloquean el merge (D24, D25);
- entornos y datos de prueba (D43);
- tipos de dinero (D38);
- seguridad por defecto (guard + `defineApiHandler` con la matriz §10.1);
- acceso transaccional a Postgres (Drizzle + `app_backend` + `UnitOfWork`, D37);
- outbox (D23);
- Pinia, Nuxt UI y VueUse (D29);
- formato común;
- borrado del código muerto.

**Fuera de alcance:**
- multi-negocio (`tenant_id`, `memberships`), que es la Fase 2;
- mover lógica de negocio fuera de PL/pgSQL (Fases 3 a 6);
- partir páginas (Fase 9).

Las rutas existentes **no** se migran a `defineApiHandler` en esta fase. Se migran cuando se toca cada contexto.

**Negocio implícito antes de la Fase 2.** Todavía no existe `tenant_id`. Para que el código nuevo nazca preparado:
- `layers/core/server/shared/domain/tenant.ts` define `DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001'`. Es el id que tendrá la papelería en la Fase 2.
- El guard y `TenantContext` devuelven siempre ese id.
- `UnitOfWork` ya fija `app.tenant_id` y `app.user_id` en cada transacción, aunque ninguna política los lea todavía.
- Los permisos salen de `profiles.role` (vía `getUserRole`, `server/utils/auth.ts`) hasta que la Fase 2 cree `memberships`.

## 2. Requisitos previos

| # | Requisito |
|---|---|
| P1 | Fase 0 terminada y en producción |
| P2 | Identificar cambios activos que se solapen con el movimiento de carpetas. |
| P3 | Cuentas creadas: Sentry (plan gratuito) y segundo proyecto Supabase para staging. Renovate se instala como GitHub App |
| P4 | Ejecutar `pnpm test:agent` en la rama de inicio y registrar resultado y número de pruebas como línea base. |

## 3. Validación de inicio y orden de ejecución (2026-12-01)

**Requisitos previos:**
- **P1** queda **dispensado por decisión del dueño**: el refactor sigue solo en desarrollo y la Fase 0 está fusionada en `main` sin publicar.
- **P2:** `claude/reportes-precios-escolares` (1 commit, 27 archivos) se deja como está. Si se retoma, habrá que rebasarla sobre `app/`. No hay otras ramas activas.
- **P3:** Sentry, staging y Renovate dependen de cuentas y entornos publicados, así que **F1-T7, F1-T9 y F1-T10 se aplazan** hasta que se decida publicar.
- **P4, línea base:** `pnpm test:agent` pasa **327** pruebas en `main`; antes eran 243. F1-T4 debe conservar ese número.

**Referencias actualizadas:**
- Hay **22** páginas, no 21.
- `~/utils/productSearch` se importa en **4** archivos, no en 5.
- `plugins/` y `scripts/repair-uom-fifo.mjs` ya no existen.
- El servidor tiene **9** copias de `toNumber`, no 12, y el cliente usa `formatMoney`/`moneyFormatter` en **11** archivos, no en 17.
- Hay unos **633** `any`, no 780.
- La Fase 0 añadió código de cliente que también se mueve a `app/`: `error.vue`, `utils/sessionGuard.ts`, `composables/useSessionRole.ts` y `middleware/owner-or-manager.ts`. También añadió `requireRole` y `requireSessionOrRoleForWrite`, que F1-T13 reemplaza por `defineApiHandler({ permission })`.
- En F1-T16 ya no hace falta ocultar «Compra Escolar» del menú: lo resolvió F0-T6. El menú pasa a filtrarse por permisos.
- `pnpm security:sweep` (F0-T10) es el antecedente del test del guard de F1-T13.

**Versiones (2026-12-01):** Node **26.14.0** ya es LTS («Lithium»), así que D34 se mantiene. Nuxt **4.7.1** y `@nuxt/ui` **4.13.1**.

**Orden de ejecución.** Las tareas estructurales van en secuencia porque tocan todo el árbol. Las independientes se reparten en paralelo, cada una en su *worktree* y su PR, y el agente principal integra.

| Etapa | Tareas | Modo |
|---|---|---|
| 1 | T0 línea base (Playwright mínimo) → T1 Nuxt 4 y `app/` → T2 Tailwind 4 y Nuxt UI → T3 `layers/` | Secuencia (agente principal) |
| 2 | T4 Vitest · T5 ESLint/vue-tsc/dependency-cruiser · T12 `Money`/`Quantity` · T17 formato común | Paralelo (subagentes) |
| 3 | T6 seed → T8 Playwright; T13 guard → T16 Pinia; T11 guías y plantillas | Secuencia, y T11 en paralelo |
| 4 | T14 `app_backend` + Drizzle → T15 outbox → T18 código muerto | Secuencia (usan la base local) |
| Aplazadas | T7 staging · T9 Sentry · T10 Renovate | Cuando se decida publicar |


### F1-T0 · Línea base del POS

Ejecutar primero en Nuxt 3 los recorridos de login, venta, pedido, compra, conteo y consulta del reporte ejecutivo con datos locales sintéticos y resultados conocidos. Adelantar de F1-T6/T8 el mínimo de fixtures y Playwright necesario. Guardar los mismos escenarios en CI y repetirlos tras el cambio de runtime y framework. El entorno de preview usa datos de prueba.

- **Implementación (2026-12-01).**
  - `tests/e2e/fixtures/baseline.mjs` crea los datos con las mismas vías que la app y se niega a correr si `SUPABASE_URL` no es local:
    - tres usuarios por la API de administración de Auth, con la clave de prueba documentada en el archivo;
    - catálogos de referencia: unidades, métodos de pago y grupos de clientes;
    - tres productos con `upsert_product_catalog`;
    - una compra con `create_purchase`, que genera los lotes FIFO;
    - dos ventas con `create_sale`.
  - **Resultados conocidos:** ventas S/ 20.50, costo FIFO S/ 11.80, utilidad S/ 8.70 y compras S/ 254.00.
  - `tests/e2e/baseline.spec.ts` tiene 6 escenarios en serie que comprueban la interfaz y la base:
    1. login de los tres roles;
    2. reporte ejecutivo con los totales conocidos;
    3. venta del cajero: 2 lápices por S/ 3.00 y el stock baja;
    4. pedido del cajero con F4, al precio automático;
    5. compra del dueño: 10 cuadernos a S/ 3.50 y un lote FIFO;
    6. conteo del dueño: −1 con motivo, aplicado.
  - `pnpm e2e` (`scripts/e2e.sh`) compila, **reconstruye la base local** desde las migraciones y ejecuta Playwright. La copia de producción se restaura después con `pnpm db:reset`. En el CI, el job `e2e` levanta solo Postgres, Auth, REST y el gateway.
  - **Hallazgos de interfaz** (para la Fase 9; no se cambian aquí):
    - `loadData()` borra al instante el mensaje «Venta registrada correctamente.»;
    - los atajos del POS (F2, F4, F8) solo responden cuando termina la carga inicial;
    - el formulario de login no se envía con Enter.
  - Verificación local: 6/6 en dos ejecuciones seguidas sobre Nuxt 3.21 y Node 24.

### F1-T1 · Validación de Node 26 LTS + Nuxt 4, sin cambios funcionales (D34)

- **Objetivo:** validar Nuxt 4, Nuxt UI y el árbol de dependencias con Node 26 LTS. Comparar contra F1-T0. Si surge una incompatibilidad, registrarla y revisar D34 antes de fijar la versión.
- Comprobar el soporte del proveedor junto con las pruebas de la aplicación. [Calendario de Node.js](https://github.com/nodejs/Release/blob/main/schedule.json) y [versiones admitidas por Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).
- **Archivos:**
  - `.nvmrc` (`20` → `26` tras validar);
  - `package.json` (`engines.node` `26.x`; `nuxt` `^4`);
  - `pnpm-lock.yaml`;
  - `nuxt.config.ts`;
  - carpetas movidas a `app/`.
- **Pasos:**
  1. Mover a `app/` el código del cliente: `app.vue`, `assets/`, `components/`, `composables/`, `middleware/`, `pages/` y `utils/` (`utils/productSearch.ts`, importado como `~/utils/productSearch` en 5 páginas). Así esas importaciones siguen funcionando, porque en Nuxt 4 `~` apunta a `app/`.
  2. Borrar `plugins/`, que está vacía.
  3. `server/`, `public/` y `shared/` (nuevo) quedan en la raíz.
  4. `nuxt.config.ts`:
     - `css: ['~/assets/css/main.css']` sigue válido;
     - revisar `ignore` (`.claude/**`, `supabase/**`, `integrations/**/.venv/**`) y `vite.server.watch.ignored`;
     - quitar el host fijo de ngrok en `allowedHosts` (`:11`), porque `.ngrok-free.app` ya lo cubre;
     - quitar `devServer.host`, que duplica `nuxt dev --host`.
  5. Probar el codemod oficial (`npx codemod@latest nuxt/4/migration-recipe`) y revisar el diff a mano.
  6. **Cambios de comportamiento de Nuxt 4 que no aplican aquí:** el repositorio no usa `useFetch` ni `useAsyncData` (0 usos; 21 archivos usan `$fetch`), así que los cambios de datos (`shallowRef`, `null` por defecto) no afectan.
  7. Probar `26.x` en los jobs de CI y en un preview aislado con el mismo lockfile. **Vercel** (manual): Project Settings → Node.js Version → 26.x tras validar CI y preview.
  8. **Tests:** `tests/*.mjs` importan TypeScript de `server/` con `jiti` a través de `nuxt/package.json`. Verificar que siguen funcionando con el `jiti` de Nuxt 4.
- **Terminado cuando:**
  - `pnpm build` y `pnpm test:agent` pasan;
  - las 21 páginas cargan en local sin errores en la consola;
  - el despliegue de preview en Vercel funciona.
- **Implementación (2026-12-01).**
  - Se movieron a `app/` (`git mv`): `app.vue`, `error.vue`, `assets/`, `components/`, `composables/`, `middleware/`, `pages/` y `utils/`. Las 4 importaciones de `~/utils/productSearch` siguen funcionando sin cambios.
  - Versiones: `.nvmrc` = `26`, `engines.node` = `26.x` y `nuxt` `^4.7.1`.
  - En `nuxt.config.ts` se quitaron `devServer.host` y el host fijo de ngrok. `nitro.ignore` se conserva hasta F1-T3.
  - No hizo falta el codemod: con `ssr: false`, 0 usos de `useFetch`/`useAsyncData` y `~` apuntando a `app/`, el cambio quedó en mover carpetas.
  - `tests/apiNotFound.test.mjs` apunta a `app/pages/login.vue`.
  - Nueva prueba `tests/e2e/pages.spec.ts`: recorre las 20 páginas como dueño, más el login sin sesión, y falla si la consola registra algún error. Con `E2E_SCREENSHOTS=<dir>` guarda capturas, que usará F1-T2.
  - Verificación con Node 26.14.0:
    - `pnpm build` pasa;
    - `pnpm test:agent` pasa 327/327 con el `jiti` de Nuxt 4;
    - la línea base de F1-T0 pasa 6/6;
    - las 20 páginas y el login cargan sin errores de consola;
    - `pnpm dev` funciona.
  - El aviso «`css.devSourcemap` is deprecated» viene de `@nuxtjs/tailwindcss` y desaparece con F1-T2.
  - **Pendiente:** el preview de Vercel y el cambio de versión de Node en Vercel se hacen al publicar. Hoy se trabaja solo en desarrollo.

### F1-T2 · Tailwind 4 + Nuxt UI 4 + VueUse (D29)

- **Objetivo:** instalar la librería de componentes y su Tailwind 4 **sin rediseñar** pantallas.
- **Archivos:**
  - `package.json`: quitar `@nuxtjs/tailwindcss`, `tailwindcss@3`, `autoprefixer` y `postcss`; agregar `@nuxt/ui` y `@vueuse/nuxt`;
  - `nuxt.config.ts`: `modules: ['@nuxt/ui', '@vueuse/nuxt']`;
  - `app/assets/css/main.css`;
  - `tailwind.config.ts`: se borra.
- **Pasos:**
  1. `main.css`: reemplazar `@tailwind base/components/utilities` (`:3-5`) por `@import "tailwindcss"; @import "@nuxt/ui";`.
  2. Pasar `tailwind.config.ts` a `@theme` en CSS:
     - colores `brand` (indigo) y `sand` (amber);
     - fuente `Plus Jakarta Sans`;
     - sombras `soft` y `card`;
     - radio `xl2`.
  3. Ejecutar `npx @tailwindcss/upgrade` para los renombres de clases de v4 (p. ej. `shadow-sm` → `shadow-xs`, `outline-none` → `outline-hidden`, el ancho por defecto de `ring`).
  4. Envolver `app.vue` en `<UApp>`. **No** reemplazar componentes existentes en esta tarea.
- **Terminado cuando:** las capturas de las 21 páginas, antes y después, no muestran diferencias relevantes. Se toman con Playwright; un script temporal basta si F1-T8 aún no existe.
- **Implementación (2026-12-01).**
  - Se usó `npx @tailwindcss/upgrade@4`, con los globs de `tailwind.config.ts` apuntando antes a `app/**`; sin eso no migraba ninguna plantilla.
    - Migró la configuración a `@theme` en `main.css`: `brand`, `sand`, `Plus Jakarta Sans`, `shadow-soft`/`card` y `radius-xl2`.
    - Pasó las clases propias de `@layer components` a `@utility`, para que `@apply ui-input` siga funcionando.
    - Renombró utilidades en 23 plantillas y añadió la compatibilidad del color de borde de v3.
  - Se quitaron `@nuxtjs/tailwindcss`, `autoprefixer`, `postcss` y `tailwind.config.ts`. Se añadieron `@nuxt/ui` 4.13 y `@vueuse/nuxt`/`@vueuse/core`.
  - `modules: ['@nuxt/ui', '@vueuse/nuxt']`, `@import '@nuxt/ui'` y `<UApp>` envolviendo `app.vue`. No se reemplazó ningún componente.
  - **Comparación de capturas.** Se tomaron con `tests/e2e/pages.spec.ts` (`E2E_SCREENSHOTS`) sobre la misma base sembrada, antes y después, y se compararon píxel a píxel:
    - 17 de 20 páginas cambian entre 0.00 % y 0.09 %, y compras un 0.31 %;
    - `/pricing` cambia un 2.50 %, por un desplazamiento de 1–2 px en la altura de los campos (nuevo `line-height`);
    - no hay diferencias relevantes.
  - La línea base E2E pasa 6/6 y las 20 páginas cargan sin errores de consola.
  - El aviso «`css.devSourcemap` is deprecated» sigue apareciendo: no venía solo de `@nuxtjs/tailwindcss`. Se revisa en F1-T5.

### F1-T3 · Esqueleto de `layers/` y `shared/` (D36)

- **Objetivo:** crear la estructura final vacía para que todo código nuevo nazca en su lugar.
- **Archivos:**
  ```text
  layers/core/nuxt.config.ts                 (defineNuxtConfig({}))
  layers/core/app/                           (vacío; .gitkeep)
  layers/core/server/contexts/.gitkeep
  layers/core/server/shared/domain/tenant.ts (DEFAULT_TENANT_ID)
  layers/core/server/shared/infrastructure/.gitkeep
  layers/core/server/shared/http/.gitkeep
  shared/schemas/.gitkeep                    (esquemas zod compartidos, D31)
  tsconfig.json                              (no existe hoy; referencias a .nuxt/tsconfig.*.json de Nuxt 4)
  ```
- **Pasos:**
  1. `nuxt.config.ts`: `extends: ['./layers/core']` de forma **explícita**.
  2. Cuidado con `nitro.ignore: ['**/modules/**']` (`nuxt.config.ts:19`): hoy existe para que Nitro no tome `server/modules/` como módulos de Nitro, pero **también ignoraría `layers/modules/*/server`**. Cambiarlo a `['server/modules/**']` y comprobar que el build sigue sin intentar cargar `server/modules`.
  3. Cuidado con el **autoescaneo de `layers/`:** Nuxt 4 registra cada subcarpeta directa de `layers/` como capa. Las carpetas agrupadoras `layers/modules/` y `layers/verticals/` (sección 13) no son capas. Ver la nota en «Registro de cambios»: hace falta decidir antes de la Fase 8.
- **Terminado cuando:**
  - `pnpm build` pasa;
  - un endpoint de prueba en `layers/core/server/api/_health.get.ts` responde y se borra en el mismo PR.
- **Implementación (2026-12-01).**
  - Se crearon el esqueleto de la tabla anterior, `DEFAULT_TENANT_ID` (D47) y el `tsconfig.json` raíz con las referencias de Nuxt 4. Se añadió `extends: ['./layers/core']`; el autoescaneo de Nuxt 4 no la registra dos veces (`.nuxt/tsconfig.server.json` la incluye una vez).
  - **Corrección del paso 2.** Nitro aplica `ignore` con rutas relativas a cada carpeta `server/` que escanea, la raíz y cada capa. Para él, `server/modules/x.ts` es `modules/x.ts`.
    - Con `['server/modules/**']`, `globby` siguió tomando **100 archivos** de `server/modules` como módulos de Nitro. El build pasa solo porque ninguno exporta un módulo por defecto.
    - Se usa **`['modules/**']`**, que excluye esa carpeta de cada `server/` sin ocultar carpetas `modules/` anidadas en las rutas, como hacía `**/modules/**`.
  - `layers/core/server/api/_health.get.ts` respondió `{ ok: true, layer: 'core', … }` en el build y se borró en el mismo PR.
  - Verificación: `pnpm build`; `pnpm test:agent` 327/327; E2E 8/8 (línea base y páginas).

### F1-T4 · Vitest en lugar de `node --test` (D24)

- **Objetivo:** un solo runner para los tests unitarios, de integración, de caracterización y de aislamiento.
- **Archivos:**
  - `package.json`: `vitest`, `@nuxt/test-utils`; scripts `test`, `test:unit` y `test:integration`; `test:agent` queda como alias;
  - `vitest.config.ts`: con `projects` `unit` e `integration`; alias de `h3` a `tests/stubs/h3.mjs`, como hoy;
  - los 5 archivos de `tests/` (`agent`, `sellerSessions`, `productSearch`, `contextSelection`, `salesSelector`).
- **Pasos:**
  1. Cambiar `node:test` por `vitest` (`test`, `describe`); `node:assert/strict` puede quedarse.
  2. Quitar el cargador `jiti` (`tests/agent.test.mjs:9-12`): Vitest importa TypeScript directamente.
  3. Mantener `--test-concurrency=1` como `fileParallelism: false`: los tests usan directorios temporales y almacenes de archivos.
  4. Crear `tests/unit/`, `tests/integration/`, `tests/characterization/` y `tests/isolation/` (sección 13 de la arquitectura).
- **Terminado cuando:** `pnpm test` ejecuta las mismas 243 pruebas en verde.
- **Implementación (2026-12-02).**
  - Los 14 `tests/*.test.mjs` pasan de `node:test` a `vitest` (`test`, `t.after` → `t.onTestFinished`, `{ skip }` → `test.skipIf`). Se quitó `jiti` y los alias manuales de `h3`: Vitest importa TypeScript directo.
  - `vitest.config.ts` con `projects` `unit` (`tests/unit/**/*.test.ts` y los tests actuales `tests/*.test.mjs`) e `integration` (`tests/integration/**/*.test.ts`); alias `h3` → `tests/stubs/h3.mjs`; `fileParallelism: false`; se excluyen `tests/e2e/**` (Playwright), `.claude/**` (worktrees) y `node_modules`. Tiempos de espera de 60 s por la carga en frío y el Postgres desechable.
  - `oxc.tsconfig: false`: el `tsconfig.json` raíz solo referencia `.nuxt/*`, que no existe hasta `nuxt prepare`; sin esto Vitest falla en un clon limpio.
  - Scripts `test`, `test:unit`, `test:integration`; `test:agent` queda como alias de `test`. El job `app` del CI ejecuta `pnpm test`.
  - Se crearon `tests/unit/`, `tests/integration/`, `tests/characterization/` y `tests/isolation/` (con `.gitkeep`). Los tests actuales no se movieron a `tests/unit/` para no cambiar sus rutas relativas.
  - Conteo: **327** antes (`node --test`) y **327** después (14 archivos), en verde dos veces seguidas.
  - Desvíos: no se agregó `@nuxt/test-utils` (los tests no necesitan el entorno de Nuxt; se añade cuando haga falta). El documento decía 243 pruebas; el conteo vigente es 327.

### F1-T5 · ESLint + vue-tsc + dependency-cruiser en CI (D25)

- **Objetivo:** que el CI bloquee el merge ante errores de tipos, de estilo y de capas.
- **Archivos:**
  - `package.json`: `@nuxt/eslint`, `eslint`, `vue-tsc`, `dependency-cruiser`; scripts `lint`, `typecheck` y `depcruise`;
  - `eslint.config.mjs`;
  - `.dependency-cruiser.cjs`;
  - `tsconfig.layers.json`;
  - `.github/workflows/ci.yml`.
- **Reglas de `dependency-cruiser`:** las de la sección 4 de la arquitectura.
  - `layers/*/server/contexts/*/domain` no importa nada fuera de `domain` y `shared/domain`.
  - `application` solo importa `domain` y sus `ports`.
  - Nada importa archivos internos de otro contexto, solo su `index.ts`.
  - `layers/core` no importa de `layers/modules` ni de `layers/verticals`.
- **Estrategia de tipos (el código actual tiene unos 780 `any`):**
  - **Estricto y bloqueante:** `vue-tsc -p tsconfig.layers.json` (solo `layers/**` y `shared/**`).
  - **Informativo:** `nuxi typecheck` del proyecto completo, sin bloquear, hasta la Fase 9.
  - **ESLint:** bloqueante en `layers/**` y `shared/**`; en el resto solo advierte.
- **CI:** al job `app` de `ci.yml` (hoy: install, build, `test:agent`, `:44-46`) agregar `lint`, `typecheck` y `depcruise`, y cambiar `test:agent` por `test`.
- **Terminado cuando:** un PR de prueba con `import` prohibido en `domain/` falla en CI.
- **Implementación (2026-12-02).**
  - Se añadieron `eslint`, `@nuxt/eslint-config` (la configuración plana, sin el módulo: no depende de `.nuxt/`), `typescript`, `vue-tsc` y `dependency-cruiser`. TypeScript queda en `~6.0`: `vue-tsc` y `typescript-eslint` aún no admiten la 7.
  - Scripts: `lint`, `typecheck`, `typecheck:all` (`nuxi typecheck`, informativo) y `depcruise`. Se añadió `postinstall: nuxt prepare` porque `typecheck` extiende `.nuxt/tsconfig.server.json`.
  - `eslint.config.mjs`: errores en `layers/**` y `shared/**` (`no-explicit-any`, variables sin uso, `import type`, `no-console`, `eqeqeq`); en el resto del repo, las reglas de error pasan a advertencia. Hoy: 0 errores y 1155 advertencias.
  - `tsconfig.layers.json`: extiende el proyecto de servidor generado por Nuxt, con `strict` y `noUncheckedIndexedAccess`; excluye los `nuxt.config.ts` de las capas (usan el global `defineNuxtConfig`).
  - `.dependency-cruiser.cjs`: cuatro reglas de la sección 4 (`domain-isolated`, `application-only-domain-and-ports`, `no-cross-context-internals`/`no-external-context-internals`, `core-not-to-modules-or-verticals`) y una de imports sin resolver. Se cruza `layers/` y `shared/`.
  - CI, job `app`: `lint`, `typecheck` y `depcruise` bloquean y `typecheck:all` lleva `continue-on-error`, todos antes del paso de tests. El cambio de `test:agent` a `test` queda para F1-T4.
  - **Prueba negativa.** Con un `domain/x.ts` temporal que importaba `server/utils/supabase.ts` y `h3`, `pnpm depcruise` falló con `domain-isolated` (y `application-only-domain-and-ports` y `no-cross-context-internals` para los otros casos probados); un `any` en `layers/` hizo fallar `pnpm lint`. Los archivos temporales se borraron.
  - **Aviso `css.devSourcemap`.** Lo emite Vite 8 porque `@nuxt/vite-builder` 4.7.1 fija `css.devSourcemap` en su propia configuración (`dist/index.mjs:2178` y `:2477`). No hay opción de `nuxt.config.ts` que lo evite; se resuelve al actualizar Nuxt. Es inofensivo.

### F1-T6 · Datos sintéticos: `supabase/seed.sql` (D43)

- **Objetivo:** datos fijos, sin clientes reales, para local, CI y staging.
- **Archivos:**
  - `supabase/seed.sql`;
  - `supabase/config.toml` (`[db.seed]`, `:60`, con `sql_paths = ['./seed.sql']`);
  - `scripts/db.sh`.
- **Contenido mínimo del seed:**
  - 3 usuarios (dueño, encargado, cajero) con contraseñas de prueba documentadas en el propio seed;
  - unidades y conversiones (unidad, docena, caja);
  - unos 30 productos con categorías, varias presentaciones y reglas de mayoreo, promoción y grupo de cliente;
  - 2 proveedores y compras que generen lotes FIFO con costos distintos;
  - 10 ventas, 1 pedido pendiente y 1 conteo de inventario;
  - 1 institución escolar con lista.
- **Pasos:**
  - `pnpm db:reset --empty` carga **solo** el seed.
  - `pnpm db:refresh` mantiene la copia de producción **solo en local**, nunca en CI ni en staging.
- **Terminado cuando:** `supabase db reset` con el seed deja una base con la que se puede vender, comprar y contar desde la app.

- **Implementación (2026-12-02).**
  - `supabase/seed.sql` (todo sintético, sin clientes reales) crea:
    - 3 usuarios en `auth.users` y `auth.identities` con roles dueño, encargado y cajero;
    - unidades (unidad, docena, caja), métodos de pago (efectivo, yape, tarjeta) y grupos de cliente (minorista, mayorista);
    - 30 productos en 7 categorías, con `upsert_product_catalog`;
    - 10 conversiones y 9 precios de presentación, 4 reglas de mayoreo, 1 precio por grupo de cliente y 1 promoción (10 % en lápiz 2B);
    - 2 proveedores, 2 clientes y 2 compras con `create_purchase`: 6 productos tienen lotes FIFO con dos costos distintos (por ejemplo SEED-001 a S/ 3.00 y S/ 3.40);
    - 10 ventas con `create_sale` (cajero, encargado y dueño; cubren precio base, presentación, mayoreo, grupo de cliente y promoción) y 1 pedido abierto con `create_sales_order`;
    - 1 conteo de inventario abierto con 2 ítems, y 1 institución con grado, sección y lista de 4 ítems.
  - Las RPC se llaman suplantando al usuario (`request.jwt.claims` y `role authenticated`). UUID fijos para usuarios, proveedores, clientes y datos escolares.
  - **Credenciales de prueba (ficticias, solo locales):** `dueno@seed.test`, `encargado@seed.test` y `cajero@seed.test`, todas con la clave `seed-clave-local-123` (también documentada en el comentario del seed).
  - `scripts/db.sh`: `pnpm db:reset --empty` carga solo el seed; `pnpm db:reset` usa `--no-seed` y restaura la copia de producción.
  - `scripts/e2e.sh` y el job `e2e` del CI reconstruyen con `supabase db reset --local --no-seed`, porque los fixtures de F1-T0 exigen `profiles` vacía y siembran sus propios datos. El job `migraciones` aplica el seed con `supabase db reset --local`.
  - Verificación local: `db reset` con el seed sin errores y `db lint --level error` sin errores; las 3 cuentas inician sesión en `/auth/v1/token`; 30 productos, 10 ventas (S/ 359.45), 1 pedido abierto, 1 conteo y 1 lista; stock igual a compras − ventas en los 30 productos (1864 − 158 = 1706); `pnpm test:agent` 327/327; `scripts/e2e.sh` 6/6.

### F1-T7 · Entorno de staging (D43)

- **Objetivo:** ensayar migraciones y despliegues antes de producción.
- **Pasos manuales:**
  1. Crear el proyecto Supabase «papeleria-staging». El plan Free permite 2 proyectos.
  2. En Vercel: variables del entorno **Preview** apuntando a staging, con `APP_ENV=staging`. El guard de `server/utils/supabase.ts` ya acepta ese valor.
- **Archivos:**
  - `scripts/db.sh`: hoy solo maneja local y producción (`require_linked`). Agregar un destino `staging` a `pending` y `release` (por ejemplo `pnpm db:release staging`), aplicar el seed solo en staging y exigir publicar en staging antes que en producción.
  - `README.md`: actualizar la sección de entornos.
- **Terminado cuando:** una migración de prueba se publica en staging, el preview de Vercel la usa, y recién entonces se publica en producción.

### F1-T8 · Playwright: flujos principales

- **Objetivo:** ampliar los escenarios de F1-T0 y ejecutarlos con el seed completo también en staging.
- **Archivos:**
  - `playwright.config.ts`;
  - `tests/e2e/{login,sale,purchase,inventory}.spec.ts`;
  - `ci.yml`: job nuevo `e2e` con `supabase db start` + reset con seed, build, `nuxt preview` y Playwright.
- **Terminado cuando:** los escenarios de la línea base de F1-T0 y los recorridos de esta tarea pasan en CI con datos sintéticos.

### F1-T9 · Sentry (D22)

- **Archivos:**
  - `package.json` (`@sentry/nuxt`);
  - `sentry.client.config.ts` y `sentry.server.config.ts`;
  - `nuxt.config.ts`;
  - `.env.example` (`SENTRY_DSN`, `SENTRY_ENVIRONMENT`).
- **Pasos:**
  - Etiquetar cada evento con `tenant_id` (constante hasta la Fase 2), `user_id` y `role`.
  - `sendDefaultPii: false`: no enviar nombres de clientes ni cuerpos de petición.
  - Subir los source maps desde el build de Vercel.
- **Terminado cuando:** un error provocado en preview aparece en Sentry con entorno, usuario y negocio.

### F1-T10 · Renovate (D32)

- **Archivos:** `renovate.json`, con agrupación semanal, automerge solo de parches de dependencias de desarrollo y dependencias mayores agrupadas a mano.
- **Terminado cuando:** Renovate abre su PR de configuración inicial.

### F1-T11 · `AGENTS.md`, `CLAUDE.md` y plantillas

- **Objetivo:** que Claude y Codex sigan las mismas reglas (arquitectura §15).
- **Archivos:**
  - **ampliar** el `AGENTS.md` creado en F0-T0, que es la fuente única. `CLAUDE.md` sigue siendo `@AGENTS.md` y no se duplica contenido;
  - `docs/plantillas/` con plantillas de caso de uso, puerto, adaptador Drizzle, ruta con `defineApiHandler`, test unitario y test de caracterización.
- **Contenido de las guías:**
  - reglas de capas y dependencias;
  - código en inglés y documentos en español (D35, glosario §18.1);
  - dónde va cada cosa (sección 13);
  - comandos (`pnpm test`, `lint`, `typecheck`, `depcruise`, `db:*`);
  - nunca migraciones de Drizzle (D37);
  - nunca `number` para dinero (D38);
  - `pnpm db:backup` antes de cada migración en producción (D44);
  - un PR por tarea.
- **Terminado cuando:** un agente crea un caso de uso de ejemplo solo con estas guías y el CI pasa sin correcciones de forma.
- **Implementación (2026-12-02).**
  - `AGENTS.md` ampliado (sigue siendo la fuente única; `CLAUDE.md` solo contiene `@AGENTS.md`): cómo trabajar (un PR por tarea, solo desarrollo, sin `push --force`), idioma y glosario (D35), reglas de capas tal como las hace cumplir `.dependency-cruiser.cjs`, dónde va cada cosa con la estructura real, base de datos (D37, D44, `Money`/`Quantity` por D38) y tabla de comandos con cuáles tocan producción.
  - `docs/plantillas/` con índice y seis plantillas: caso de uso, puerto, adaptador Drizzle, ruta con `defineApiHandler`, test unitario y test de caracterización. Cada una indica qué es, dónde va, un ejemplo mínimo y las reglas que la vigilan.
  - **Prueba del «terminado».** Se creó con las plantillas el contexto `example` (puerto `TenantContext`, caso de uso `pingTenant`, adaptador Drizzle `findSalePrice`, test unitario y la ruta `_example/ping.get.ts` con `permission: 'products.view'`). `pnpm lint` (0 errores), `typecheck`, `depcruise`, `test` (449 pruebas) y `build` (la ruta aparece en `.output`) pasaron a la primera, sin correcciones de forma. Después se borró todo el ejemplo.
  - Ajustes a las plantillas durante la prueba: ninguna regla de las herramientas obligó a cambiar el ejemplo. Se corrigió la plantilla de la ruta para que importe solo el `index.ts` del contexto (el `index.ts` reexporta también el adaptador), porque `no-external-context-internals` prohíbe importar `infrastructure/` desde fuera.
  - No verificado: el test de caracterización es una plantilla sin ejecutar (requiere BD local) y `vitest.config.ts` aún no incluye `tests/characterization/` en el proyecto `integration`; la plantilla lo indica.

### F1-T12 · `Money` y `Quantity` sobre big.js (D38)

- **Archivos:**
  - `layers/core/server/shared/domain/money.ts`, `quantity.ts` y sus tests;
  - `shared/schemas/money.ts` (zod: acepta cadena o número y lo convierte a `Money`).
- **Reglas:**
  - inmutables;
  - suma, resta y multiplicación por `Quantity`;
  - redondeo **por línea** a 2 decimales con `ROUND_HALF_UP`;
  - en F4 el cálculo por línea respeta si el precio del negocio incluye o excluye el impuesto;
  - comparación;
  - serialización a cadena para `numeric`;
  - `Quantity` con hasta 3 decimales (metros, kilos).
- **Terminado cuando:** los tests cubren `0.1 + 0.2`, el redondeo de IGV por línea frente a por total y las cantidades fraccionadas.
- **Implementación (2026-12-02).**
  - `Money` (`layers/core/server/shared/domain/money.ts`): inmutable, moneda `'PEN'` por defecto; mezclar monedas lanza `TypeError`. API: `of`, `fromNumeric` (cadena sin pasar por float), `zero`, `plus`, `minus`, `times(Quantity | factor)`, `negate`, `round()` (2 decimales, half-up), `lineAmount(qty)`, `lineTax(tasa, incluyeIgv)` → `{ net, tax, gross }`, `equals`/`lessThan`/`greaterThan`(`OrEqual`), `isZero`/`isNegative`/`isPositive`, `toNumericString()`.
  - Totales (D56): `Money.sumRounded(líneas)` suma importes redondeados por línea; `Money.sumThenRound(líneas)` es el método histórico, solo para comparar.
  - `Quantity` (`quantity.ts`): hasta 3 decimales (más lanza `RangeError`); sin negativos salvo `{ allowNegative: true }`; `of`, `zero`, `plus`, `minus`, `convert(factor)` (half-up a 3 decimales), comparaciones, `toNumericString()`.
  - `shared/schemas/money.ts`: `moneySchema` y `quantitySchema` (zod; aceptan cadena o número y devuelven `Money`/`Quantity`).
  - Dependencias: `big.js`, `@types/big.js`; `vitest` como devDependency provisional hasta unirse con T4. 23 pruebas en `tests/unit/shared/`.
  - Desvío: la rama base no contenía `layers/` ni `shared/` (T1–T3 no integradas); se crearon las carpetas necesarias.

### F1-T13 · Guard global + `defineApiHandler` + permisos

- **Objetivo:** seguridad por defecto (arquitectura §10).
- **Archivos:**
  - `layers/core/server/middleware/guard.ts`;
  - `layers/core/server/shared/http/defineApiHandler.ts`;
  - `layers/core/server/shared/domain/permissions.ts` (matriz §10.1 como datos: `role → permission[]`);
  - `tests/unit/permissions.test.ts`.
- **Guard (`/api/**`):**
  - rechaza con 401 si no hay sesión, salvo una lista blanca explícita:
    - `/api/auth/sign-in` y `/api/auth/sign-out`;
    - `/api/agent/context`, `/api/agent/instructions` y `/api/agent/identification` (usan `requireAgentCredential`, `server/utils/agent.ts:29`);
    - `/api/agent/identification/lookup` y `/api/agent/identification/approve` (públicas por diseño, con límites propios);
  - usa el verificador de F0-T1a y conserva una sola identidad verificada por petición; carga en `event.context` el usuario, el rol (`getUserRole`) y `tenantId = DEFAULT_TENANT_ID`;
  - las rutas actuales conservan sus propias verificaciones; el guard es una capa adicional.
- **`defineApiHandler({ permission, body, query }, fn)`:**
  - exige el permiso;
  - valida con zod;
  - entrega `{ user, tenantId, permissions, uow }`;
  - traduce los errores de dominio a 400/403/404/409 sin exponer mensajes internos.
- **`event.context`:** se tipa con `declare module 'h3'` en `layers/core/server/shared/http/context.d.ts`. Eso reemplaza los 12 `(event.context as any)` de `server/utils/auth.ts`.
- **Terminado cuando:**
  - un test recorre **todas** las rutas de `server/api` y `layers/**/server/api` sin cookie y solo las de la lista blanca no responden 401;
  - el test vive en `tests/integration/guard.test.ts` y corre en CI.
- **Implementación (2026-12-02).**
  - `permissions.ts`: la matriz §10.1 como datos (`ROLE_PERMISSIONS`), `can(role, permission, granted?)` y `effectivePermissions` (rol ∪ concesiones D57, hoy vacías). Un rol desconocido no obtiene nada. `errors.ts`: `DomainError` con `ValidationError` (400), `ForbiddenError` (403), `NotFoundError` (404) y `ConflictError` (409).
  - `guard.ts` (middleware de `layers/core`) usa `requireSession` y `getUserRole` de `server/utils/auth.ts`, así que la identidad verificada es la misma que cachea `event.context` y las rutas no la vuelven a verificar. Carga `user`, `role` y `tenantId = DEFAULT_TENANT_ID`.
  - Lista blanca por **ruta exacta**, sin prefijos (`guardPolicy.ts`): una subruta nueva queda protegida hasta que se agregue a propósito. Se normaliza la consulta, el `/` final y las barras duplicadas; no se decodifica el `%`, de modo que una variante codificada no coincide con ninguna ruta y se rechaza.
  - **Rutas `/api` desconocidas: 401 sin sesión** (no 404), para no revelar qué rutas existen. Con sesión llegan al catch-all y responden 404. Páginas y `_nuxt` no se tocan.
  - Los rechazos del guard llevan `data.source = 'guard'`; así el test distingue el 401 del guard del 401 propio de las rutas de la lista blanca (credencial del conector).
  - `GUARD_ENFORCE=false` solo registra con `console.warn` y deja pasar; por defecto se aplica.
  - `defineApiHandler({ permission, body?, query? }, fn)`: permiso antes de leer el cuerpo, validación con zod (400), errores de dominio a 400/403/404/409 con su mensaje, errores HTTP existentes sin cambios y cualquier otro como 500 genérico (se registra, no se expone). `uow` queda como hueco documentado para F1-T14. Aún no se migra ninguna ruta: `requireRole` sigue vigente.
  - `context.d.ts` tipa `event.context`; `auth.ts` pierde su tipo local `AuthContext` y sus casts, sin cambio de comportamiento.
  - Pruebas: `tests/unit/permissions.test.ts` (67) y `tests/integration/guard.test.ts` (7; recorre las rutas del disco; se omite sin `GUARD_BASE_URL`). Para correrla: `pnpm build`, `PORT=3200 node .output/server/index.mjs` con el `.env` y `GUARD_BASE_URL=http://localhost:3200 pnpm exec vitest run tests/integration/guard.test.ts`.

### F1-T14 · Rol `app_backend` + Drizzle + `UnitOfWork` (D37)

- **Objetivo:** acceso transaccional a Postgres para el código nuevo.
- **Archivos:**
  - **Migración `crear_rol_app_backend`:**
    - `CREATE ROLE app_backend LOGIN NOBYPASSRLS NOINHERIT` (sin contraseña en la migración);
    - `GRANT USAGE ON SCHEMA public`;
    - SELECT, INSERT, UPDATE y DELETE sobre las tablas;
    - EXECUTE sobre las funciones;
    - **política temporal** `app_backend_all … TO app_backend USING (true) WITH CHECK (true)` en cada tabla con RLS. La Fase 2 la reemplaza por la condición de `tenant_id`.
  - `package.json`: `drizzle-orm`, `postgres`, `drizzle-kit` (dev); script `db:schema` = `drizzle-kit pull`.
  - `drizzle.config.ts`.
  - `layers/core/server/shared/infrastructure/db/schema.ts`, generado y **nunca** editado a mano.
  - `layers/core/server/shared/infrastructure/db/client.ts`: crear el cliente de `postgres.js` una vez por instancia, `prepare: false`, TLS en entornos remotos y límite inicial de una conexión por instancia. Medir esperas y conexiones con peticiones concurrentes en staging.
  - `layers/core/server/shared/infrastructure/unitOfWork.ts`.
- **`UnitOfWork.run(ctx, fn)`:**
  - abre una transacción;
  - ejecuta `set_config('app.tenant_id', …, true)` y `set_config('app.user_id', …, true)`;
  - el modo `db` sigue usando el JWT verificado y PostgREST según D46. En el modo Drizzle, los helpers obtienen el usuario de `app.user_id`;
  - confirma o revierte.
- **Conexión:**
  - producción y staging: Supavisor en modo transacción (puerto 6543), usuario `app_backend.<project-ref>`;
  - local: puerto directo 54322;
  - la contraseña se fija **a mano** en cada entorno (`ALTER ROLE app_backend PASSWORD …`) y va solo en `DATABASE_URL` de Vercel.
- **Terminado cuando:**
  - un test de integración ejecuta una transacción que escribe dos filas y falla a la mitad, y no queda ninguna;
  - con una política restrictiva de prueba, `app_backend` carece de `BYPASSRLS`, no es dueño de la tabla y no puede leer la fila excluida. Comprobar el resultado de la consulta bajo ese rol.
- **Implementación (2026-12-02).**
  - Migración `20261202042312_crear_rol_app_backend` (rollback en `supabase/rollbacks/`): rol `LOGIN NOBYPASSRLS NOINHERIT` sin contraseña; DML sobre las tablas y SELECT sobre la vista `product_catalog`; USAGE y SELECT sobre secuencias; EXECUTE sobre las funciones; política temporal `app_backend_all` (`USING true`) en las 39 tablas con RLS que recibe. Quedan fuera `stg_*`, `import_batches` y `whatsapp_sessions` (sin permisos; se borran en F1-T18).
  - Tablas futuras: `ALTER DEFAULT PRIVILEGES FOR ROLE postgres` concede DML, secuencias y funciones, pero **la política no se crea sola**: cada migración que cree una tabla con RLS debe añadir su política `app_backend_all` (o la de `tenant_id` desde la Fase 2).
  - Contraseña por entorno (nunca en Git ni en la migración): `ALTER ROLE app_backend PASSWORD '…';` ejecutado a mano con el usuario `postgres`. Local: `psql postgresql://postgres:postgres@127.0.0.1:54322/postgres` y poner la clave en el `.env` ignorado (`DATABASE_URL=postgresql://app_backend:<clave>@127.0.0.1:54322/postgres`). Staging y producción: SQL editor o `psql` con la clave de administración y la `DATABASE_URL` solo en Vercel, con el pooler en modo transacción (puerto 6543) y usuario `app_backend.<project-ref>`. Se rota repitiendo el `ALTER ROLE` y actualizando Vercel.
  - `drizzle-orm`, `postgres` y `drizzle-kit` (dev). `pnpm db:schema` ejecuta `drizzle-kit pull` y `scripts/db-schema-finish.sh`, que escribe `db/schema.ts` con cabecera de «generado» y apunta las FK a `auth.users` a `authUsers` de `drizzle-orm/supabase` (drizzle-kit no emite el esquema `auth`). `schema.ts` queda excluido de ESLint y no se edita a mano. `drizzle.config.ts` solo sirve para ese comando (D37: sin migraciones de Drizzle).
  - `db/client.ts`: postgres.js creado una vez por instancia y de forma perezosa, `prepare: false`, `max: 1`, TLS salvo hosts locales. `unitOfWork.ts`: `createUnitOfWork(getDb).run(ctx, fn)` con `set_config` local a la transacción. `defineApiHandler` expone `uow.run(fn)` ya ligado al negocio y al usuario de la petición (no conecta hasta que se usa); ninguna ruta existente se migra.
  - Pruebas (se omiten sin `DATABASE_URL`): `tests/integration/unitOfWork.test.ts` (4) y `tests/isolation/appBackendRls.test.ts` (6), con tabla y política de prueba creadas y borradas por la propia prueba. `vitest.config.ts` incluye `tests/isolation` en el proyecto `integration`. Correr con `DATABASE_URL` del `.env` local: `set -a; . ./.env; set +a; pnpm test`.
  - Pendiente: medir esperas y conexiones con peticiones concurrentes en staging antes de subir `max`.

### F1-T15 · Outbox + despacho con `pg_cron` (D23)

- **Archivos:**
  - **Migración `outbox`:** tabla `outbox_events(id, tenant_id, type, payload jsonb, created_at, dispatched_at, attempts, last_error)`, con índice sobre los no despachados; extensiones `pg_cron` y `pg_net`; job cada minuto que hace `net.http_post` a `/api/internal/outbox/dispatch` con un secreto. La URL y el secreto van en `supabase_vault`, que ya está instalado.
  - `layers/core/server/shared/infrastructure/outbox.ts`: `EventPublisher` escribe dentro de la `UnitOfWork`.
  - `layers/core/server/api/internal/outbox/dispatch.post.ts`: en la lista blanca del guard, pero exige el secreto.
  - registro de suscriptores, vacío en esta fase.
- **Pasos:**
  - Despacho inmediato tras el commit, con `event.waitUntil`.
  - El barrido de `pg_cron` hace de respaldo.
  - Persistir entregas por `(event_id, subscriber_id)` con unicidad, intentos, último error y acuse. Reclamar entregas de forma atómica con recuperación de trabajos interrumpidos. Probar dos suscriptores, caída después del primer efecto y reintento sin duplicarlo. Alertar por pendientes cuya antigüedad supere el umbral operativo acordado.
  - Si el preview de Vercel tiene protección de despliegue, usar el token de bypass en staging.
- **Terminado cuando:** un evento confirmado llega a cada suscriptor y, ante reintentos, cada uno aplica sus efectos una sola vez. Un fallo de un suscriptor permite reintentar su entrega sin duplicar las demás. Una transacción revertida no publica eventos.
- **Implementación (2026-12-02).**
  - Migración `20261202043503_outbox` (rollback en `supabase/rollbacks/`): `outbox_events` (con índice parcial de no despachados), `outbox_deliveries`, `outbox_pending_alert(umbral)` y `outbox_trigger_dispatch()`. Ambas tablas con RLS y la política temporal `app_backend_all`. `tenant_id` sin FK hasta la Fase 2.
  - Entregas: una fila por `(event_id, subscriber_id)` (clave primaria), con `attempts`, `last_error`, `claimed_at`, `next_attempt_at` y `acked_at`. El publicador crea las filas en la misma transacción que el evento, según los suscriptores registrados para ese tipo; un evento sin suscriptores nace despachado. `dispatched_at` del evento se marca al acusar la última entrega.
  - Reclamo: `UPDATE … FROM (SELECT … FOR UPDATE SKIP LOCKED)`; un reclamo caduca a los 300 s y otro despachador lo retoma. Cada suscriptor corre en su propia transacción que escribe el efecto y el acuse juntos: si falla, el efecto se revierte; si otro ya acusó, se revierte también. Los efectos fuera de Postgres deben ser idempotentes con `event.id`. Fallo: `last_error` y reintento con retroceso 30 s, 60 s, 2 min… hasta 1 h; no hay descarte, lo atascado salta en la alerta.
  - `outbox.ts`: `EventPublisher.publish(tx, …)`, registro de suscriptores (vacío en producción), `createOutboxDispatcher`, `dispatchPending`, `outboxPendingAlert` y `isValidDispatchSecret` (SHA-256 + `timingSafeEqual`). `defineApiHandler`: si `uow.run` publicó eventos con suscriptores, llama a `event.waitUntil(dispatchPending())` tras el commit.
  - `/api/internal/outbox/dispatch`: 401 sin `x-outbox-secret` o con uno incorrecto (también si `OUTBOX_DISPATCH_SECRET` no está definido). Añadida de forma explícita a `PUBLIC_API_PATHS`; `scripts/security/sweep-api.sh` ahora recorre también `layers/*/server/api` y la cuenta como permitida (90 rutas, 0 abiertas).
  - Secretos por entorno (nunca en Git): `OUTBOX_DISPATCH_SECRET` en `.env` local o Vercel, y el mismo valor y la URL en `supabase_vault`: `select vault.create_secret('<url>/api/internal/outbox/dispatch', 'outbox_dispatch_url'); select vault.create_secret('<secreto>', 'outbox_dispatch_secret');` (rotar con `vault.update_secret`). Local: URL `http://host.docker.internal:3200/api/internal/outbox/dispatch`. Mientras falte alguno, el job no hace nada. Probado de extremo a extremo en local (`pg_net` → ruta, 200).
  - `pg_cron` y `pg_net` están disponibles en la Supabase local; la migración los crea y programa `outbox-dispatch` cada minuto. Si el entorno no los tiene, la migración omite el job con un aviso (créalo a mano al habilitarlas).
  - Alerta: `select * from outbox_pending_alert('5 minutes')` (o `outboxPendingAlert()`) devuelve `late_count`, `oldest_age` y `pending_count`. Umbral propuesto: **5 minutos** (cinco barridos perdidos); cualquier `late_count > 0` debe avisar. Conectarla a Sentry o a un monitor queda para staging.
  - Pruebas: `tests/integration/outbox.test.ts` (9, se omite sin `DATABASE_URL`: dos suscriptores, fallo tras el efecto del primero, reintento sin duplicar, recuperación por caducidad, rollback sin eventos, dos despachadores concurrentes, alerta, job programado) y `tests/unit/outboxSecret.test.ts` (3).
  - Para staging: crear los secretos en el Vault, confirmar que `pg_cron`/`pg_net` están habilitadas, el token de bypass de protección de despliegue en el preview de Vercel (cabecera `x-vercel-protection-bypass` en la URL o el cuerpo del job) y cablear la alerta. No se publicó nada en staging ni producción.

### F1-T16 · Pinia: sesión y módulos

- **Archivos:**
  - `package.json` (`pinia`, `@pinia/nuxt`);
  - `layers/core/app/stores/session.ts` (usuario, rol, permisos, `tenantId`);
  - `layers/core/app/stores/modules.ts` (vacío hasta la Fase 8);
  - `app/middleware/auth.global.ts` y `owner.ts`.
- **Pasos:**
  - Los middlewares llaman hoy a `/api/auth/me` en **cada** navegación. Pasan a cargar el store una vez y a decidir con `session.can(permission)`.
  - `/api/auth/me` (`server/api/auth/me.get.ts`) agrega `permissions` a la respuesta.
  - El menú de `app.vue` se filtra por permisos. Así se resuelve el ítem «Compra Escolar» visible para cajeros (Fase 0, F0-T6).
- **Terminado cuando:** se navega por la app con una sola llamada a `/api/auth/me` por carga, y el menú cambia según el rol.
- **Implementación (2026-12-02).**
  - Nuevos: `stores/session.ts` (`user`, `role`, `permissions`, `tenantId`, `load()`, `can()`, `reset()`), `stores/modules.ts` (vacío hasta la Fase 8: `enabled` e `isEnabled`) y `tests/unit/sessionStore.test.ts` (15 casos con `$fetch` simulado). Dependencias: `pinia`, `@pinia/nuxt` y `vue` (el store importa `vue`; pnpm no lo resuelve sin declararlo). Módulo registrado en `nuxt.config.ts`.
  - `/api/auth/me` devuelve `permissions` (de `effectivePermissions(role)`, sin concesiones por usuario, D57) y `tenantId` (`DEFAULT_TENANT_ID` hasta la Fase 2).
  - `load()` hace una sola petición aunque haya llamadas concurrentes y no vuelve a pedir tras un éxito. Los fallos no se guardan: 401/403 → login; 503 o red → `error.vue` con «Reintentar», que vuelve a pedir. `reset()` se llama al salir y al entrar a `/login` (así un login posterior no reutiliza la sesión anterior).
  - Los middlewares usan `checkAccess(permiso)` (`app/utils/sessionGuard.ts`). `owner` y `owner-or-manager` leen el permiso de `definePageMeta({ permission })` y, si falta, usan `settings.manage` y `purchases.register` respectivamente. Sin el permiso redirigen a `/`, como antes.
  - Permiso por página: `maintenance` → `settings.manage`; `pricing` → `pricing.edit`; `product-profitability`, `executive-profitability` y `financial-summary` → `reports.costs`; `users` → `users.manage`; `stock-ai` → `purchases.register`; `ventas-por-confirmar` → `sales.approve`.
  - Permiso por ítem de menú (sin cambiar lo que ve cada rol): Caja y TPV `sales.register`; Útiles, Combos, Compras, Productos y Proveedores `products.view`; Inventario `inventory.count`; Clientes `customers.edit`; Dashboard sin permiso; Compra Escolar `purchases.register`; Ventas por confirmar `sales.approve`; Rentabilidad, Resumen financiero y Reporte ejecutivo `reports.costs`; Reglas de venta `pricing.edit`; Listas Escolares y Mantenimiento `settings.manage`; Usuarios `users.manage`. Compras y Proveedores siguen visibles para el cajero (solo lectura) y por eso piden `products.view` y no `purchases.register` ni `suppliers.edit`.
  - `useSessionRole` se apoya en el store (`canManage` = `can('products.edit')`, owner y manager) y ya no llama a la API. `sales.vue` deja de pedir `/api/auth/me` y usa `can('sales.manual_discount')`; `app.vue` lee usuario y rol del store y el botón Salir llama a `session.reset()`.
  - Tipos: el store declara `$fetch` en el módulo porque `pnpm typecheck` usa el proyecto servidor de Nuxt, que no trae los auto-imports de la app; así el store queda bajo el chequeo estricto sin incluir el proyecto app. Los middlewares y las páginas siguen en `typecheck:all` (informativo).
  - Observado, fuera de alcance: `/school-lists` no tiene middleware (solo el menú la oculta al encargado); queda para la matriz de rutas de la Fase 2.
  - Pendiente de la integración: comprobar con Playwright una sola llamada a `/api/auth/me` por carga y el menú por rol.

### F1-T17 · Formato común

- **Archivos:**
  - `layers/core/app/utils/format.ts` (`formatMoney`, `formatNumber`, `formatDate` según `tenant_settings`; hasta la Fase 2, PEN y `America/Lima` como constantes);
  - `layers/core/server/shared/domain/num.ts` (`toNumber` para el código actual).
- **Pasos:**
  - Reemplazar las copias locales de formato de dinero en los archivos de `app/pages` y `app/components` que hoy usan (11 con copia local de `formatMoney`/`moneyFormatter`, más los que imprimen dinero con `toFixed(2)`) `formatMoney`, `moneyFormatter` o `toFixed(2)`. Detectados con `grep` en `pages/` y `components/`; entre ellos `sales.vue`, `inventory.vue`, `utiles.vue` y `products.vue`.
  - Reemplazar las 9 copias de `toNumber` en el servidor (`suppliers/quotes/*` ×5, `reports/*-restock`, `school/stock-analysis`, `inventory/infra`, `reports/*`).
- **Terminado cuando:** `grep` no encuentra definiciones locales de esas funciones, y las capturas de Playwright no muestran cambios de formato salvo las unificaciones esperadas (p. ej. `S/ 1,234.50` en todas las páginas).
- **Implementación (2026-12-02).**
  - Nuevos: `layers/core/app/utils/format.ts` (`formatMoney`, `formatNumber`, `formatDate`, `formatDateTime`, `toNumber` de cliente; `es-PE`/`PEN`/`America/Lima` como constantes y opciones por llamada), `layers/core/server/shared/domain/num.ts` (`toNumber`) y pruebas Vitest `tests/unit/format.test.ts` y `tests/unit/num.test.ts` (16 casos).
  - Servidor: 9 copias de `toNumber` reemplazadas (`suppliers/quotes/*` ×5, `reports/sales-restock`, `reports/school-restock`, `inventory/infra`, `reports/infra`) con import relativo. Las 9 eran idénticas (`Number(v)`, no finito → fallback, 0 por defecto), así que se conserva esa semántica; no se parsean comas decimales.
  - Cliente: se borraron `moneyFormatter`/`formatMoney` de `index`, `combos`, `financial-summary`, `product-profitability`, `stock-ai`, `executive-profitability`, `inventory`, `utiles`, `QuotesView` y `SalesSuggestedView`; `formatOrderMoney` (`sales`) y `money` (`ventas-por-confirmar`) usan `formatMoney`. Los `toFixed(2)` de presentación en `sales`, `purchases`, `products`, `utiles` y `pricing` pasan a `formatMoney`. También se retiraron las copias cliente de `toNumber` en `sales`, `purchases` y `combos`.
  - No se tocaron `toFixed` de cálculo ni de payloads (`round2`, `roundMoney`, `Number(x.toFixed(n))`), cantidades ni porcentajes. `ExecutiveCompositionBar` conserva su prop `formatMoney` (recibe la función común).
  - **Cambios visibles:** (1) el símbolo siempre se separa con espacio normal (antes las páginas con `Intl` usaban espacio duro); (2) las pantallas con `S/ {{ x.toFixed(2) }}` ahora agrupan miles (`S/ 1,234.50` en lugar de `S/ 1234.50`) y los importes negativos salen `-S/ 5.00`; (3) `utiles` ya no muestra `NaN` si el valor es nulo (muestra `S/ 0.00`); (4) en el historial de ventas el precio unitario ahora lleva `S/` y separadores.
  - Pendiente de la integración: comparar capturas con Playwright.
- **Integración (2026-12-02).** Con el espacio normal tras `S/`, las tarjetas estrechas de `/financial-summary` partían «S/ 254.00» en dos líneas. `formatMoney` vuelve a usar el espacio duro (U+00A0) que pone `Intl`.
  - Capturas contra F1-T2 (misma base sembrada): productos 0.50 %, ventas 0.39 % y compras 0.15 %, que son las unificaciones esperadas (símbolo y miles en costos y precios). El resto, 0.00 %.
  - La línea base E2E pasa 6/6 y las páginas 2/2.

### F1-T18 · Borrar código muerto (arquitectura §16)

- **Archivos y objetos a borrar:**
  - **Archivos sueltos:**
    - `result.json`;
    - `data/` (23 archivos versionados, sin uso en scripts ni en el servidor);
    - `scripts/repair-uom-fifo.mjs`.
  - **Base de datos:** migración `borrar_tablas_legadas`, con `DROP TABLE` de `stg_productos_import`, `stg_compras_tania_import`, `stg_compras_ayrampo_import`, `import_batches` y `whatsapp_sessions` (y su trigger `trg_update_whatsapp_last_interaction`). **Antes:** `pnpm db:backup`.
- Proteger con el recorrido F1-T0 el reporte `/api/reports/executive-profitability`, su caso de uso y sus componentes `ExecutiveCompositionBar` y `ExecutiveTrendChart`.
- **Se conservan:** `match_products`, `image_cache`, `match_cache`, `analyzeImageCore` y `matchProductsCore`. Los usa `pages/utiles.vue` (lectura de listas por foto) y se reemplazan en la Fase 8.
- **Terminado cuando:** el build, los tests y Playwright pasan, y `pnpm db:reset` aplica limpio.
- **Implementación (2026-12-02).**
  - Se borraron `result.json` y `data/` (23 archivos), que nada usaba según `grep` sobre `app`, `server`, `layers`, `scripts` y `tests`. `scripts/repair-uom-fifo.mjs` ya no existía.
  - La migración `20261202044517_borrar_tablas_legadas` borra 8 tablas y el trigger de WhatsApp con su función:
    - las cuatro tablas que pedía la tarea: `stg_productos_import`, `stg_compras_tania_import`, `stg_compras_ayrampo_import` e `import_batches`;
    - las tres `stg_*hoja2*` de F0-T7b;
    - `whatsapp_sessions`.
  - Antes de borrar se comprobó que ninguna FK, vista ni función las usa. El rollback recrea la estructura vacía; los datos solo se recuperan desde el respaldo D44.
  - El filtro de esas tablas en `drizzle.config.ts` ya no hace falta.
  - Verificación local:
    - el rollback recrea las 8 tablas sin acceso para `anon`, y la migración reaplicada las borra;
    - `supabase db reset --local` aplica limpio con el seed, y `db lint` no da errores;
    - con `DATABASE_URL`: lint 0 errores, typecheck, depcruise y 470 pruebas;
    - build y E2E 11/11, incluido el reporte ejecutivo;
    - `security:sweep`: 90 rutas, 0 abiertas.

## 9. Cierre de la fase (2026-12-02)

**Hecho en desarrollo (ramas integradas en orden por PR):** T0, T1, T2, T3, T4, T5, T6, T11, T12, T13, T14, T15, T16, T17 y T18. Lo que cada tarea hizo está en su bloque «Implementación».

**Estado verificado del conjunto** (rama de T18, que integra todas):
- **Calidad:** lint con 0 errores; typecheck estricto en `layers/` y `shared/`; dependency-cruiser sin violaciones.
- **Pruebas:** 470 en Vitest con base local.
- **E2E:** 11/11 (línea base, páginas, y sesión y menú por rol).
- **Seguridad:** `security:sweep`, 0 rutas abiertas.

**Correcciones al plan descubiertas al ejecutar:**
- `nitro.ignore` debe ser `['modules/**']`, no `['server/modules/**']` (T3).
- El formato de dinero necesita el espacio duro (T17).
- `h3`, `vue` y `@types/node` deben ser dependencias directas para las reglas de capas y el typecheck (T13, T16).
- Los worktrees de agentes viven en `.claude/worktrees/` y todas las herramientas los excluyen.

**Pendiente, por la decisión de trabajar solo en desarrollo:**
- T7 (staging), T9 (Sentry) y T10 (Renovate).
- Preview de Vercel con Node 26 (T1).
- Medir el pooler con concurrencia en staging (T14).
- Secretos del outbox en el Vault de cada entorno, el bypass del preview y conectar la alerta a un monitor (T15).
- Publicar las migraciones de F0 y F1 con respaldo previo (D44).

**Siguiente:** la Fase 2 (multi-negocio) espera la indicación del dueño antes de empezar su validación.

## 5. Cómo verificar

```bash
pnpm install && pnpm lint && pnpm typecheck && pnpm depcruise && pnpm test && pnpm build
```

```bash
pnpm db:reset --empty && pnpm exec playwright test
```

Además, en CI deben estar en verde los jobs `migraciones`, `app` y `e2e`.

## 6. Cómo volver atrás

- Cada tarea es un PR revertible con `git revert`.
- **F1-T1 y F1-T2** (framework) se revierten completas.
- **Migraciones (T14, T15, T18):** con una migración inversa en `supabase/rollbacks/`. El `DROP TABLE` de T18 solo se revierte restaurando desde el respaldo.
- **El guard (T13)** tiene un interruptor de emergencia (`GUARD_ENFORCE=false`) que lo deja en modo «solo registra». Se quita al terminar la fase.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Regresiones visuales por Tailwind 4 | Capturas antes y después de las 21 páginas (F1-T2) |
| `nitro.ignore` y el autoescaneo de `layers/` cargan o ignoran carpetas de más | Pasos 2 y 3 de F1-T3; build y endpoint de prueba |
| El guard bloquea una ruta legítima | Test que recorre todas las rutas + interruptor de emergencia |
| Límite de conexiones del pooler en el plan Free | Modo transacción y `prepare: false`; monitorear en el panel de Supabase |
| `pg_net` no llega al preview de Vercel por la protección de despliegue | Token de bypass en staging; en producción, la ruta pública con secreto |
| Datos personales en Sentry | `sendDefaultPii: false`; no adjuntar cuerpos de petición |
| Mover carpetas rompe ramas abiertas | Requisito P2 |

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-02 | **F1-T18** implementada y **Fase 1 terminada en desarrollo** (sección 9). Se borran 8 tablas legadas, `data/` y `result.json`. |
| 2026-12-02 | **F1-T15** implementada: outbox transaccional con entregas por suscriptor, despachador con reclamo atómico, ruta `/api/internal/outbox/dispatch` con secreto, job `pg_cron` cada minuto y alerta de pendientes. |
| 2026-12-02 | **F1-T11** implementada: `AGENTS.md` ampliado (capas, idioma, estructura, comandos, D37/D38/D44) y `docs/plantillas/` con seis plantillas; probadas con un caso de uso de ejemplo (`pingTenant`) que pasó lint, typecheck, depcruise, test y build sin correcciones de forma y se eliminó después. |
| 2026-12-02 | **F1-T14** implementada: rol `app_backend` (sin bypass, política temporal `app_backend_all`), Drizzle + postgres.js, `UnitOfWork` y `uow` en `defineApiHandler`; pruebas de atomicidad y de aislamiento RLS. |
| 2026-12-02 | **F1-T16** implementada: stores Pinia de sesión y módulos; los middlewares cargan la sesión una vez y deciden con `can(permiso)`; `/api/auth/me` devuelve `permissions` y `tenantId`; el menú se filtra por permisos. Se añade `vue` como dependencia directa. |
| 2026-12-02 | **F1-T13** implementada: guard global con lista blanca exacta, `defineApiHandler`, matriz de permisos y errores de dominio. Las rutas `/api` desconocidas responden 401 sin sesión. |
| 2026-12-02 | **F1-T17** implementada: formato común (`format.ts`, `num.ts`); 9 copias de `toNumber` en el servidor y las copias de dinero del cliente reemplazadas. Conteos corregidos: 9 en el servidor, 11 archivos con copia local en el cliente. |
| 2026-12-02 | **F1-T12** implementada: `Money` y `Quantity` sobre big.js, esquemas zod y 23 pruebas; IGV por línea (D56) frente al método histórico. |
| 2026-12-02 | **F1-T5** implementada: ESLint (bloqueante solo en `layers/`/`shared/`), `vue-tsc` estricto sobre `tsconfig.layers.json`, `dependency-cruiser` con las reglas de capas y los tres pasos en el job `app` de CI; `typecheck:all` informativo. El aviso `css.devSourcemap` viene de `@nuxt/vite-builder` 4.7.1. |
| 2026-12-02 | **F1-T4** implementada: Vitest 5 con `projects` `unit` e `integration`, 327 pruebas antes y después; sin `jiti` ni `@nuxt/test-utils`; `test:agent` queda como alias de `test`. |
| 2026-12-01 | **F1-T3** implementada: `layers/core` con `extends` explícito, `shared/` y `tsconfig.json`. `nitro.ignore` pasa a `['modules/**']`: el `['server/modules/**']` propuesto no excluía nada (verificado con `globby`). |
| 2026-12-02 | **F1-T6** implementada: `supabase/seed.sql` con usuarios, catálogos, 30 productos, compras con lotes FIFO, 10 ventas, pedido, conteo y lista escolar; `db:reset --empty` carga el seed; E2E y CI usan `--no-seed`. |
| 2026-12-01 | **F1-T2** implementada: Tailwind 4.3 + Nuxt UI 4.13 + VueUse, sin rediseño; capturas antes/después sin diferencias relevantes (máx. 2.5 % en `/pricing` por altura de campos). |
| 2026-12-01 | **F1-T1** implementada: Node 26.14.0 + Nuxt 4.7.1, cliente en `app/`; línea base 6/6 y 20 páginas sin errores de consola. El preview de Vercel queda para cuando se publique. |
| 2026-12-01 | **F1-T0** implementada: fixtures sintéticos por RPC, 6 escenarios de Playwright con resultados conocidos, `pnpm e2e` y job `e2e` en CI. |
| 2026-12-01 | **Validación de inicio** (sección 3): P1 dispensado por decisión del dueño (solo desarrollo); T7, T9 y T10 aplazadas; línea base de 327 pruebas; referencias actualizadas; Node 26.14.0 LTS confirmado; orden por etapas con paralelo en la etapa 2. |
| 2026-11-18 | Se adelanta la línea base, se programa la validación de Node 26 LTS y se precisan las garantías del guard, el pool y las entregas de eventos. |
| 2026-11-18 | Consolidación: D47 fija `DEFAULT_TENANT_ID`; D48 resuelve la estructura de Layers con `extends` explícito y la eliminación de `nitro.ignore: ['**/modules/**']`; el helper `requireRole` de F0-T9 se reemplaza por `defineApiHandler({ permission })`, que ya debe evaluar las concesiones por usuario cuando existan (D57, Fase 2); `scripts/db.sh` debe poder apuntar a staging (lo necesita la Fase 2). |
| 2026-11-18 | Documento inicial. **Pendientes para validar al iniciar:**<br>(a) La estructura `layers/modules/*` y `layers/verticals/*` de la arquitectura §13 choca con el autoescaneo de Nuxt 4, que solo registra subcarpetas directas de `layers/`, y con `nitro.ignore: ['**/modules/**']`. Opciones: `extends` explícito por cada módulo, o carpetas planas (`layers/mod-quotes`, `layers/vert-papeleria`). Decisión antes de la Fase 8.<br>(b) La política temporal `app_backend_all` de F1-T14 es amplia a propósito, porque no existe `tenant_id` hasta la Fase 2. |
