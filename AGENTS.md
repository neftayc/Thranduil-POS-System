# Guía de trabajo

Trabaja en la tarea solicitada. Contrasta las afirmaciones con el código y las migraciones de la rama. Pregunta antes de iniciar cualquier cambio grande. Este archivo es la fuente única para Claude y Codex; `CLAUDE.md` solo lo importa (`@AGENTS.md`) y no se duplica contenido.

## Cómo trabajar

- Consulta la [arquitectura](docs/arquitectura.md) para el stack, los límites de cada contexto y la matriz de permisos. El [plan de fases](docs/fases/README.md) indica por dónde empezar y qué debe comprobar cada entrega.
- Abre el documento de la fase correspondiente. Si encuentras una diferencia con el código, indica la versión y la evidencia y actualiza la tarea según su alcance. Un cambio de arquitectura requiere acordarlo con el equipo y registrar la decisión.
- **Un commit por tarea y un PR por fase:** una rama por fase con un commit por cada tarea (Tx) y un solo PR al cerrar la fase. Valida con los comandos de la sección «Comandos» antes de cada commit de tarea.
- El refactor está **solo en desarrollo**: no se toca producción desde una tarea.
- **No reescribas la historia remota:** nada de `git push --force` ni de reescribir ramas ya publicadas.
- El servidor verifica la identidad y autoriza cada operación. Conserva el aislamiento por negocio y comprueba los consumidores antes de retirar una ruta, una RPC o una vista.
- Mantén las credenciales fuera de Git.

## Idioma (D35)

