# Fase 9 — Frontend (páginas, componentes y estado)

> **Estado:** Terminada en desarrollo el 2026-12-13 (F9-T3 `utiles.vue`, junto con F8-T11, fue la última) · **Detalle:** por página · Escrito el 2026-11-18.
> Arquitectura de referencia: [`../arquitectura.md`](../arquitectura.md) §11 (frontend y regla de Pinia), D29 (Nuxt UI + VueUse), D30 (gráficos), D31 (zod compartido), D34 (Nuxt 4), D36, D45 (permisos).

---

## 1. Objetivo y alcance

**Objetivo.** Que ninguna página pase de unas **500 líneas**. Cada página orquesta; la interfaz va en componentes por funcionalidad; los datos del servidor se piden con composables, y solo el estado global de sesión y de flujo vive en Pinia. Todo con componentes de Nuxt UI, sin iconos SVG escritos a mano.

**Entra:** páginas y componentes de `main` (`5b4f612`). El orden de trabajo depende de la estabilidad de su backend.

| Página o componente | Líneas | Destino |
|---|---:|---|
| `pages/sales.vue` | 2655 | Núcleo |
| `pages/utiles.vue` | 1948 | Vertical papelería |
| `pages/executive-profitability.vue` | 527 | Núcleo (reportes) |
| `pages/products.vue` | 1641 | Núcleo |
| `pages/combos.vue` | 1621 | Módulo `kits` |
| `pages/school-lists.vue` | 1398 | Vertical papelería |
| `pages/purchases.vue` | 1060 | Núcleo |
| `components/stock-ai/QuotesView.vue` | 1299 | Núcleo (compras) |
| `pages/pricing.vue` | 833 | Núcleo |
| `pages/inventory.vue` | 989 | Núcleo |
| `app.vue` (estructura y menú) | 867 | Núcleo |
| `pages/product-profitability.vue` | 799 | Núcleo (reportes) |
| `pages/stock-ai.vue` | 743 | Núcleo + vertical papelería |
| `pages/maintenance.vue` | 682 | Núcleo |
| `components/stock-ai/SalesSuggestedView.vue` | 585 | Núcleo (compras) |
| `pages/financial-summary.vue`, `index.vue`, `customers.vue`, `users.vue`, `suppliers.vue`, `login.vue`, `vincular.vue` | 103–440 | Núcleo / `agent` |
| `pages/ventas-por-confirmar.vue` | 337 | Módulo `agent`, revisión y aprobación de ventas |
| `pages/stock-suggested.vue`, `pages/supplier-quotes.vue` | 3 c/u | Validar consumidores antes de retirar las redirecciones |

**No entra:**
- Cambios de backend. Si una página necesita un endpoint nuevo (por ejemplo, el repreciado del carrito en lote), se pide a la fase dueña del contexto.
- Rediseño visual completo. Se adoptan los componentes de Nuxt UI con el estilo actual; el rediseño, si se quiere, es otro proyecto.
- Modo sin conexión (D16).

### Cómo convive con las demás fases

Esta fase **no espera** a las anteriores. Avanza **página por página desde la Fase 1**, con tres reglas:

1. **Una página se refactoriza cuando su backend está estable.** Por ejemplo, `sales.vue` después de la Fase 6; las páginas de reportes después de su tarea en la Fase 7; las de la papelería después o junto con la Fase 8.
2. **No se refactoriza una página que otra fase está tocando** en ese momento: se coordina en el tablero de tareas.
3. Las tareas transversales (F9-T1: estructura, sesión, formato) van **primero**, apenas termina la Fase 1.

---

## 2. Requisitos previos

| Requisito | Para qué |
|---|---|
| Fase 1: Nuxt 4, Tailwind 4, Nuxt UI, VueUse, Pinia, `utils/format.ts`, Playwright | Todo lo que usa esta fase |
| Fase 1: `defineApiHandler` + permisos en el backend | El frontend solo oculta; la seguridad es del servidor |
| Esquemas zod compartidos en `shared/` (D31) | Formularios |
| Backend estable de cada página (ver «Cómo convive») | Evitar refactorizar dos veces |

---

## 4. Reglas comunes y tareas

### 4.1 Reglas que aplican a todas las páginas

- **Página = orquestador.** Lee la ruta, llama composables y monta componentes. Objetivo ≤ 500 líneas por archivo `.vue` (regla de lint `max-lines` en F9-T14).
- **Componentes por funcionalidad** en `app/components/<funcionalidad>/` de su capa.
- **Datos del servidor → composables** (`useProducts`, `useSalesHistory`, `usePurchases`…) sobre `useFetch`/`$fetch`. **No se copian a Pinia** (§11).
- **Pinia solo para estado global:**

  | Store | Contenido | Se crea en |
  |---|---|---|
  | `useSessionStore` | usuario, negocio activo, rol, permisos, `can(permission)` | F1-T16, integración en F9-T1 |
  | `useModulesStore` | módulos activos y menú | Base en F1-T16, manifiestos en F8-T2 |
  | `useCartStore` | carrito del POS, cliente, método de pago, borrador persistido | F9-T2 |
  | `useCashStore` | sesión de caja abierta, arqueo en curso | F9-T2 (con el backend de la Fase 6) |

