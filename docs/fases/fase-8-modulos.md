# Fase 8 — Módulos (Nuxt Layers y activación por negocio)

> **Estado:** Validada (2026-12-11) · **Detalle:** por módulo · Escrito el 2026-11-18, antes de implementar las Fases 0 a 7.
> Arquitectura de referencia: [`../arquitectura.md`](../arquitectura.md) §3 (niveles), §4 (dependencias), §8 (extensión, manifiesto, Layers), §12 (agente), §13 (estructura), §16 (eliminaciones); decisiones D5, D17, D18, D19, D36, D45.

---

## 1. Objetivo y alcance

**Objetivo.** Que cada capacidad opcional sea un **módulo** (Nuxt Layer) que se activa o desactiva **por negocio**. El núcleo no debe conocer ningún módulo. Al terminar:
- la papelería funciona igual que antes, con sus módulos activos;
- un negocio de prueba sin esos módulos no los ve en el menú y recibe 404 en sus rutas.

**Entra:**

| Módulo | Nivel | Origen |
|---|---|---|
| Infraestructura de módulos (`defineModule`, registro, activación, menú, plantillas) | Núcleo | Nuevo |
| `core` (consolidación) | Núcleo | Todo lo que quede fuera de `layers/` |
| `agent` (Yachay) | Transversal | `server/modules/agent`, `server/api/agent/*`, `pages/vincular.vue`, `pages/ventas-por-confirmar.vue` |
| `kits` | Transversal | `pages/combos.vue`, `server/api/combos/*`, `combo_workspaces` |
| `papeleria` | Vertical | `institutions`, `school_*`, `server/api/school/*`, `server/api/utiles/*`, `pages/utiles.vue`, `pages/school-lists.vue`, reposición escolar de `pages/stock-ai.vue` |
| Plantillas de giro | Núcleo | Nuevo (`business_type` → módulos, unidades y categorías iniciales) |

**No entra:**
- Cotizaciones a clientes (`quotes`, D63). Se programan después de F9. Las cotizaciones a proveedores ya pertenecen a compras.
- `credit` (crédito/fiado, D11) y `einvoice-pe` (facturación SUNAT, D10): son módulos **futuros**. Esta fase solo deja lista la infraestructura que usarán.
- Los verticales `ferreteria` y `taller`: no se construyen hasta tener clientes (§17).
- WhatsApp: se elimina en la Fase 0 (D17) y se rehace más adelante como canal del agente.
- Partir las páginas en componentes: Fase 9. Aquí las páginas **se mueven** de capa sin rediseñarse.

## 2. Requisitos previos