- **Código en inglés:** funciones, clases, tablas, columnas, archivos y comentarios técnicos.
- **Documentos e interfaz en español:** `docs/`, mensajes al usuario, mensajes de commit y de PR.
- Los casos de uso se nombran en código según el [glosario](docs/arquitectura.md#181-casos-de-uso-nombre-de-negocio--nombre-en-código-d35): `registerSale`, `voidSale`, `resolvePrice`, `registerPurchase`, `recordStockMovement`, `saveProduct`, etc. Un caso de uso nuevo se añade primero al glosario.

## Capas y dependencias

`pnpm depcruise` (configuración en `.dependency-cruiser.cjs`) hace cumplir estas reglas y una violación rompe el CI. Detalle en la [arquitectura §4](docs/arquitectura.md#4-reglas-de-dependencia).

Dentro de un contexto `layers/<capa>/server/contexts/<ctx>/`:

| Carpeta | Puede importar | No puede importar |
|---|---|---|
| `domain/` | solo su propio `domain/` y `server/shared/domain/` | Nuxt, h3, Drizzle, zod, Supabase, OpenAI ni ningún paquete npm |
| `application/` | su `domain/`, sus puertos (`application/ports.ts` o `application/ports/`) y `server/shared/domain/` | `infrastructure/`, Drizzle, h3 |
| `infrastructure/` | lo que necesite: implementa los puertos | otro contexto, salvo por su `index.ts` |
| `index.ts` | API pública del contexto | |

- Otro contexto, módulo, vertical o ruta **solo** importa un contexto por su `index.ts`, nunca por sus archivos internos.
- El núcleo (`layers/core/`) no conoce `layers/modules/` ni `layers/verticals/`. Los módulos se comunican con eventos, no entre sí.
- Todo import en `layers/` y `shared/` debe resolverse.
- Dinero y cantidades: **nunca `number` de JS** (D38). Usa `Money` y `Quantity` (`server/shared/domain/money.ts`, `quantity.ts`); el IGV se redondea por línea. En la BD, `numeric`. En entradas zod usa `shared/schemas/money.ts`.
- ESLint es estricto (errores) en `layers/**` y `shared/**`: sin `any` explícito, sin variables sin usar (prefija con `_`), `import type` para tipos, sin `console.log` (solo `warn` y `error`) y `===`. En el código antiguo (`server/`, `app/`, `scripts/`, `tests/`) son advertencias; no las empeores.

## Dónde va cada cosa

```text
app/                       aplicación final: páginas (pages/), middleware, composables heredados
server/                    código heredado: api/, utils/, modules/ (se migra a layers/ tarea a tarea)
layers/core/
  app/                     stores/ (Pinia), utils/, composables/, components/
  server/
    contexts/<ctx>/        domain/ application/ infrastructure/ index.ts
    shared/domain/         Money, Quantity, errores, permisos, tenant
    shared/http/           defineApiHandler, guardPolicy, context.d.ts
    shared/infrastructure/ unitOfWork.ts, db/client.ts, db/schema.ts (generado)
    api/                   rutas HTTP del núcleo (adaptadores finos)
    middleware/            guard global
layers/modules/, layers/verticals/   módulos transversales y verticales (no son capas de Nuxt)
shared/schemas/            esquemas zod compartidos entre cliente y servidor
supabase/migrations/       esquema, RLS, índices y RPC (solo Supabase CLI)
tests/{unit,integration,isolation,characterization,e2e}/
docs/plantillas/           plantillas para copiar
```

- **Lógica de negocio:** en `domain/` (reglas puras) y `application/` (orquestación). Una ruta no contiene reglas.
- **Rutas:** adaptadores finos con `defineApiHandler`: permiso, zod, `uow` y llamada al caso de uso. Las rutas `/api` son seguras por defecto (guard global); las rutas existentes se migran a `defineApiHandler` al tocar su contexto.
- **Permisos:** se declaran en `server/shared/domain/permissions.ts` (matriz [§10.1](docs/arquitectura.md#101-matriz-de-permisos-d45-aprobada)). El frontend solo los usa para mostrar u ocultar con `can(permiso)`.
- **Tests:** dominio puro y casos de uso con puertos falsos en `tests/unit/`; contra la BD local en `tests/integration/`; aislamiento entre negocios en `tests/isolation/`; comportamiento actual de una RPC o ruta antes de reemplazarla en `tests/characterization/`; flujos de navegador en `tests/e2e/`.

### Plantillas

Copia la forma correcta en vez de inventarla ([índice](docs/plantillas/README.md)):
[caso de uso](docs/plantillas/caso-de-uso.md), [puerto](docs/plantillas/puerto.md), [adaptador Drizzle](docs/plantillas/adaptador-drizzle.md), [ruta con `defineApiHandler`](docs/plantillas/ruta-api.md), [test unitario](docs/plantillas/test-unitario.md) y [test de caracterización](docs/plantillas/test-caracterizacion.md).

## Base de datos (D37, D44)

- Las migraciones se crean **solo con Supabase CLI** (`pnpm db:new <nombre>`). **Nunca** migraciones de Drizzle: `pnpm db:schema` solo **genera** `schema.ts` desde la BD local (no lo edites a mano) y debe ejecutarse tras cada migración.
- **Antes de cada migración en producción**, `pnpm db:backup` y verifica el respaldo (D44). `pnpm db:release` ya lo hace, pero no lo omitas si publicas por otra vía.
- Para publicar una migración, sigue el [procedimiento del repositorio](README.md).

## Comandos

| Comando | Qué hace | Toca producción |
|---|---|---|
| `pnpm test` | Vitest: proyectos `unit` e `integration` (integración se omite sin `DATABASE_URL`) | No |
| `pnpm test:unit` / `pnpm test:integration` | Un solo proyecto de Vitest | No (integración usa la BD local) |
| `pnpm lint` | ESLint; debe terminar con 0 errores | No |
| `pnpm typecheck` | `vue-tsc` sobre `layers/` y `shared/` (`typecheck:all` revisa toda la app) | No |
| `pnpm depcruise` | reglas de capas | No |
| `pnpm build` | compila la aplicación | No |
| `pnpm e2e` | Playwright contra la app local | No |
| `pnpm test:agent` | suite heredada del agente (`node --test`) | No |
| `pnpm security:sweep` | llama a cada ruta de `server/api` sin sesión y marca lo que no sea 401/404 (por defecto `localhost:3000`) | Solo si le pasas una URL de producción |
| `pnpm db:start` / `db:stop` / `db:status` | Supabase local | No |
| `pnpm db:reset --empty` | reconstruye y **borra la base local** desde las migraciones (con seed sintético) | No |
| `pnpm db:new <nombre>` | crea una migración | No |
| `pnpm db:schema` | regenera `schema.ts` desde la BD local | No |
| `pnpm db:check` | valida los nombres de las migraciones | No |
| `pnpm db:pending` | lista migraciones sin aplicar en producción | Lee producción |
| `pnpm db:backup` | respaldo de producción | Lee producción |
| `pnpm db:refresh` | copia de producción a local (respaldo, reconstrucción y carga) | Lee producción |
| `pnpm db:release` | migraciones a producción y luego código a `main` | **Escribe producción**; pide confirmación; no lo ejecutes desde una tarea |

Para entregar una tarea: `pnpm lint`, `pnpm typecheck`, `pnpm depcruise`, `pnpm test` y `pnpm build` deben pasar.