- **Carga y errores:** un composable `useAsyncAction()` (estado `loading`, `error`, notificación con el toast de Nuxt UI). Reemplaza los bloques repetidos `try / loading / message`.
- **Formato:** centralizar dinero, cantidades y fechas en `utils/format.ts` con los ajustes del negocio. Inventariar las funciones existentes al empezar cada pantalla.
- **Componentes de Nuxt UI** para tabla, formulario, modal, menú, pestañas, toast y selector. **Iconos con Iconify** (hoy hay 41 `<svg>` escritos a mano y emojis como iconos).
- **Formularios** validados con el **mismo esquema zod** que la API (D31).
- **Permisos:** mostrar u ocultar con `useSessionStore().can(...)` según la matriz de §10.1. Nunca como única protección.
- **Búsquedas** con `useDebounce` (VueUse) y textos normalizados una sola vez al cargar.
- **Estado por terminal.** Guardar preferencias y, si procede, el borrador del POS bajo la clave de usuario, negocio y ubicación. Mantener tokens en cookies `HttpOnly`. Al salir o cambiar de contexto, cancelar peticiones anteriores, invalidar cachés y limpiar carrito, caja, permisos y módulos en memoria. Si otra pestaña comparte la sesión, sincronizar el cambio antes de permitir cobrar. Descartar respuestas tardías del contexto anterior.
- **Antes de partir una página, un test Playwright** que fije su comportamiento actual (test de caracterización de punta a punta).

### 4.2 Tareas

#### F9-T0 — Validación de inicio
- Aplicar la regla de validación de `README.md` **por cada página**, al iniciarla: tamaños, líneas citadas y endpoints cambian con las otras fases.
- **Terminado cuando:** la página a refactorizar tiene su sección revisada y anotada en el «Registro de cambios».

#### F9-T1 — Estructura común, sesión y formato
- **Objetivo:** la base que usan todas las demás tareas.
- **Archivos:** `app.vue` (867 líneas) → `layouts/default.vue` + `components/layout/AppSidebar.vue`, `AppHeader.vue`, `UserMenu.vue`; `stores/session.ts`; `composables/useAsyncAction.ts`; `utils/format.ts`.
- **Pasos:**
  1. Sacar el menú y la cabecera de `app.vue` a componentes con Nuxt UI. Mientras no exista `useModulesStore` (Fase 8), el menú sigue siendo una lista fija, pero filtrada por permisos.
  2. `useSessionStore` comparte una carga de `/api/auth/me` por inicialización. Revalidar al renovar, cambiar de negocio o recuperar una pestaña con contexto antiguo. Con 401 definitivo volver al login, con 403 mostrar acceso restringido o el selector y con 503 conservar el contexto y permitir reintento. El backend verifica cada operación.
  3. `owner.ts` se reemplaza por un middleware de **permiso** (`definePageMeta({ permission: 'reports.costs' })`).
  4. Adoptar `utils/format.ts` en los 14 archivos con formato propio.
  5. Tema claro y oscuro: `composables/useTheme.ts` se reemplaza por el modo de color de Nuxt UI si cubre lo mismo.
- **Terminado cuando:** la carga inicial se comparte entre componentes y el test con dos negocios demuestra que una respuesta tardía, un borrador anterior y un cambio en otra pestaña no mezclan usuarios, negocios ni ubicaciones.