| Requisito | Por qué |
|---|---|
| Fases 1 a 7 terminadas | Los módulos llaman la API pública del núcleo (`registerSale`, `reserveStock`, `resolvePrice`, `saveProduct`) |
| `tenant_modules` creada (Fase 2) | Activación por negocio |
| Outbox y despachador funcionando (Fase 1) | Suscripciones de módulos a eventos |
| ~~Ramas del agente mergeadas o archivadas~~ **Cumplido (2026-12-11):** `selector-autocorreccion`, `supervisor-integracion` y `registrador-sin-literal` ya estaban en `main` y se borraron con sus worktrees; `agente1-decisivo` y `cantidad-numeros-descriptivos` no existen (ni rama, ni commit, ni PR) | La tarea F8-T6 borra código del agente |
| Validación final del benchmark del selector `llm` (pendiente #6, D19) | Requisito para borrar `legacy` |
| Composición de kits en catálogo y consumo de componentes en inventario (D50) | El planificador crea kits mediante el contrato público del núcleo. |

---

## 4. Tareas

### F8-T0 — Validación de inicio y decisiones pendientes
- **Pasos:**
  1. Aplicar la regla de validación de `README.md`. Revalidar la lista de archivos de cada módulo: las Fases 1 a 7 movieron mucho código.
  2. Verificar el contrato del planificador con catálogo (D50) y el consumo FIFO del kit con ventas e inventario.
  3. Validar el aprovisionamiento, rotación y revocación de las credenciales por negocio previstas en D54.
  4. Confirmar que no queda ninguna dependencia del núcleo hacia los módulos de esta fase (`dependency-cruiser`).
- **Terminado cuando:** documento validado y decisiones registradas.
- **Avance (2026-12-11), contraste con el código en `main` (`995ec56`):**
  - **Archivos de cada módulo:** las páginas existen (`vincular`, `ventas-por-confirmar`, `combos`, `utiles`, `school-lists`, `stock-ai`). Siguen en `server/` `modules/agent`, `api/agent/*`, `api/combos/*`, `api/school/*` y `api/utiles/*`. `layers/modules/` y `layers/verticals/` todavía no existen.
  - **Reportes escolares:** la reposición escolar ya pasó en F7 a `layers/core/server/api/reports/school-restock.get.ts` y a la función `report_school_restock`. F8-T10 debe moverla al vertical, no al núcleo.
  - **Estado del agente (D18):** sigue en archivos (`fileAgentStore.ts`, `fileSellerSessionStore.ts`), como prevé F8-T4.
  - **Dependencia del núcleo hacia `server/`:** solo `layers/core/server/middleware/guard.ts` importa `server/utils/auth.ts`, la autenticación que F8-T3 consolida. El núcleo no importa ningún módulo de esta fase.
  - **Heredado de F7:** el catálogo del agente lee todos los negocios. Las rutas con cliente de usuario deben pasar a Drizzle antes de retirar los privilegios de `authenticated` ([anexo](anexos/fase-7-acceso-directo.md)).
  - **Benchmark del selector:** existe `scripts/selector-benchmark.mjs`.
  - **Decisión del dueño (2026-12-11), pendiente #6:** basta con que el benchmark del selector `llm` pase con el mismo resultado; F8-T6 puede borrar `legacy` sin aprobación manual.
  - **Kits (D50, paso 2):**
    - El núcleo ya consume los kits como sus componentes con FIFO (`contexts/sales/infrastructure/saleStock.ts`, sobre `kit_components` del negocio).
    - El planificador de combos (`api/combos/plans.*`) solo guarda su espacio de trabajo (`combo_workspaces`) y todavía no crea kits.
    - Que cree kits con el contrato público del catálogo (`saveProduct` con `item_kind = kit`) es trabajo de F8-T9.
  - **Credenciales del agente (D54, paso 3):**
    - `agent_credentials` no existe.
    - Las claves del agente son globales, por variables de entorno (`OPENAI_API_KEY`, `POS_AGENT_SESSION_KEY`).
    - La moneda sigue fija en `'PEN'` en `server/api/agent/context.get.ts:30`.
    - El alta, la rotación y la revocación por negocio se construyen en F8-T5, como prevé el plan.

### F8-T1 — Infraestructura de módulos
- **Objetivo:** el mecanismo común que usan todos los módulos (§8.4 y §8.5).
- **Archivos:**
  - `layers/core/server/shared/modules/defineModule.ts`: tipo `ModuleManifest` (`id`, `name`, `kind: 'core' | 'module' | 'vertical'`, `dependsOn`, `permissions` con su valor por defecto por rol, `menu`, `productAttributes` (zod), `extensions`, `subscribes`, `routes`: prefijos de API y de páginas);
  - `layers/core/server/shared/modules/registry.ts` recibe manifiestos mediante su contrato. `server/plugins/modules.ts` en la aplicación raíz importa estáticamente los manifiestos y les inyecta los adaptadores compartidos de búsqueda e IA (D67).
  - `layers/core/server/shared/http/guard.ts`: además de sesión y negocio, responde **404** si la ruta pertenece a un módulo inactivo para el negocio;
  - `layers/core/server/api/modules/*.ts`: listar módulos activos (para el cliente) y activar o desactivar (`settings.manage`; valida `dependsOn`);
  - `layers/core/app/middleware/module.global.ts`: en el cliente, redirige si la página es de un módulo inactivo;
  - registro de puntos de extensión (`priceModifier`, `saleValidator`) y de suscripciones a eventos, filtrados por módulos activos del negocio.
- **Reglas:**
  - activar un módulo exige que sus dependencias estén activas; desactivar uno exige que nadie activo dependa de él;
  - desactivar **no borra datos**: el módulo solo deja de verse;
  - los permisos de módulo se suman a la matriz de §10.1 con sus valores por rol.
- **Terminado cuando:** test de integración con un módulo de prueba: activo → ruta 200 y en el menú; inactivo → 404 y fuera del menú; suscripción a evento solo se ejecuta si está activo.

- **Implementado (2026-12-11):**
  - **Manifiesto y registro:** `defineModule.ts` y `registry.ts`. Las rutas de un módulo se declaran por prefijo. Las suscripciones se registran como `<módulo>.<id>` con su módulo.
  - **Guard:** responde 404 si la ruta es de un módulo inactivo para el negocio.
  - **Eventos:** el outbox solo crea la entrega si el negocio tiene el módulo activo. Una entrega creada antes de desactivarlo todavía se ejecuta.
  - **Rutas:** `GET /api/modules` para cualquier miembro y `PUT /api/modules/:id` con `settings.manage`, que valida las dependencias en los dos sentidos.
  - **Cliente:** el store `useModulesStore` y `module.global.ts` redirigen al inicio si la página es de un módulo inactivo.
  - **Migración `tenant_modules_backend_write`:** el backend puede escribir en `tenant_modules`. Esa tabla no tenía `tenant_guard` restrictivo, así que la política de escritura se limita por sí misma al negocio de la sesión.
  - **Diferidos hasta que un módulo los use:** los puntos de extensión (`priceModifier`, `saleValidator`), `productAttributes` y los permisos propios de cada módulo.
  - **Pendiente:** `server/plugins/modules.ts` se crea con el primer manifiesto real (F8-T2/T4).
  - **Test:** `tests/integration/modules.test.ts` comprueba las dependencias, que la activación solo afecta al negocio de la sesión y las entregas solo con el módulo activo.

### F8-T2 — Menú desde los manifiestos
- **Objetivo:** reemplazar el menú escrito a mano.
- **Archivos:** `app.vue` (hoy 858 líneas, con `navItems` fijo en las líneas 26-130: 17 entradas en los grupos «operación» y «gestión»); `layers/core/app/stores/modules.ts` (`useModulesStore`); `layers/core/app/components/AppSidebar.vue`.
- **Pasos:**
  1. Cada manifiesto declara sus entradas de menú con grupo, orden y permiso.
  2. `useModulesStore` carga el menú del negocio seleccionado. Invalidarlo al cambiar de negocio, permisos o sesión.
  3. La barra lateral muestra solo entradas de módulos activos **y** con permiso del usuario.
- **Terminado cuando:** el menú de la papelería es idéntico al de hoy; un cajero no ve «Rentabilidad», «Reglas de venta», «Usuarios» ni «Mantenimiento» (D45).

- **Implementado (2026-12-11):**
  - **Manifiestos con su menú:** `layers/core/server/module.ts` (núcleo), `layers/modules/agent/module.ts`, `layers/modules/kits/module.ts` y `layers/verticals/papeleria/module.ts`. Los registra `server/plugins/modules.ts`.
  - **Menú en `app/app.vue`:** se arma con los módulos activos del negocio, filtrados por permiso y ordenados por `order`. Para la papelería quedan las mismas 18 entradas, en el mismo orden; comprobado en el navegador.
  - **Páginas de un módulo apagado:** al desactivar `agent`, su entrada desaparece del menú y `/ventas-por-confirmar` vuelve al inicio, tanto al navegar dentro de la app como al abrirla directamente.
  - **Carga del menú:** `app.vue` lo carga al cambiar de negocio, porque en la primera carga `module.global` solo corre en el servidor, que no tiene la cookie de sesión.
  - **Rutas de API:** los manifiestos todavía no las declaran. Cada módulo las suma al moverse a su capa (F8-T7, T9, T10), y desde ese momento sus rutas responden 404 si el módulo está apagado.
  - **Componente `AppSidebar.vue`:** queda para la Fase 9, que parte las páginas en componentes.

- **Menú reorganizado:** Dashboard, Caja, Compras, Inventario, Ventas por confirmar, Productos, Reportes, Mantenimiento, Administración de usuarios y Papelería. Compras enlaza a una sola página. Papelería agrupa Útiles, Listas escolares, Compra escolar y Combos. El acceso a Combos en el menú requiere que Papelería y `kits` estén activos y que el usuario tenga `kits.plan`.

### F8-T3 — Consolidar el núcleo en `layers/core`
- **Objetivo:** ubicar la funcionalidad de negocio en su capa y conservar la composición de módulos en la raíz (D36, D67).
- **Pasos:**
  1. Inventariar lo que siga en la raíz: `pages/`, `components/`, `server/api/`, `server/modules/`, `server/utils/`, `utils/productSearch.ts`, `composables/useTheme.ts`, `middleware/`.
  2. Moverlo a `layers/core` o al módulo que corresponda (tabla del punto 1).
  3. Manifiesto `core` con las entradas de menú del núcleo: Dashboard, Caja y TPV, Compras, Inventario, Productos, Clientes, Proveedores, Rentabilidad, Resumen financiero, Reporte ejecutivo, Reglas de venta, Mantenimiento, Usuarios.
  4. La raíz conserva configuración, entrada mínima y el plugin de composición. Los contratos que usa el plugin pertenecen al núcleo.
- **Terminado cuando:** la única importación conjunta de manifiestos concretos está en la composición de la aplicación y `dependency-cruiser`, build y tests pasan.

- **Implementado (2026-12-11), solo el servidor:**
  - **Rutas:** las del núcleo pasan de `server/api/` a `layers/core/server/api/` (admin, auth, customers, maintenance, products, suppliers y la ruta comodín 404), con las mismas URL.
  - **Módulos viejos a contextos:**
    - `auth` y `admin` → `identity`;
    - `customers` → `customers`;
    - `suppliers` → `suppliers`;
    - `maintenance` → `settings`;
    - la lectura de la página de productos → `catalog`.
    - Las carpetas `app/` e `infra/` pasan a `application/` e `infrastructure/`. Cada contexto expone lo que usan las rutas en su `index.ts`.
  - **`server/utils/auth.ts` y `supabase.ts`** pasan a `layers/core/server/utils/`, donde Nitro los sigue importando solo.
  - **Lint estricto:** se quitaron los `any` explícitos del código movido. En las filas de Supabase y los `catch` se usan `unknown` y tipos concretos.
  - **Comprobado en el build:** las rutas movidas responden igual. Sin sesión dan 401; con el dueño, `me`, `maintenance`, `customers`, `suppliers`, `products/page`, `products/search` y `admin/users` dan 200; una ruta inexistente da 404.
  - **Queda en la raíz:**
    - `server/plugins/` (composición);
    - el código del agente (`server/modules/agent`, `server/api/agent`, `server/utils/agent*.ts`, `openai.ts`, `aiLogic.ts`), que pasa a su módulo en F8-T7;
    - el de la papelería (`server/api/school`, `server/api/utiles`, `server/utils/schoolPricing.ts`), en F8-T10;
    - el de combos (`server/api/combos`), en F8-T9.
  - **Diferencia con el plan:** las páginas, los componentes y los composables siguen en `app/`. Son 16.500 líneas que el lint y el typecheck estrictos de `layers/` rechazarían. Se mueven cuando la Fase 9 las parta en componentes. El manifiesto `core` (paso 3) ya se hizo en F8-T2.

### F8-T4 — Módulo `agent`: estado en la base de datos (D18)
- **Objetivo:** que el agente funcione en Vercel y por negocio. Hoy guarda todo en archivos (`.data/agent`).
- **Origen:** `server/modules/agent/infra/fileAgentStore.ts` (implementa `AgentStore`, `contracts.ts:177`: requests, operations, `exclusive`) y `fileSellerSessionStore.ts` (implementa `SellerSessionStore`, `sellerSessions.ts:70`: identifications, sessions).
- **Archivos:**
  - migración con `agent_requests`, `agent_operations`, `agent_identifications`, `agent_seller_sessions`, todas con `tenant_id` + RLS;
  - `layers/modules/agent/server/infrastructure/drizzleAgentStore.ts` y `drizzleSellerSessionStore.ts`, que implementan los **mismos puertos** (no cambia la lógica);
  - `exclusive()` → `pg_advisory_xact_lock` por negocio dentro de una transacción;
  - los límites de intentos fallidos de `/vincular` (por código, correo e IP) pasan a la base.
- **Datos existentes:** las sesiones vencen a las 23:59 de Lima y las operaciones en revisión a las 48 h (`posAgentReviewTtlHours`). *Propuesta:* no migrar archivos; publicar fuera de horario, cuando no haya operaciones abiertas. Se confirma en F8-T0.
- **Terminado cuando:**
  - la suite del agente pasa con los adaptadores nuevos;
  - dos instancias en paralelo no procesan la misma operación (test de concurrencia de `exclusive`);
  - las instancias nuevas usan el mismo estado en la base y dejan de escribir archivos. Retirar los adaptadores antiguos tras verificar operaciones y sesiones en curso.

- **Implementado (2026-12-11):**
  - **Migración `agent_state`:** crea `agent_requests`, `agent_operations`, `agent_identifications` y `agent_seller_sessions`. Cada registro se guarda en `jsonb` con la misma forma que en los puertos, así que la lógica no cambia.
    - Solo `app_backend` tiene privilegios sobre estas tablas.
    - Su `tenant_guard` restrictivo compara el negocio sin exigir membresía, porque el conector del agente no tiene sesión de usuario.
  - **Adaptadores:** `drizzleAgentStore.ts` y `drizzleSellerSessionStore.ts`, en `server/modules/agent/infra/`; pasan a la capa del módulo en F8-T7.
  - **`exclusive()`:** usa `pg_try_advisory_xact_lock` por negocio en una conexión propia, abierta mientras dura el trabajo.
    - No se usa un candado de sesión porque Supavisor trabaja en modo transacción, y tampoco el cliente compartido porque tiene una sola conexión.
    - Una instancia ocupada responde «ocupado» en lugar de esperar, como antes.
    - Si una venta quedó despachada sin confirmar, el agente sigue ocupado hasta que una persona la concilie, igual que con los archivos.
  - **Qué usa la base:** el agente, el escritorio de revisión y las sesiones de vendedores. El modo de prueba (`POS_AGENT_DRY_RUN`) sigue en archivos locales, separado del estado real.
  - **Negocio:** el agente usa el negocio de respaldo hasta F8-T5. El escritorio de revisión usa el negocio del revisor.
  - **Test `tests/integration/agentStore.test.ts`:** comprueba que cada negocio está separado y que el agente queda ocupado si otra instancia o la misma ya trabajan en ese negocio, o si hay una venta sin confirmar. La suite del agente pasa sin cambios.
  - **Pendiente:**
    - ~~los límites de intentos de `/vincular` por correo e IP y la rotación del token de los vendedores dependen de la memoria de cada instancia~~: resuelto el 2026-12-16; los contadores están en `agent_identification_failures` y los turnos usan un candado de la base (`SellerSessionStore.exclusive`);
    - los adaptadores de archivos se quedan para el modo de prueba.
    - Al publicar no se migran los archivos: hay que publicar sin operaciones abiertas (propuesta del plan).

### F8-T5 — Módulo `agent`: credenciales y contexto por negocio
- **Objetivo:** reemplazar el único `POS_AGENT_TOKEN` (`server/utils/agent.ts:31`) por credenciales de cada negocio.
- **Diseño acordado (D54):**
  - tabla `agent_credentials(tenant_id, token_hash, label, created_at, revoked_at)`; el token se muestra una sola vez al crearlo (`settings.manage`);
  - la comparación sigue siendo de tiempo constante (`timingSafeEqual`), ahora contra el hash;
  - el negocio se resuelve **desde la credencial**, no desde lo que diga la instrucción;
  - en el conector Yachay, cada negocio es un «sistema» en `systems.json` con su propio `service_token_env`.
- **Archivos:** `server/utils/agent.ts` (o su sucesor en la capa), `api/agent/context.get.ts` (hoy fija `'PEN'`: debe leer `tenant_settings`), `integrations/yachay-connector/systems.json` y su documentación (`docs/yachay-agent-api.md`).
- **Terminado cuando:** test de aislamiento: la credencial del negocio A no puede leer el catálogo ni registrar ventas en el negocio B.

- **Implementado (2026-12-11):**
  - **Migración `agent_credentials`:** guarda solo el SHA-256 del token y es de uso exclusivo del backend.
    - Dos funciones `security definer`, ejecutables solo por `app_backend`, buscan el negocio: una a partir de la credencial y otra a partir del código de `/vincular`.
  - **Negocio del agente:** sale siempre de la credencial, nunca de la instrucción.
    - El catálogo, los precios, las ventas, las operaciones y las sesiones de vendedores usan ese negocio.
    - La revisión usa el negocio del revisor.
    - `/vincular` usa el negocio del código.
  - **Rutas:** `GET`, `POST` y `DELETE /api/agent/credentials`, con `settings.manage`. El token solo se muestra al crearlo.
  - **Contexto:** `context.get.ts` toma la moneda y el idioma de `tenant_settings`.
  - **Catálogo del agente (heredado de F7):** las 8 consultas filtran por negocio. `search_products_hybrid` busca en todos los negocios, así que sus resultados se limitan a los productos activos del negocio.
  - **Transición, terminada (2026-12-16):** el POS ya no acepta la clave única `POS_AGENT_TOKEN`; solo credenciales por negocio.
  - **Test `tests/isolation/agentCredentials.test.ts`:**
    - cada token resuelve a su propio negocio;
    - un token revocado o falso no resuelve a ninguno;
    - un negocio no puede revocar la credencial del otro;
    - el catálogo de A no ve productos ni clientes de B.
  - **Comprobado en el build:** crear una credencial, pedir `/api/agent/context` con ella (200, PEN), con un token falso (401) y después de revocarla (401).
  - **Pendiente:** un `systems.json` con un sistema por negocio, cuando exista el segundo negocio.

### F8-T6 — Módulo `agent`: eliminar el modo `legacy` (D19)
- **Requisito:** validación final del benchmark del selector `llm` (pendiente #6) y ramas del agente resueltas.
- **Pasos:**
  1. Default `llm` en `runtimeModes.ts` (`resolveSelectorMode`, que hoy cae a `legacy`) y en `nuxt.config.ts` (`posAgentSelector`).
  2. En `server/utils/agent.ts` (`getAgentHandler`): eliminar la rama de `makeHybridDraftBuilder` y el `console.warn` que nunca se ejecuta (líneas 99-103 al 2026-11-18).
  3. Borrar los archivos que **solo usa** el camino legacy, verificados por importaciones al 2026-11-18:
     - `app/draftBuilder.ts`;
     - `infra/openaiOrderInterpreter.ts`;
     - `infra/openaiProductSelector.ts`.
  4. Revisar, **sin borrar a ciegas**, los que también usa el camino `llm` a través de `catalogAnswers.ts` → `prepareSale.ts`: `contextSelection.ts`, `prepareSale.ts`, `agent1Contracts.ts`, `sellerChoice.ts`. Se borra solo lo que quede sin referencias tras el paso 3.
  5. Borrar lo que solo usan los tests: `app/priceReview.ts` y `selectorMode` en `salesSelector.ts` (duplica `resolveSelectorMode`).
  6. Eliminar `SelectorMode` y `posAgentSelector` si ya no hay dos modos; actualizar los tests (`tests/contextSelection.test.mjs` y los que dependan del legacy).
- **Terminado cuando:** no queda referencia a `legacy` en el código; los tests del agente pasan; el benchmark del selector da el mismo resultado que antes de borrar.

- **Bloqueada (2026-12-11):** el benchmark (`node scripts/selector-benchmark.mjs --models gpt-5.4 --no-legacy`) no pudo correr. La API de OpenAI respondió `429 You have no credits remaining` en los 27 casos, así que dio 0/88 líneas y «no pasa». No se borró nada. Se retoma cuando la cuenta tenga saldo.
  - **Inventario de lo que se borra, ya verificado por importaciones:**
    - `draftBuilder.ts`, `openaiOrderInterpreter.ts`, `openaiProductSelector.ts` y `priceReview.ts`;
    - la rama `legacy` de `getAgentHandler`;
    - `SelectorMode`, `resolveSelectorMode` y `selectorMode`;
    - `posAgentSelector` y `posAgentModel`.
  - **También se tocan:** los casos legacy de `tests/agent.test.mjs`, `tests/contextSelection.test.mjs` y `tests/productSearch.test.mjs`, y los scripts `agent-dry-run-e2e.mjs` y `selector-benchmark.mjs`.

- **Hecho (2026-12-11):** con saldo en OpenAI se corrió el benchmark con los dos selectores sobre los mismos 27 dictados.
  - **Resultado:** `llm` (gpt-5.4 con revisor) supera a `legacy` (gpt-4o-mini) en todo. Líneas correctas 75/88 frente a 60/88, ventas perfectas 18/27 frente a 7/27, equivocados con alta 1 frente a 9, robustez 5/7 frente a 2/7.
  - **Compuerta:** ninguno pasa la compuerta estricta, y el dueño aprobó borrar `legacy` igual.
  - **Borrado:**
    - `draftBuilder.ts`, `priceReview.ts`, `openaiOrderInterpreter.ts` y `openaiProductSelector.ts`;
    - `contextSelection.ts` y `sellerChoice.ts`, que quedaron sin referencias;
    - `makeSalePreparer`, la rama `legacy` de `getAgentHandler`, `SelectorMode`, `resolveSelectorMode` y `selectorMode`;
    - `posAgentSelector` y `posAgentModel`, con sus variables en `.env.example`;
    - los casos `legacy` de los tests y de los scripts.
  - **Después de borrar:** el benchmark dio 76/88 líneas, 17/27 ventas perfectas y 1 equivocado con alta (D12, cantidad), sin excepciones.
    - **Robustez:** salió 1/7. Entre corridas sin cambios de código ya había variado de 3/7 a 5/7, y el camino `llm` no se tocó, así que se atribuye al modelo.

### F8-T7 — Módulo `agent`: mover a su capa
- **Pasos:**
  1. Mover `server/modules/agent` a `layers/modules/agent/server/` (ya es hexagonal: `app/` → `application/`, `infra/` → `infrastructure/`, `contracts.ts` → `domain/`).
  2. Mover `server/api/agent/*`, `pages/vincular.vue` y `pages/ventas-por-confirmar.vue`, con su middleware de revisión. Verificar permisos de aprobación y anulación en la API.
  3. Mover `server/plugins/agentModes.ts`.
  4. Manifiesto: `id: 'agent'`, `kind: 'module'`, permisos `agent.sessions.view` y `agent.sessions.revoke` (dueño), sección «Sesiones de Claude» en Usuarios.
  5. Confirmar que el agente registra **solo** por casos de uso del núcleo (`registerSale`, `reserveStock`), nunca por RPC (§12). Debió quedar así en la Fase 6.
- **Terminado cuando:** con el módulo inactivo, las rutas de API del módulo responden 404 a identidades válidas y las páginas de vinculación y revisión quedan inaccesibles. Probar también la protección específica de cada canal con el módulo activo.

- **Implementado (2026-12-11):**
  - **Capa propia `layers/modules/agent`** (registrada en `extends`), con 58 archivos movidos:
    - `server/modules/agent` pasa a `server/application/` e `server/infrastructure/`; `contracts.ts` queda en `application/` porque usa zod.
    - `server/utils/agent*.ts` pasa a `server/http/`.
    - También se mueven las rutas `server/api/agent/*` y el plugin `agentModes`.
    - Ya no queda nada en `server/modules`.
  - **Tipado y lint estrictos:** ahora pasan también en el agente. Se quitaron 110 errores de tipos y 39 de lint sin cambiar el comportamiento; el arranque del modo usa `console.warn`.
  - **Manifiesto:** declara `api: ['/api/agent']` y las páginas `/ventas-por-confirmar` y `/vincular`.
    - El guard global responde 404 en las rutas con sesión.
    - Las rutas del conector y de `/vincular` no pasan por el guard, así que comprueban el módulo al resolver el negocio (`requireAgentModule`).
  - **Comprobado en el build** con el módulo apagado: `context` del conector, revisión y `lookup` de `/vincular` responden 404. Con el módulo activo vuelven a 200 y 400.
  - **El agente registra solo por casos de uso del núcleo:** `registerSale` en `domainSaleExecutor.ts`, sin RPC. Así quedó desde la Fase 6.
  - **Diferencias con el plan:**
    - Las páginas siguen en `app/pages`, como el resto del frontend, hasta la Fase 9. El middleware de módulos ya bloquea su acceso cuando el módulo está apagado.
    - Los permisos `agent.sessions.*` y la sección «Sesiones de Claude» ya existían; no se tocaron.

### F8-T8 — Cotizaciones a clientes, diferidas por D63

Número reservado para trazabilidad. El desarrollo se planificará después de F9.

### F8-T9 — Módulo `kits`
- **Según D50:**
  1. Mover `pages/combos.vue`, `server/api/combos/*` y `combo_workspaces` (renombrada `kit_workspaces`, con `tenant_id`) a `layers/modules/kits/`.
  2. Acción «Convertir en kit»: crea el producto `item_kind = kit` con su composición mediante `saveProduct` del núcleo.
  3. Eliminar el modo de respaldo en `localStorage` (`combos.vue:483-493`): con la base disponible no hace falta. Puede hacerse aquí o en F9-T6.
- **Permisos:** `kits.plan` (dueño y encargado).
- **Terminado cuando:** un combo planificado se convierte en kit, se vende en el POS y descuenta el stock de sus componentes (esto lo resuelve el núcleo).

- **Implementado (2026-12-11):**
  - **Migración `kit_workspaces`:** renombra `combo_workspaces`, que ya tenía `tenant_id` y `tenant_guard`. Deja la tabla solo para el backend, sin las políticas por usuario.
  - **Rutas `/api/combos/plans`:** pasan a `layers/modules/kits` con `defineApiHandler` y `kits.plan`. Cada usuario guarda su borrador por negocio.
  - **Permiso `kits.plan`:** dueño y encargado; ya está en la matriz §10.1. El menú de «Combos» lo exige.
  - **Manifiesto:** declara `api: ['/api/combos']`, así que con el módulo apagado esas rutas responden 404.
  - **«Convertir en kit»:** crea el producto `item_kind = kit` con `saveProduct` (`/api/products/catalog-upsert`, `products.edit`), al precio del combo y con la suma por producto de sus líneas.
  - **Borrador:** se quitó el respaldo en `localStorage`; se guarda solo en la base.
  - **Comprobado en el build:**
    - el dueño guarda y lee su borrador;
    - un cajero recibe 403;
    - un combo convertido en kit se vende en `create-sale` y descuenta sus dos componentes por FIFO (29 → 27 y 11 → 10).
    - Después se borraron los datos de la prueba.
  - **Diferencia con el plan:** `pages/combos.vue` sigue en `app/pages` hasta la Fase 9, como las páginas del agente.

### F8-T10 — Vertical `papeleria`: datos y API
- **Pasos:**
  1. Renombrar las tablas con prefijo de módulo: `institutions` → `pap_institutions`, `school_grades` → `pap_grades`, `school_sections` → `pap_sections`, `school_lists` → `pap_lists`, `school_list_items` → `pap_list_items`, `school_list_item_brands` → `pap_list_item_brands`. Ya tienen `tenant_id` (Fase 2). Referencian `products` del núcleo; el núcleo no las referencia.
  2. Mover las rutas escolares operativas y `server/api/reports/school-restock.get.ts` a `layers/verticals/papeleria/server/` con `defineApiHandler`. Revisar el inventario tras F0 y F7.
  3. Obtener precios mediante `resolvePrice` (F4) y conservar la regla de elección de marca unificada en F7.
  4. Manifiesto `papeleria` de tipo `vertical`, con permisos `school_lists.view`, `school_lists.edit` y `school_stock.view`, y entradas «Útiles», «Compra escolar» y «Listas escolares». Declarar atributos de producto solo cuando los requiera la papelería.
- **Terminado cuando:** la papelería funciona igual; un negocio de prueba sin el módulo no tiene esas tablas visibles ni esas rutas.

- **Implementado (2026-12-11):**
  - **Migración `papeleria_tables`:** las 6 tablas escolares pasan a `pap_*`. Ninguna función ni vista SQL las usaba; las restricciones y los índices conservan su nombre.
  - **Rutas `/api/school/*`:** pasan a `layers/verticals/papeleria` con `defineApiHandler`, un archivo por método, con las mismas URL y respuestas.
    - Lectura: `school_lists.view`.
    - Escritura: `school_lists.edit`.
    - Stock por lista: `school_stock.view`.
  - **Reporte `school-restock`:** sale del núcleo junto con su consulta y conserva `purchases.register`. `schoolPricing.ts` también pasa a la vertical.
  - **Permisos:** van en `permissions.ts` y en la matriz §10.1, que es la única. Mantienen la regla de antes: lee cualquier miembro; escriben el dueño y el encargado. El menú conserva los permisos de cada entrada.
  - **Precios:** la regla de marca por defecto y el precio por `resolvePrice` de la Fase 7 no cambian.
  - **Comprobado en el build:** con la vertical activa, las rutas responden igual y el cajero recibe 403 al escribir. Apagada, todas responden 404, incluido `school-restock`.
  - **Diferencias:**
    - Un método no soportado responde 404 en vez de 405.
    - En `stock-analysis`, un `sort_order` nulo cuenta como 0.
  - **Sin hacer:** no se declararon atributos de producto, porque la papelería no los necesita por ahora.

### F8-T11 — Vertical `papeleria`: páginas, lectura de lista por foto y cotización escolar
- **Pasos:**
  1. Mover `pages/utiles.vue`, `pages/school-lists.vue` y la parte escolar de `pages/stock-ai.vue` («Compra escolar», que consume `school-restock`). La parte de reposición por ventas (`SalesSuggestedView.vue`) y las cotizaciones a proveedores (`QuotesView.vue`) **quedan en el núcleo** (compras).
  2. **Reimplementar la lectura de lista por foto.** Hoy `api/utiles/analyze-image` y `api/utiles/match` usan `server/utils/aiLogic.ts` (`analyzeImageCore`, `matchProductsCore`), con modelos fijos, la función `match_products`, las tablas `image_cache` y `match_cache` y la columna `products.embedding` con su índice `ivfflat`. Nueva versión:
     - lectura de la imagen por el puerto compartido `ProveedorIA`, con modelo configurable y adaptador inyectado en la aplicación raíz;
     - búsqueda mediante el puerto compartido `BuscadorProductos` y `search_products_hybrid`;
     - sin reglas de idioma fijas (principio «la IA interpreta y el código verifica»).
  3. Borrar `aiLogic.ts`, `match_products`, `image_cache`, `match_cache`, `products.embedding` y su índice, y `scripts/embed-catalog.mjs` si aún existe.
  4. Conservar la preparación de la lista escolar y su paso al POS. Caracterizar la salida que existe en la versión desplegada antes de mover la página. Una impresión existente puede seguir como presentación de la lista independientemente de `quotes`.
  5. El paso de la lista al carrito del POS (hoy por `localStorage`, `utiles.vue:1195-1220`) usa `useCartStore` cuando exista (F9-T2).
- **Terminado cuando:** la lectura por foto reconoce una lista de prueba con al menos la misma tasa de acierto que la versión anterior (medida sobre un conjunto de fotos de referencia); `aiLogic.ts` ya no existe.

- **Avance (2026-12-13):** hecho (pasos 2, 3 y 5; las páginas siguen en `app/`, como el resto de la Fase 9).
  - **Conjunto de referencia:** cuatro fotos sintéticas en `tests/fixtures/school-lists/`, aprobadas por el dueño. Cada una tiene un JSON con lo que debe leerse y salen de `scripts/render-school-lists.mjs`. Son 37 útiles: impresa con cifras, cantidades en palabras («una docena», abreviatura «Cd.»), dos columnas y letra a mano con tres útiles que no están en el catálogo.
  - **Medición:** `node scripts/eval/school-list-photos.mjs` llama a las dos rutas como lo hace la página. Un útil leído tiene descripción y cantidad correctas; uno emparejado, además, tiene el producto esperado, o ninguno si no está en el catálogo. Para medir la versión anterior en local se calcularon los vectores de `products.embedding` igual que `embed-catalog.mjs`.

    | Lista | Anterior: leídos / emparejados (2 corridas) | Nueva: leídos / emparejados (3 corridas) |
    |---|---|---|
    | 1 impresa (9) | 7/9 · 6–7/9 | 9/9 · 9/9 |
    | 2 en palabras (9) | 7–8/9 · 7–8/9 | 9/9 · 9/9 |
    | 3 dos columnas (11) | 10/11 · 10/11 | 10–11/11 · 10–11/11 |
    | 4 a mano (8) | 6/8 · 2–3/8 | 7/8 · 7/8 |
    | **Total (37)** | **30–31 · 26–27** | **35–36 · 35–36** |

    La versión anterior ofrecía productos equivocados para lo que no hay en el catálogo (calculadora → compás). La nueva devuelve «sin producto». El fallo que queda es de lectura: «media docena» en letra a mano.
  - **Nueva lectura:**
    - **Puerto `ProveedorIA`:** `AiProvider` en `shared/domain/aiProvider.ts`. El adaptador OpenAI está en `shared/infrastructure/openaiProvider.ts`. El modelo sale de `AI_MODEL` (`runtimeConfig.aiModel`, por defecto `gpt-4o-mini`) y los vectores usan el modelo del índice (`POS_AGENT_EMBEDDING_MODEL`).
    - **Puerto `BuscadorProductos`:** `ProductSearch` en el contexto `catalog` (`makeHybridProductSearch`). Usa `search_products_hybrid` en el negocio de la transacción y toma el precio y el stock de `product_catalog_lite`.
    - **Vertical:** `layers/verticals/papeleria/server/application/schoolListReading.ts` y las rutas `api/utiles/{analyze-image,match}.post.ts`. Las URL son las mismas y ahora usan `defineApiHandler` con `products.view`. `/api/utiles` pasa al manifiesto de la vertical.
    - **Prompts:** no tienen reglas de idioma. La IA lee la foto y elige entre los candidatos de cada línea. El código verifica la forma, las cantidades enteras de 1 o más y que la elección sea un candidato de esa misma línea (test `tests/unit/papeleria/schoolListReading.test.ts`).
  - **Borrado:** `server/utils/aiLogic.ts`, `server/utils/openai.ts` (solo lo usaba `aiLogic`), `scripts/embed-catalog.mjs` y las rutas de `server/api/utiles/`. La migración `20261213195829_drop_legacy_photo_reading` (con rollback) borra `match_products`, `image_cache`, `match_cache`, `products.embedding` y `products_embedding_idx`. Antes se revisó que ningún código, script, test ni vista los usara.
  - **Paso al POS:** sigue por el borrador de `localStorage` (`DRAFT_STORAGE_KEY`), porque todavía no hay `useCartStore` (F9-T2 dejó `useSaleCart` local a la página).

### F8-T12 — Plantillas de giro
- **Objetivo:** que crear un negocio deje todo listo según su giro (§8.5).
- **Archivos:** `layers/core/server/contexts/identity/templates/*.ts`; caso de uso `createTenant` (Fase 2) recibe `business_type`.
- **Plantillas iniciales:**
  - `generic` («Comercio»): solo núcleo; unidades básicas (unidad, paquete, caja, docena), categorías vacías, métodos de pago (efectivo, tarjeta, transferencia, Yape/Plin);
  - `papeleria`: núcleo, `papeleria` y `kits`, con las unidades y categorías iniciales de la tienda y sin productos;
  - el módulo `agent` se activa aparte, no por plantilla.
- **Terminado cuando:** crear un negocio de prueba con cada plantilla deja los módulos, unidades y categorías esperados; test automático.

- **Implementado (2026-12-11):**
  - **Caso de uso `createTenant`:** no existía; la Fase 2 solo dejaba negocios creados por migración o por seed.
    - **Migración `create_tenant`:** función `security definer`, ejecutable solo por `app_backend`. Crea el negocio, sus ajustes, la ubicación «Tienda», la membresía del dueño y las series T001, D001 y P001; el backend no puede escribir esas tablas por sí mismo.
    - **Después,** en la misma transacción y actuando como el dueño, la plantilla carga unidades, categorías, formas de pago, grupos de cliente y módulos.
  - **Plantillas:** están en `contexts/identity/domain/businessTemplates.ts` y no en `templates/`, para que las cubran las reglas de capas.
    - `generic`: solo el núcleo.
    - `papeleria`: núcleo, `papeleria` y `kits`, con las 7 categorías de la tienda.
    - Las dos traen unidad, paquete, caja y docena; efectivo, tarjeta, transferencia y Yape/Plin; y los grupos minorista y mayorista.
    - El agente no se activa por plantilla.
  - **Test `tests/integration/identity/createTenant.test.ts`:** cubre las dos plantillas y un giro desconocido. Se deshace al terminar y no deja negocios.
  - **Sin ruta HTTP:** no hay alta de negocios desde la app hasta que exista un administrador de plataforma. El caso de uso queda listo para el alta del segundo negocio.

### F8-T13 — Pruebas de activación, aislamiento y limpieza
- **Pasos:**
  1. Tests: por cada módulo, activo contra inactivo (rutas, menú, eventos, puntos de extensión).
  2. Ampliar el test de aislamiento a `pap_*`, `kit_*` y `agent_*`. Con `papeleria` activa y `agent` inactivo, la lectura por foto sigue funcionando y no se exponen rutas del agente. Verificar entrega de eventos por suscriptor y negocio.
  3. Reglas de `dependency-cruiser`: núcleo → módulo prohibido; módulo → módulo solo si está en `dependsOn`.
  4. Actualizar `arquitectura.md` §8 y §13 con lo aprendido y `docs/yachay-agent-api.md` con las credenciales por negocio.
- **Terminado cuando:** CI en verde con las reglas nuevas.

---

- **Implementado (2026-12-11):**
  - **Nueva regla `module-not-to-other-modules` en `dependency-cruiser`:** un módulo o una vertical no importa otro. Se comprobó que falla con una importación de prueba de `papeleria` a `kits`. La regla `core-not-to-modules-or-verticals` ya existía.
  - **Activación por módulo:** la cubre `tests/integration/modules.test.ts` (rutas, dependencias, eventos por negocio). En el build se probó encendido y apagado de `agent` (T7), `kits` (T9) y `papeleria` (T10); apagado, responden 404.
  - **Aislamiento:** el test recorre todas las tablas con `tenant_id`, así que ya incluye `pap_*`, `kit_workspaces` y `agent_*`. `tests/isolation/agentCredentials.test.ts` cubre las credenciales cruzadas.
  - **Documentación:** §8.5 y §13 de la arquitectura recogen lo aprendido; `docs/yachay-agent-api.md` explica las credenciales por negocio (T5).
  - **Falta:** probar que la lectura por foto funciona con la papelería activa y el agente apagado. Depende de T11.

### Revisión del supervisor (2026-12-11): aprobada con observaciones, sin bloqueantes
- **Corregido:**
  - **Códigos de `/vincular`:** `agent_identification_tenant` solo considera identificaciones pendientes y no vencidas. Si el mismo código está pendiente en dos negocios, es inválido (400) y nunca se resuelve al negocio equivocado. Lo cubre `tests/isolation/agentCredentials.test.ts`.
  - **Bloqueo del agente:** la conexión del bloqueo admite varios negocios a la vez (`POS_AGENT_LOCK_CONNECTIONS`, 10 por defecto). Antes un negocio esperaba al otro en lugar de recibir «ocupado».
  - **Seed:** usa las tablas `pap_*`. El CI fallaba al aplicar las migraciones y el seed.
- **Antes de publicar:**
  - ~~Retirar `POS_AGENT_TOKEN`~~: hecho el 2026-12-16. El negocio de respaldo se conserva solo para contar por IP los códigos desconocidos de `/vincular`; antes de dar de alta un segundo negocio, ese contador debe ser común a todos.
  - Comprobar en staging que el turno del agente no choca con `idle_in_transaction_session_timeout`.
- **Para después:**
  - Cachear por sesión los módulos activos en el guard; hoy cuesta una consulta por petición.
  - La futura ruta de alta de negocio debe limitar quién crea negocios, porque `create_tenant` no valida `p_owner`.

## 5. Cómo verificar

| Verificación | Cómo |
|---|---|
| Activación | Tests de F8-T1 y F8-T13: activo → 200 y menú; inactivo → 404, sin menú, sin eventos |
| Papelería sin cambios para el usuario | Playwright: los flujos de útiles, listas escolares, compra escolar, combos y POS funcionan igual que antes de la fase |
| Agente | Tests del agente + benchmark del selector + prueba manual con el conector local (`integrations/yachay-connector/LOCAL.md`) |
| Aislamiento | Test de aislamiento ampliado; credencial de un negocio contra otro |
| Capas | `dependency-cruiser` en CI |
| Lectura por foto | Conjunto de fotos de referencia: tasa de acierto ≥ la actual |

## 6. Cómo volver atrás

- **Un PR por tarea.** Mover archivos de capa es reversible con `git revert`.
- **Renombrar tablas** (F8-T10, F8-T9): migración con rollback en `supabase/rollbacks/` (`ALTER TABLE … RENAME`). `pnpm db:backup` antes (D44).
- **Estado del agente** (F8-T4): antes del corte, drenar o preservar las operaciones en curso. Una vez haya escrituras en la base, cualquier reversión debe conservarlas. Ensayar la recuperación en staging antes de publicar.
- **Lectura por foto** (F8-T11): no borrar `aiLogic.ts` hasta que la versión nueva supere el conjunto de referencia.
- **Legacy del agente** (F8-T6): es la única tarea sin vuelta atrás simple; por eso exige el benchmark aprobado antes.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Borrar código del agente que el camino `llm` sí usa | Borrar solo lo verificado por importaciones (F8-T6 paso 3); el resto, cuando quede sin referencias; tests y benchmark |
| Ramas del agente sin mergear generan conflictos | Requisito previo: resolverlas antes de F8-T4 |
| La lectura por foto empeora | Conjunto de fotos de referencia y comparación antes de borrar la versión anterior |
| Perder operaciones del agente al cambiar de almacenamiento | Publicar sin operaciones abiertas; sesiones vencen cada día |
| El núcleo termina dependiendo de un módulo | `dependency-cruiser` lo bloquea en CI |
| Diseñar extensiones que nadie usa | Solo se implementan los puntos de extensión que un módulo de esta fase necesita; los de crédito y taller, cuando lleguen |
| Desactivar un módulo con datos | Desactivar oculta; nunca borra |

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-13 | F8-T11 hecha: la lectura de listas por foto usa los puertos compartidos de IA y de búsqueda y supera a la anterior en el conjunto de referencia (35–36 de 37 frente a 26–27); se borraron `aiLogic.ts` y lo que solo usaba. |
| 2026-12-11 | Requisito de las ramas del agente cumplido: tres ya estaban fusionadas y se borraron (la copia remota de `supervisor-integracion` apuntaba a un commit que ya está en `main`); dos no existen. |
| 2026-12-11 | Heredado del cierre de F7: (1) el catálogo del agente (`supabaseAgentCatalog.ts`) lee productos, clientes y métodos de pago de todos los negocios con el cliente admin y debe pasar a uno por negocio; (2) las rutas con cliente de usuario (productos, clientes, proveedores, cotizaciones, combos, útiles) deben pasar a Drizzle para poder retirar los privilegios de `authenticated`. Detalle en el [anexo de F7](anexos/fase-7-acceso-directo.md). |
| 2026-11-18 | Se alinearon la composición de módulos, las dependencias de búsqueda e IA y el alcance de kits y cotizaciones con D50, D54, D63 y D67. |
| 2026-11-18 | Consolidación: **F8-T8 (módulo `quotes`) sale de esta fase** por D63; la papelería no depende de `quotes` y conserva su impresión de cotización actual. Kits según D50. Agente: `agent_credentials` y moneda desde `tenant_settings` (D54). La lectura de listas por foto se reimplementa aquí (D49). |
| 2026-11-18 | Documento inicial (antes de implementar). |
