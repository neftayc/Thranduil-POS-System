# Plantillas

Formas correctas para copiar en vez de inventarlas (arquitectura §15, F1-T11). Cada plantilla indica qué es, dónde va, un ejemplo mínimo y las reglas que la vigilan. Los ejemplos usan el contexto ficticio `example`; cámbialo por el contexto real y usa los nombres del [glosario](../arquitectura.md#181-casos-de-uso-nombre-de-negocio--nombre-en-código-d35).

| Plantilla | Capa |
|---|---|
| [Caso de uso](caso-de-uso.md) | `application/` |
| [Puerto](puerto.md) | `application/ports.ts` |
| [Adaptador Drizzle](adaptador-drizzle.md) | `infrastructure/` |
| [Ruta con `defineApiHandler`](ruta-api.md) | `layers/core/server/api/` |
| [Test unitario](test-unitario.md) | `tests/unit/` |
| [Test de caracterización](test-caracterizacion.md) | `tests/characterization/` |

Orden recomendado para un caso de uso nuevo: puerto, caso de uso, test unitario, adaptador, `index.ts` del contexto y ruta. Valida con `pnpm lint`, `pnpm typecheck`, `pnpm depcruise`, `pnpm test` y `pnpm build`.