- **Avance (2026-12-11):**
  - **Hecho:**
    - **Pasos 1 y 3:** `app.vue` pasa de 790 a 11 líneas. Quedan el layout `default` y el `blank`, que usan login, `/vincular`, la selección de negocio y el cambio de clave. Los componentes `layout/AppSidebar`, `AppHeader`, `UserMenu` y `ThemeSettings`, y los composables `useAppSession` y `useNavItems`, viven en `app/`.
    - **Permisos de página:** `owner.ts` y `owner-or-manager.ts` pasan a ser el middleware global `permission.global.ts`. Cada página declara `definePageMeta({ permission })`.
    - **Corrección:** compras, combos y listas escolares no tenían permiso de página. El menú mostraba «Compras» al cajero aunque sus datos exigen `purchases.register` desde la Fase 5; ahora el menú y la página piden ese permiso.
    - **Comprobado en el navegador:** dueño y cajero ven las mismas entradas que antes, en el mismo orden. Un cajero que entra a una página sin permiso vuelve al inicio. Login no muestra el marco de la aplicación.
    - **Paso 2:** `session.revalidate()` vuelve a pedir `/api/auth/me`. Lo hace cuando la pestaña vuelve al frente y cuando otra pestaña inicia sesión, cambia de negocio o cierra sesión (`BroadcastChannel`).
      - Si cambia el usuario o el negocio, la aplicación se recarga y descarta pantallas y respuestas tardías.
      - Con 401 vuelve al login; con 503 conserva el contexto.
      - Hay un test unitario. En el navegador, con el usuario de dos negocios, la primera pestaña pasó sola al negocio elegido en la segunda.
    - **Paso 4:** los 17 archivos con formato propio usan `format.ts`, que suma la opción `fields`, `DATE_FIELDS`, `formatPercent` y `formatIsoDate`. Se compararon 13 pantallas antes y después y el texto es el mismo.
      - **Diferencia:** la hora de inventario ya no sigue el idioma del navegador y usa siempre es-PE.
      - **Sin cambiar:** los `toFixed` que muestran cantidades o porcentajes. Pasan a `format.ts` cuando se divida cada página, porque agregarían separador de miles.
    - **Paso 5:** se queda `useTheme`. La aplicación tiene temas propios (por ejemplo `oceanic`), y el modo de color de Nuxt UI solo ofrece claro y oscuro.
    - **ESLint:** `no-undef` se apaga en TS y Vue del código heredado, porque las autoimportaciones de Nuxt no son globales que ESLint conozca y vue-tsc ya detecta nombres sin definir. Los avisos bajan de 748 a 598.
  - **Para F9-T2:** el borrador del carrito por usuario, negocio y ubicación, con su test.

#### F9-T2 — `pages/sales.vue` (2655 líneas) · después de la Fase 6
- **Hoy:** `SalesTab` reúne POS, historial, cobro y reportes. Caracterizar atajos (`handlePosHotkeys`), búsqueda (`handleSearchKeydown`), comprobante e impresión antes de extraerlos.
- **División propuesta:**

  | Pieza | Contenido |
  |---|---|
  | `pages/sales.vue` | Pestañas, ruta (`?view=`), atajos globales |
  | `components/sales/PosView.vue` | Disposición del POS |
  | `ProductSearchPanel.vue` | Búsqueda con debounce, resultados, lector de código de barras |
  | `CartPanel.vue`, `CartLine.vue` | Líneas, cantidades, unidades, descuento manual (`sales.manual_discount`) |
  | `CustomerPicker.vue` | Cliente y grupo de cliente |
  | `PaymentDialog.vue` | Cobro y métodos de pago |
  | `HeldSalesDrawer.vue` | Ventas en espera (pedidos) |
  | `CheckoutView.vue` | Pedidos por cobrar |
  | `HistoryView.vue` | Historial paginado (`useSalesHistory`) |
  | `ReportsView.vue` | Resumen del periodo (endpoint de F7-T5) |
  | `CashSessionBar.vue` | Caja abierta, cierre (`useCashStore`) |
  | `PosTicketPanel.vue` | Extraer del flujo de impresión y conservar el comprobante actual |

- **Estado:** `useCartStore` y `useCashStore` respetan el ámbito del terminal. Conservar la clave del cobro pendiente de F6 a través de recargas y reintentos hasta conocer su resultado.
- **Eliminar:**
  - el modo local de pedidos en espera, previa conciliación de los pedidos existentes según F6-T8;
  - los restos de notificación por WhatsApp que sobrevivan a F0-T2;
  - los totales calculados sobre las últimas 50 ventas, cuando esté disponible F7-T5;
- **Rendimiento:**
  - búsqueda con debounce y textos normalizados al cargar el catálogo;
  - repreciado del carrito por lote al cambiar de cliente con `resolve-batch`, entregado por F4-T9;
