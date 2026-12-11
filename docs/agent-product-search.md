# Búsqueda híbrida de productos (agente 1)

Objetivo: que un pedido dicho como lo dice un vendedor («vender cuaderno markin
cuadriculado 100 a4») encuentre el producto correcto, y que el sistema sepa cuándo
está **seguro** (registra sin preguntar) y cuándo no (queda por confirmar).

## Flujo

> **Histórico:** la interpretación y el selector de esta sección eran del modo `legacy`, eliminado en F8-T6 (2026-12-11). El motor de búsqueda sigue en uso por `catalogAnswers`.

1. **Interpretación (OpenAI, `POS_AGENT_MODEL`)**: separa por artículo `query`,
   `product`, `brand`, `attributes`, `quantity`, `unit`, y la forma de pago.
   `100 hojas` nunca es la cantidad.
2. **Recuperación (candidatos, hasta 40)** — RPC `search_products_hybrid`:
   - texto: `pg_trgm` + `unaccent`, palabras con **OR** (no AND) y similitud de
     palabra, sobre `product_search_index.search_text`;
   - vectores: `pgvector` (coseno) con embeddings de OpenAI
     (`POS_AGENT_EMBEDDING_MODEL`, por defecto `text-embedding-3-small`, 1536 dim);
   - fusión con RRF (k = 60). Se complementa con una pasada léxica en memoria
     (tolera errores de tipeo como «grnade», «pqueño», «shurtaple»).
3. **Decisión (código, `server/modules/agent/app/productSearch.ts`)**: puntúa cada
   candidato con señales exactas:
   - números y medidas: hojas (h, hojas, f, folios), g, ml, cm, mm, piezas, `x12`;
     un número distinto es **conflicto** (50 h ≠ 100 h);
   - rayado: `#`/cuadriculado, rayado, triple renglón, `1x1`/`2x2`;
   - tamaño: A4≈grande, A5≈pequeño (conflicto si se contradicen; si el nombre no lo
     dice queda «no confirmado»);
   - marca: si se pide una marca conocida y el producto es de otra, conflicto;
   - cobertura de las palabras del pedido (con sinónimos del rubro: tajador =
     sacapuntas, bond = boom, crayolas = crayones…).
   - `high` solo si hay **un único** candidato sin conflictos, que cubre todas las
     palabras, sin medidas faltantes y sin empate con otro. Un nombre exacto no desempata:
     si otro producto activo también coincide con lo pedido («diccionario bruno», «papel
     lustre»), la línea es `medium` con el nombre exacto preseleccionado. A4 frente a
     «grande» es compatible pero queda «no confirmado»; si hay empate o duda,
     `medium` con el mejor preseleccionado y las alternativas; si nada es
     compatible, `low` y se dice que no se encontró.
4. **Precio y stock en vivo**: `resolve_sale_item_pricing` y `product_catalog`.
   Precio S/ 0, presentación sin precio o stock insuficiente bajan la línea a `medium`.
5. **Borrador para el proceso 2** (`app/draftBuilder.ts`, `buildDraft(messages, previous)`):
   sale-draft/1 con `product_id` (solo de candidatos reales), `candidates`, `quantity`
   (null si no se dijo: el proceso 2 toma 1), `unit` pedida, `price_unit` visto,
   `price_said` (precio dictado por el vendedor, o null), `confidence` y dudas codificadas. En una
   aclaración, el intérprete solo puede elegir IDs de los candidatos del borrador previo.
   El proceso 2 vuelve a verificar todo y decide registrar o dejar por confirmar.

Preguntas de catálogo (`intent: catalog_query`): `makeCatalogAnswerer` responde con
precio y stock en vivo. `buildDraft` las devuelve como `{ kind: 'catalog_answer' }` solo
con `answerCatalogQuestions: true`; si no, como `intent: 'unsupported'`. El proceso 2
las atiende sin vender ni reservar (ver yachay-agent-api.md).

## Selección por contexto