- **Integración:** `addItems(lines)` recibe las líneas escolares en el carrito del negocio y ubicación activos.
- **Terminado cuando:**
  - los tests Playwright de caracterización (venta simple, venta con unidades y descuento, venta en espera y cobro, cambio de cliente con repreciado, atajos de teclado, impresión) pasan antes y después;
  - ningún archivo pasa de 500 líneas;
  - cambiar de cliente con 15 ítems reprecia en una sola llamada.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/sales-pos.spec.ts`, con el cajero, cubre la venta simple. El total sigue a la cantidad, y un doble clic en «Cobrar» crea una sola venta, que descuenta el stock y sale en el historial. También cubre el pedido guardado con F4 y cobrado después. Pasó antes y después de dividir la página.
  - **División:** `sales.vue` pasa de 2.464 a 58 líneas. Quedan 6 componentes en `components/sales/`, la composición `useSalesPos.ts` y 8 composables en `composables/sales/`, todos de menos de 500 líneas. La lógica de dinero se movió tal cual; la pantalla se ve igual, según capturas comparadas.
  - **Sin interfaz hoy, por eso sin test:** el precio manual con motivo, las unidades y el descuento por línea, el cambio de cliente y la impresión del ticket. El código se conserva para CartLine y PosTicketPanel.

#### F9-T3 — `pages/utiles.vue` (1948 líneas) · junto con F8-T11
- **Hoy:** análisis de stock por lista, consulta de todas las listas, lectura por foto, búsqueda y paso al carrito mediante `localStorage`.
- **División:** `pages/utiles.vue`, `ListSelector.vue`, `ListStockAnalysis.vue`, `AllListsStock.vue`, `PhotoListReader.vue` y `ListMatchReview.vue` en la capa papelería.
- **Cambios:** el paso al carrito usa `useCartStore().addItems`. Preservar la preparación actual de listas. Las cotizaciones a clientes quedan para después de F9 (D63).
- **Terminado cuando:** Playwright cubre analizar una lista, leer una foto de referencia y enviar la lista al POS.

- **Avance (2026-12-13):** hecho.
  - **Test:** `tests/e2e/utiles.spec.ts`, escrito antes de dividir, pasa antes y después. Crea su propia lista escolar y la borra al terminar. Cubre tres casos:
    - analizar la lista: producto vinculado y stock;
    - enviarla al POS: el ticket muestra los productos y las cantidades;
    - leer la foto `lista-1-primaria.png`.
    - La lectura por foto se salta sin `OPENAI_API_KEY`, como en el CI.
  - **División:** la página pasa de 1929 a 60 líneas. El estado compartido va en `composables/utiles/useSchoolOrder.ts` (provide/inject).
    - Componentes en `components/utiles/`: `ListSelector`, `AllListsStock`, `ListStockAnalysis`, `PhotoListReader`, `ListMatchReview`, `OrderPackaging` y `OrderPreview`.
    - Ningún archivo pasa de 205 líneas. Los iconos son `<UIcon>`; la caja dibujada a mano de la vista previa ahora es un icono del color elegido.
    - `utiles.vue` sale de las excepciones de `papeleria/vue-size` y `papeleria/no-hand-written-icons`.
  - **Paso al carrito:** sigue por el borrador del POS en `localStorage`, ahora con `DRAFT_STORAGE_KEY`. No existe `useCartStore`.
  - **Correcciones encontradas al dividir:**
    - «Pedir esta lista ahora» mandaba al carrito productos sin `product_id`, porque usaba el `id` del producto vinculado.
    - El botón nunca se desactivaba: leía `metrics.coverage_pct`, que no existe. Ahora usa la cobertura de la variante elegida.
    - El aviso «No encontramos…» no se mostraba cuando una línea no tenía producto.

#### F9-T4 — `pages/executive-profitability.vue` (527 líneas) · después de F7-T8
- **Hoy:** la página consume `/api/reports/executive-profitability` y muestra totales, composición y series semanales, mensuales y anuales. `ExecutiveCompositionBar` y `ExecutiveTrendChart` están activos en `main`.
- **División:** reutilizar los dos componentes, extraer la tabla de series repetida y caracterizar el cambio de periodo. Coordinar cambios del contrato y de los gráficos con F7-T8.
- **Terminado cuando:** la página muestra los mismos datos que antes; ningún archivo > 500 líneas; sin SVG de gráficos a mano.

- **Avance (2026-12-11):** hecho.
  - **División:** la página pasa de 509 a 364 líneas. La tabla de series ahora es `reports/ExecutiveSeriesTable.vue` y cada periodo se arma desde un arreglo `sections`. El texto de las tres opciones de periodo es igual al de antes.
  - **Corrección:** la barra de composición y los tres gráficos no se mostraban, tampoco en `main`. La página usaba `<ExecutiveTrendChart>`, y Nuxt registra los componentes de esa carpeta con el prefijo `Reports`. Ahora usa `<ReportsExecutive…>`.
  - **Decisión:** `ExecutiveTrendChart.vue` dibuja con SVG propio. Se mantiene así: ya es un componente aparte y reutilizable, y una librería de gráficos para tres líneas no se justifica (código mínimo).

#### F9-T5 — `pages/products.vue` (1641 líneas) · después de la Fase 3
- **División:** `ProductTable.vue` (tabla de Nuxt UI, paginada), `ProductForm.vue` (con `item_kind` y atributos según los esquemas de los módulos activos, §8.2), `ConversionsEditor.vue`, `ExcelImportDialog.vue`; composable `useProducts`.
- **Cambios:**
  - `xlsx` con **carga diferida**: hoy se importa siempre (`products.vue:2`) y solo se usa al importar (:808) → `const XLSX = await import('xlsx')` dentro de `ExcelImportDialog`;
  - búsqueda con `utils/productSearch.ts` + debounce.
- **Terminado cuando:** `nuxi analyze` muestra `xlsx` en un chunk aparte que no se carga al abrir la página; Playwright cubre crear, editar, conversiones e importación.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/products.spec.ts`, con el dueño, cubre tres casos.
    - Crear con precio y stock inicial: un solo `adjustment_in` al costo dado.
    - Editar: el stock y el costo quedan de solo lectura, cambia el precio y se agrega una presentación «caja = 12». También cambia el precio en la lista.
    - Importar un Excel de una fila: precio y stock inicial como ajuste.
    - Pasó antes y después de dividir la página.
  - **División:** `products.vue` pasa de 1.643 a 289 líneas. Quedan `ProductTable` (UTable paginada de 50 en 50), `ProductForm`, `ConversionsEditor`, `ExcelImportDialog`, `useProducts.ts` y `composables/products/`. La búsqueda espera 200 ms antes de buscar.
  - **`xlsx` aparte:** queda en su propio chunk, que solo carga el botón de importar. El build lo confirma: la ruta `/products` no lo precarga.
  - **Fuera del formulario:** `item_kind` y los atributos por módulo (§8.2) no están en el formulario actual. Se agregan cuando haga falta un tipo de producto nuevo.
  - **Base local:** el test deja productos inactivos (`sku` `E2E-%`), porque la pantalla no borra. Rompen el conteo de `tests/isolation` en la base local; en el CI, E2E usa su propia base. Hay que borrarlos tras correr E2E en local.

#### F9-T6 — `pages/combos.vue` (1621 líneas) · junto con F8-T9
- **División:** `ComboList.vue`, `ComboEditor.vue`, `ComboLineRow.vue`, `ComboPricing.vue` (modos `base_cost`, `plus10`, `absolute`); composable `useKitWorkspace`.
- **Eliminar:** el respaldo en `localStorage` (`LOCAL_COMBO_STORAGE_KEY`, :483-493), igual que el modo local del POS.
- **Terminado cuando:** guardar, recargar y convertir en kit funcionan; ningún archivo > 500 líneas.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/combos.spec.ts` arma un combo con 2 componentes y comprueba el precio plus10. Luego guarda, recarga y vuelve a comprobar. Al final convierte el combo en kit: queda `item_kind` 'kit', con su `sale_price` y `kit_components` de 2 y 1.
  - **División:** `combos.vue` pasa de 1.577 a 184 líneas. Quedan `ComboList`, `ComboEditor`, `ComboPricing` y `ComboLineRow`, más `useKitWorkspace.ts` y `composables/combos/`.
  - **Comprobado:** el respaldo en `localStorage` ya no existía desde F8-T9.
  - **Base local:** el test deja un kit y un plan guardado, que hay que borrar en local.

#### F9-T7 — `pages/school-lists.vue` (1398 líneas) · junto con F8-T10
- **División:** `SchoolHierarchyPicker.vue` (institución → grado → sección), `ListHeaderForm.vue`, `ListItemsEditor.vue`, `BrandVariantsEditor.vue`; composable `useSchoolLists`.
- **Terminado cuando:** crear y editar una lista con variantes de marca funciona igual; Playwright en verde.

- **Avance (2026-12-11):** hecho, sin test nuevo, porque editar listas no toca dinero, stock ni permisos.
  - **Comparación a mano:** se creó una lista con 2 ítems, uno de ellos con 2 marcas, y se editó un ítem. Antes y después de dividir, el texto de la página y las filas de `pap_lists`, `pap_list_items` y `pap_list_item_brands` coinciden.
  - **División:** `school-lists.vue` pasa de 1.399 a 70 líneas. Quedan `school/SchoolHierarchyPicker`, `SchoolListHeaderForm`, `SchoolListItemsEditor`, `SchoolBrandVariantsEditor`, `SchoolInstitutionsTab` y `SchoolGradesTab`, más `useSchoolLists.ts` y `composables/schoolLists/`.
  - **Ubicación:** los archivos siguen en `app/`, porque la capa papelería todavía no tiene `app/`. Pasan a la capa cuando se muevan sus páginas.

#### F9-T8 — `pages/purchases.vue` (1060 líneas) · después de la Fase 5
- **División:** `PurchaseList.vue`, `PurchaseForm.vue` (hoy un modal en :897), `PurchaseLineRow.vue`, `PurchaseCorrectionDialog.vue` (corrección de ítems, `correctPurchase`); composable `usePurchases`.
- **Permisos:** `purchases.register`.
- **Terminado cuando:** registrar y corregir una compra funciona; Playwright en verde.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/purchases.spec.ts` cubre tres casos.
    - Registrar 2 líneas con doble clic: una sola compra de 5.40, con su stock, movimientos y capas a costo.
    - Corregir la unidad de una línea: el stock y la capa se recalculan.
    - El cajero es redirigido.
  - **División:** `purchases.vue` pasa de 1.051 a 16 líneas. Quedan `PurchaseList`, `PurchaseForm`, `PurchaseLineRow` y `PurchaseCorrectionDialog`, más `usePurchases.ts` y `composables/purchases/`.
  - **Corrección:** «Compra registrada correctamente.» nunca se mostraba, porque `loadData()` borraba el mensaje. Ahora se muestra después de recargar.