La línea se lee en partes: **tipo** (cuaderno), **características** (cuadriculado, 100 hojas, A4…), **marca o modelo** (marking → Markin) y presentación.

- **Convenciones en un solo lugar:** `server/modules/agent/app/catalogConventions.ts`.
  - «#» = cuadriculado, «triple renglón» = tres rayas, «1x1»/«2x2» = cuadrimax, «100 h» = 100 hojas, rayado.
  - Frases: «goma de borrar» → borrador.
  - Equivalencias de palabras y tamaños.
  - Los sinónimos de productos concretos NO van aquí: se aprenden de las ventas (`product_search_synonyms`, `source='sale_review'`).
- **Tipo:** el tipo de la línea es la primera palabra que coincide con la categoría de algún candidato. Un producto de otra categoría, cuyo nombre no menciona ese tipo, queda en conflicto. Un cuaderno nunca es una cinta.
- **Marca tolerante al dictado:** las palabras de 5 o más letras que suenan igual coinciden. Ejemplos: margen / marking / markin → «markin». Masking sigue siendo otra palabra.
- **Selector LLM** (`infra/openaiProductSelector.ts`, mismo modelo `POS_AGENT_MODEL`):
  - Solo se llama cuando quedan 2 o más candidatos igual de compatibles.
  - Elige por número entre esos candidatos reales; nunca maneja ids ni inventa.
  - Su elección pasa a ser la opción preseleccionada, con una justificación.
  - **Nunca sube un empate a seguridad alta:** la alta la decide la verificación determinista (un único producto activo compatible).
  - Si falla o no distingue, queda la preselección determinista, que es el mayor stock.
- **Aclaración del vendedor** («es el Markin», «la 2», un SKU):
  - Resuelve la línea que tenía opciones, aunque el intérprete no copie el id.
  - Solo vale si apunta a una opción real de ESA línea y no contradice lo que ahora dice la línea.
  - Ejemplo: «el surco rayado» no elige «surco #». Se mantiene la corrección A2.

## Índice y sinónimos (`supabase/migrations/20261110_product_hybrid_search.sql`)

- `product_search_index`: `document` = «nombre. Marca: … Categoría: … También:
  sinónimos» (**sin precio ni stock**), `search_text` normalizado, `embedding`.
- Triggers en `products`, `product_categories` y `product_search_synonyms` mantienen
  el texto al crear/editar y marcan el vector como pendiente.
- Vectores: `npm run index:products` (pendientes) o `node scripts/index-product-search.mjs --all`
  (todos, p. ej. al cambiar de modelo). Ambos ESCRIBEN en la base: solo con
  permiso del usuario. Calcular los pendientes en segundo plano durante las búsquedas
  (máx. 200 por minuto) está **apagado por defecto**; se enciende con
  `POS_AGENT_SEARCH_AUTOINDEX=1` y nunca corre con `POS_AGENT_DRY_RUN=1`. Sin esa
  variable, buscar es de solo lectura.
- `product_search_synonyms` (`phrase` → `product_id`, `source` = `manual` |
  `sale_review` | `import`): la etapa 2 la alimentará al validar ventas por
  confirmar. Una frase aprendida que coincide con el pedido decide por sí sola.
- Si la migración no está aplicada, el agente usa la búsqueda léxica en memoria
  (sin vectores) con la misma lógica de decisión.

## Medición

```bash
node scripts/eval/baseline-search.mjs                       # búsqueda anterior (AND con ilike)
node scripts/eval/hybrid-search.mjs                         # nueva, solo texto
node scripts/eval/hybrid-search.mjs --vectors               # nueva, con vectores (usa OpenAI)
node scripts/eval/hybrid-search.mjs tests/fixtures/agent-search-holdout.json
```

Casos en `tests/fixtures/agent-search-cases.json` (37) y
`agent-search-holdout.json` (28), sobre una instantánea del catálogo real
(`catalog-snapshot.json`: nombre, marca, categoría y SKU; sin precios ni stock).