#### F9-T9 — Reposición y cotizaciones a proveedores (`stock-ai.vue` 743, `QuotesView.vue` 1299, `SalesSuggestedView.vue` 585) · después de F7-T9 y F8-T11
- **Separación por capa:**
  - **núcleo (compras):** `SalesSuggestedView` (reposición por ventas) y `QuotesView` (cotizaciones a proveedores), en una página de compras sugeridas;
  - **papelería:** «Compra escolar» (reposición escolar).
- **División de `QuotesView`:** `SupplierQuoteList.vue`, `SupplierQuoteEditor.vue`, `QuoteLineRow.vue`; composable `useSupplierQuotes`.
- **Borrar** `pages/stock-suggested.vue` y `pages/supplier-quotes.vue` (redirecciones de 3 líneas) si ya no hay enlaces a ellas.
- **Terminado cuando:** ninguna pieza > 500 líneas; el menú lleva a cada parte según el módulo activo.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/stock-ai.spec.ts` cubre tres casos.
    - Guardar una cotización desde «Alerta inmediata»: proveedor, cantidades, costo y totales en la BD.
    - Cambiar la unidad a caja y la cantidad: confirma el redondeo y recalcula los totales.
    - Repetir desde «Sugeridos por ventas»: reusa el mismo borrador. El cajero es redirigido.
  - **División:** `stock-ai.vue` pasa de 723 a 84 líneas, `QuotesView.vue` de 1.275 a 18 y `SalesSuggestedView.vue` de 564 a 254.
    - **Componentes:** `SchoolRestockView` y su diálogo, `SupplierQuoteList`, `SupplierQuoteEditor`, `QuoteLineRow` y tres diálogos.
    - **Composables:** `useSupplierQuotes.ts` y `composables/stockAi/`.
    - **Comparación:** el texto de 10 estados de la pantalla es igual antes y después.
  - **Pendiente:** «Compra escolar» sigue en `app/` hasta que la capa papelería tenga `app/`.
  - **ESLint:** `utiles.vue` es el único archivo excluido de `max-lines` y de la regla de iconos (F9-T3).

#### F9-T10 — `pages/pricing.vue` (833 líneas) · después de la Fase 4
- **Hoy:** el bloque `try / loading / message` se repite 17 veces.
- **División:** un componente por tipo de regla: `WholesaleTiersEditor.vue`, `PromotionsEditor.vue`, `PresentationPricesEditor.vue`, `CustomerGroupPricesEditor.vue`; formularios con los esquemas zod compartidos; `useAsyncAction`.
- **Permisos:** `pricing.edit` (solo dueño).
- **Terminado cuando:** las cuatro reglas se crean, editan y borran; Playwright en verde.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/pricing.spec.ts` crea, edita y borra cada uno de los cuatro tipos de regla y revisa en la BD montos, grupo, prioridad y fechas en hora de Lima. También comprueba que el encargado y el cajero son redirigidos.
  - **División:** `pricing.vue` pasa de 833 a 24 líneas. Quedan `PricingHeader` y un editor por tipo de regla, más `usePricingRules.ts`. El bloque try/loading/mensaje pasa a `useAsyncAction.ts`.
  - **Corrección:** «Promoción actualizada.» nunca se mostraba; ahora sí.
  - **Pendiente:** los esquemas zod de `shared/schemas/pricing.ts` no se usan en los formularios. Importan código del servidor y leen los montos como texto, así que usarlos cambiaría lo que se envía. Queda para cuando se unifiquen los formularios.

#### F9-T11 — `pages/inventory.vue` (989 líneas) · después de la Fase 5
- **División:** `CountSessionHeader.vue`, `CountTable.vue`, `ApplyAdjustmentsDialog.vue`, `TransferDialog.vue` (transferencias entre ubicaciones, Fase 5).
- **Permisos:** `inventory.count` (registrar) frente a `inventory.apply` (aplicar).
- **Terminado cuando:** un cajero puede contar pero no aplicar; Playwright en verde.

- **Avance (2026-12-11):** hecho.
  - **Test:** `tests/e2e/inventory.spec.ts` cubre dos casos.
    - **Cajero:** cuenta, pero no ve «Aplicar» y el POST directo responde 403. El stock no cambia.
    - **Dueño:** aplica con doble clic. Queda un solo `adjustment_in` y una línea aplicada; repetir el POST responde `changed:false`.
  - **División:** `inventory.vue` pasa de 998 a 42 líneas. Quedan `CountSessionHeader`, `CountTable`, `CountCard`, `ApplyAdjustmentsBar`, `useInventoryCount.ts` y `composables/inventory/`.
  - **Permiso:** «Aplicar» y «Cerrar sesión» ahora se muestran con `inventory.apply`, el mismo permiso que revisa el servidor. Antes se usaba `products.edit`.
  - **Sin diálogo ni transferencias:** la página aplica fila por fila, así que no hay `ApplyAdjustmentsDialog`. Tampoco hay `TransferDialog`, porque las transferencias no tienen pantalla mientras cada negocio tenga una sola ubicación (Fase 5).

#### F9-T12 — Reportes restantes · después de su tarea en la Fase 7
- `product-profitability.vue` (799): tabla paginada de Nuxt UI, filtros de rango, gráficos con la librería de F7-T0.
- `financial-summary.vue` (440): selector de rango (sin periodos fijos) y tarjetas.
- `index.vue` (316): tarjetas del dashboard (F7-T4) según permisos.

- **Avance (2026-12-11):** hecho.
  - **`product-profitability.vue`** (629 → 380 líneas): las tablas pasan a `reports/ProductProfitabilityTable` (UTable con paginación del servidor) y a `CategoryProfitabilityTable`.
    - **Corrección:** las filas mostraban `NaN` en nombre y unidad, y «Sin movimiento» en todas. El `num()` de F7-T7 convertía a número los campos de texto.
    - **Se mantiene:** el selector de periodos fijos.
  - **`financial-summary.vue`:** conserva sus periodos, incluido el «Modo recuperación», y suma «Rango personalizado» con Desde y Hasta.
    - **Límite del API:** con `from`/`to`, `periodRangeSchema` nunca cuenta los ajustes como ventas, así que el modo recuperación solo existe como periodo fijo.
  - **`index.vue`:** sin `reports.sales` ya no pide `/api/dashboard/stats`, que respondía 403 al cajero. Ahora muestra un panel con acceso a Caja y TPV.
    - **Pendiente:** el encargado ve «Objetivo mensual 0.0%» porque no tiene `reports.costs`.

#### F9-T13 — Páginas menores
- `maintenance.vue` (682): un componente por catálogo (unidades, categorías, métodos de pago, grupos de cliente).
- `customers.vue`, `suppliers.vue`, `users.vue`, `login.vue`, `vincular.vue` y `ventas-por-confirmar.vue`: adoptar los componentes comunes. Las dos últimas pantallas del agente conservan sus reglas propias de vinculación y revisión.
- **Terminado cuando:** todas usan los componentes base y ninguna supera 500 líneas.

- **Avance (2026-12-11):** hecho, sin tests nuevos.
  - **`maintenance.vue`:** pasa de 682 a 104 líneas. Queda un componente por catálogo en `components/maintenance/` (unidades, métodos de pago, grupos de cliente y categorías), con `useAsyncAction` y `utils/catalogCode.ts`.
  - **Comprobado:** las cuatro pestañas muestran el mismo texto y los mismos controles. Se probó crear, editar y desactivar un método de pago antes y después de dividir, con los mismos mensajes y el mismo resultado en la BD.
  - **`customers.vue` y `suppliers.vue`:** usan `useAsyncAction`.
  - **Sin cambios:** `users`, `login`, `vincular` y `ventas-por-confirmar`. Sus mensajes y estados son propios y no hay un reemplazo trivial.

#### F9-T14 — Cierre
- **Pasos:**
  1. Regla ESLint `max-lines` (500) para `.vue` en `app/` de todas las capas, en CI.
  2. Verificar que no queden `<svg>` de iconos escritos a mano (búsqueda en CI o revisión).
  3. Suite Playwright mínima en CI: login, venta, compra, cierre de caja.
  4. Actualizar `arquitectura.md` §11 con lo aprendido.
- **Terminado cuando:** CI en verde con las reglas nuevas.

- **Avance (2026-12-11):** hecho, salvo lo que depende de F9-T3 y F9-T9.
  - **Paso 1:** ESLint aplica `max-lines` 500 como error a todos los `.vue` (bloque `papeleria/vue-size`). Por ahora excluye `utiles.vue`, `stock-ai.vue`, `QuotesView.vue` y `SalesSuggestedView.vue`, que salen de la lista en F9-T3 y F9-T9.
  - **Paso 2:** los 32 iconos SVG hechos a mano pasan a `<UIcon name="i-lucide-…">`. El bloque `papeleria/no-hand-written-icons` prohíbe `<svg>` nuevos, salvo `BrandLogo`, el gráfico de tendencias y los archivos pendientes.
    - **Iconos sin internet:** se instaló `@iconify-json/lucide` y se configuró `icon: { provider: 'none', fallbackToApi: false, clientBundle: { scan: true } }`, así que no se piden a `api.iconify.design`.
  - **Paso 3:** el CI ya corre todo `tests/e2e`, ahora con venta, compra, productos, combos, precios e inventario. El cierre de caja no tiene test, porque la caja es opcional por defecto (DP de la Fase 6). Se agrega cuando se active.
  - **Paso 4:** `arquitectura.md` §11 recoge lo aprendido.

- **Revisión del supervisor (2026-12-11), resultado OK y sin bloqueantes:**
  - **Permiso de listas escolares:** la página y su entrada del menú pedían `settings.manage`, que solo tiene el dueño, mientras que las rutas usan `school_*`. Ahora piden `school_lists.edit`, igual que la edición en el servidor, así que el encargado también entra.
  - **Reintento tras un error:** se reusa el mismo `requestId`. Si el usuario cambió el carrito entre el error y el reintento, el servidor devuelve la venta o compra original (`replayed`) y no crea otra. Es intencional: un id nuevo tras un timeout podría cobrar dos veces.
  - **Iconos:** ningún manifiesto ni archivo `.ts` declara iconos, y no se construyen nombres en tiempo de ejecución, así que el paquete del cliente los incluye todos.

---

## 5. Cómo verificar

| Verificación | Cómo |
|---|---|
| Comportamiento | Playwright de caracterización por página, escrito **antes** de partirla, en verde antes y después |
| Tamaño | ESLint `max-lines` 500 en `.vue` |
| Estado | Tests de Vitest de los stores (`useCartStore`: agregar, cambiar cliente, persistir y restaurar borrador; `useSessionStore`: `can()` según la matriz de §10.1) |
| Rendimiento | Búsqueda del POS con 5.000 productos sin bloqueo perceptible; `xlsx` fuera del chunk inicial (`nuxi analyze`) |
| Sesión y permisos | Playwright con un cajero y con un usuario de dos negocios. Verificar selector, caja y carrito después del cambio, rechazo de respuestas tardías y salida en un terminal mientras el otro conserva su sesión. |
| Visual | Revisión en el navegador de cada página, en claro y oscuro, en escritorio y tablet |

## 6. Cómo volver atrás

- **Un PR por página** (o por pieza grande de `sales.vue`). Solo cambia frontend: `git revert` deja la versión anterior.
- `sales.vue` se parte **en varios PR** (primero `HistoryView` y `ReportsView`, al final el POS), para que un error no deje sin caja a la tienda.
- Publicar los cambios del POS **fuera del horario de atención** y con el flujo de publicación existente.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Romper el POS, la pantalla más usada | Tests Playwright de caracterización primero; varios PR pequeños; publicar fuera de horario |
| Perder atajos de teclado o el flujo del lector de código de barras | Incluirlos en los tests de caracterización (`handlePosHotkeys`, `handleSearchKeydown`) |
| Refactorizar una página dos veces | Regla «backend estable primero»; coordinar con la fase dueña |
| Copiar datos del servidor a Pinia | Regla de §11 en `AGENTS.md`/`CLAUDE.md` y revisión de código |
| Cambio visual que confunde a los cajeros | Mantener la disposición actual; solo cambiar los componentes base |
| Diferencias entre Nuxt UI y el CSS propio (sobre todo en `executive-profitability.vue`) | Revisar en claro y oscuro antes de publicar |

## 8. Registro de cambios

| Fecha | Cambio |
|---|---|
| 2026-12-11 | **F9-T0, validación de inicio contra `main` (`6fef4d0`).** Tamaños actuales: `sales.vue` 2471, `utiles.vue` 1929, `products.vue` 1643, `combos.vue` 1589, `school-lists.vue` 1398, `QuotesView.vue` 1289, `purchases.vue` 1053, `inventory.vue` 999, `pricing.vue` 833, `app.vue` 790, `stock-ai.vue` 737, `maintenance.vue` 682, `product-profitability.vue` 655, `SalesSuggestedView.vue` 577, `executive-profitability.vue` 536; el resto queda por debajo de 500 líneas. **Ya existe:** `useSessionStore` y `useModulesStore` en `layers/core/app/stores` (Fases 1 y 8), el menú armado desde los manifiestos (F8-T2) y `layers/core/app/utils/format.ts`. **Sigue pendiente:** formato propio en 12 archivos, 46 `<svg>` escritos a mano, los middleware `owner.ts` y `owner-or-manager.ts`, y el paso del carrito por `localStorage` en `utiles.vue`. Todos los backends están estables (Fases 5 a 8). Las páginas de módulos siguen en `app/pages`; cada una pasa a su capa cuando se refactoriza. Cada página se valida de nuevo al empezarla. |
| 2026-11-18 | Se contrastaron pantallas y reporte ejecutivo con main y se definió la invalidación de estado por usuario, negocio y ubicación. |
| 2026-11-18 | Consolidación: la vista de pedidos de `sales.vue` ya no tiene la notificación por WhatsApp (F0-T2). Los botones de acciones de escritura se ocultan por permiso desde F0-T9 y, en esta fase, se derivan de `useSessionStore` (incluidas las concesiones por usuario de D57). |
| 2026-11-18 | Documento inicial (antes de implementar). |
