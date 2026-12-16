# Conector remoto: Claude web y celular

> Estado: **programado, sin desplegar** · 2026-12-16 · La cuenta, el dominio y el despliegue necesitan autorización expresa del dueño.
> Precios y documentación de terceros consultados ese día; las fuentes están al final.

## Resumen

Claude web y el celular solo pueden llamar a un servidor con HTTPS público. El conector actual se publica con una **clave de acceso por persona**, en **un contenedor pequeño de Railway** (unos US$ 5 al mes) y con un subdominio propio. El vendedor se sigue identificando igual que hoy en `/vincular`.

```text
Claude web / celular
   │  HTTPS · Authorization: Bearer <clave de acceso>      ← nuevo
   ▼
Conector (Railway, https://conector.<dominio>/mcp)
   │  HTTPS · credencial del negocio + sesión del vendedor ← igual que hoy
   ▼
POS (Vercel, https://<dominio del POS>)  ←  el vendedor aprueba en /vincular
```

Hay dos controles distintos:

| Control | Qué responde | Quién lo decide |
|---|---|---|
| Clave de acceso (nuevo) | ¿Puede este Claude llamar al conector y a qué sistema? | El conector |
| Vinculación en `/vincular` (existe) | ¿Qué vendedor es y qué puede hacer? | El POS, en cada llamada |

Quien robe una clave de acceso todavía necesita el usuario, la contraseña y el número de 3 dígitos de un vendedor para vender.

## 1. Control de acceso

Los conectores personalizados de Claude admiten hoy OAuth, una clave fija en un encabezado o ningún acceso. La clave fija está disponible en todos los planes [1][2].

| Opción | A favor | En contra |
|---|---|---|
| **A. Clave por encabezado (recomendada)** | Poco código y ningún servicio nuevo. Se revoca por persona. | Hay que pegarla una vez en Claude. En planes Team y Enterprise la pone el dueño y la comparten todos [1]. |
| B. OAuth con Supabase Auth | El vendedor entra con su usuario del POS, sin claves que copiar. | Está en beta. Hay que construir una página de consentimiento. El token da acceso a la base como ese usuario, limitado solo por RLS [3]. No encontré documentada la revocación por parte del usuario ni si respeta el parámetro `resource` que envía Claude. |
| C. OAuth con otro proveedor | Estándar y maduro. | Otro servicio y otra lista de usuarios que mantener. |
| Sin acceso o clave en la URL | — | Descartadas. La documentación de Claude pide no aceptar claves en la URL [1]. |

La documentación recomienda OAuth cuando el servidor debe actuar como cada usuario [1]. Aquí eso ya lo resuelve `/vincular`, así que la clave solo abre la puerta. Conviene pasar a OAuth si hay muchos vendedores o si copiar claves resulta molesto; el resto del diseño no cambiaría.

**Cómo funciona la clave:**

- Se genera con un comando, se muestra una sola vez y el servidor guarda solo su SHA-256.
- Cada clave tiene un nombre (`ana`, `tienda-1`) y la lista de sistemas que puede usar. Una clave del negocio A no ve ni selecciona el sistema del negocio B.
- El `selection_token` queda atado a la clave que lo pidió. Copiado a otro Claude con otra clave, no sirve.
- `YACHAY_MCP_KEY` se rechaza en modo remoto.

**En el celular (requisito principal).** La documentación dice que la app móvil usa conectores remotos y que lo conectado en la web aparece al entrar con la misma cuenta [10][11]. **No confirma ni descarta** el caso de un conector personalizado con clave. Por eso:

- es la **primera** prueba de staging;
- la verificación de acceso está separada (`RemoteGate` recibe una función que valida la credencial). Si el celular no admite la clave, se cambia por OAuth sin tocar el resto.

El conector se añade desde la web: instalar conectores desde el celular está en beta [10]. El plan gratuito permite un solo conector personalizado.

## 2. Alojamiento y dominio

| Opción | Costo mensual | Comentario |
|---|---|---|
| **Railway Hobby, 1 réplica (recomendada)** | **US$ 5**, con US$ 5 de consumo incluido [4] | Siempre encendida si *Serverless* está apagado. Dos dominios propios por servicio, HTTPS incluido y 7 días de registros. Requiere una cuenta nueva. |
| Fly.io, 512 MB | US$ 3,69 más tráfico [12] | Algo más barato y también válido. |
| Vercel, segundo proyecto | Sin cuota adicional si ya pagan Pro; el consumo cuenta aparte [5] | No suma proveedor. Corre por funciones: no mantiene un contador único de uso y su documentación no aclara el arranque que necesita el SDK de MCP. Habría que probarlo. |
| Render | US$ 7 [6] | Equivalente, más caro. |

- **Consumo:** en la prueba local el contenedor usó unos 50 MB de memoria. A US$ 10 por GB al mes, cabe en lo incluido.
- **Portabilidad:** basta el `Dockerfile`, que sirve en cualquiera de estos proveedores. No hay `railway.json`: no hace falta y Railway lo declara obsoleto [13].
- **Región:** la misma del POS. Vercel usa Washington (`iad1`) por defecto [7] y Railway ofrece Virginia (`us-east4-eqdc4a`); no tiene región en Sudamérica [14]. Hay que confirmar la región real del POS.
- **Dominio:** `conector.<dominio del negocio>` para producción y `conector-staging.<dominio>` para pruebas. El certificado va incluido. Sin dominio propio se puede empezar con el subdominio de Railway, pero cambiar la URL después obliga a volver a añadir el conector en cada Claude [2].
- **Puerto:** Claude solo se conecta por HTTPS en el puerto 443.

## 3. Enlace `/vincular` público

| Dónde | Valor en producción |
|---|---|
| POS: `NUXT_POS_AGENT_PUBLIC_URL` | `https://<dominio del POS>` |
| Conector, `systems.json`: las tres URL del agente | `https://<dominio del POS>/api/agent/...` |
| Conector, `systems.json`: `verification_origin` | `https://<dominio del POS>` |

El conector ya rechaza un enlace de otro origen. En modo remoto, además, `verification_origin` es obligatorio, es el **único** origen aceptado y todas las URL deben ser HTTPS públicas.

Cada entorno tendrá su archivo (`systems.staging.json`, `systems.production.json`), copiado de `systems.remote.example.json` y sin secretos. Se elige con `YACHAY_SYSTEMS`. El `systems.json` local no cambia.

## 4. Arranque seguro

El modo local queda igual: solo `127.0.0.1`, con las mismas variables. Con `YACHAY_MODE=remote`, el conector **no arranca** si:

- `YACHAY_PUBLIC_URL` falta o no es `https://…/mcp`;
- no hay claves de acceso válidas, o está definida `YACHAY_MCP_KEY`;
- falta `YACHAY_SIGNING_KEY` o la credencial de algún sistema habilitado, o son de ejemplo o demasiado cortas;
- alguna URL del POS no es HTTPS pública o falta `verification_origin`.

Ya en marcha, rechaza toda petición que no haya llegado por HTTPS o que use otro nombre de host.

## 5. Límites y registros

| Límite | Valor inicial |
|---|---|
| Llamadas por clave | 60 por minuto; después responde 429 |
| Tamaño de la petición | 64 KB |
| Texto de una instrucción | 2.500 caracteres (ya existe) |

Los valores son una estimación para dictado humano; se ajustan tras la prueba en staging.

**Peticiones sin clave válida.** El conector no les pone límite de ritmo: responde 401 sin leer el cuerpo ni llamar al POS. Adivinar una clave no es viable (256 bits al azar); el riesgo es que una avalancha consuma recursos o deje sin servicio. Lo que cubre Railway según su documentación:

- protege hasta la capa 4; en la capa 7 tiene límites que «pueden no bastar», sin publicar cifras [15];
- no documenta un límite por IP. Su modo contra ataques bloquea todo el tráfico de una API, así que **no sirve aquí** [16];
- permite reglas por IP en los planes que las incluyen [17]: aceptar solo los rangos de Claude [8] descartaría el resto, siempre además de la clave;
- permite un tope de gasto (mínimo US$ 10) que apaga el servicio al alcanzarlo [18]. Limita el costo, no evita la caída.

**`X-Forwarded-Proto`** solo es fiable si al servicio se llega únicamente por el proxy HTTPS. No se debe activar el *TCP Proxy* de Railway, y otro servicio del mismo entorno podría alcanzarlo por la red privada: conviene un proyecto solo para el conector. La clave se exige siempre, también por esas vías.

- **Se registra:** hora, nombre de la clave, herramienta, sistema, estado, duración y `request_id`.
- **No se registra:** claves, `selection_token`, sesión, códigos, texto dictado, respuestas del POS ni nombres de vendedores.
- **IP de Claude:** Anthropic publica sus rangos, pero los comparten todos sus clientes [8]. Filtrar por ellos puede añadirse en el proveedor, nunca como único control. No lo incluyo en esta entrega.

## 6. Rotación y revocación

| Caso | Qué se hace | Efecto |
|---|---|---|
| Un vendedor deja el negocio | Desactivar su usuario y revocar su sesión en *Usuarios → Sesiones de Claude*; borrar su clave de acceso | La sesión cae al instante; la clave, al volver a desplegar el conector |
| Cambiar una clave de acceso | Añadir la nueva, volver a crear el conector en Claude y borrar la anterior | Sin corte para los demás. Claude no permite editar la clave [2]. La nueva debe llevar **otro nombre**: los `selection_token` se atan al nombre, y con el mismo seguirían valiendo hasta que venza la sesión del vendedor (máximo 24 horas) |
| Credencial conector → POS | Crear otra en el POS, cambiarla en el conector y revocar la anterior | Sin corte si se sigue ese orden |
| `YACHAY_SIGNING_KEY` | Cambiarla y reiniciar | Todos vuelven a vincularse |
| `POS_AGENT_SESSION_KEY` | Cambiarla en el POS | Todos vuelven a vincularse |

En modo remoto se usa la **credencial por negocio** (D54), no el `POS_AGENT_TOKEN` de transición. Cada entorno tiene secretos distintos, guardados en el proveedor y nunca en Git.

## 7. Qué falta en el POS antes de abrirlo

Lo encontré al revisar el código. No forma parte del conector y conviene resolverlo antes de producción:

1. **Límites por IP.** `/vincular` lee la IP sin el encabezado del proxy (`identification/approve.post.ts:20` y `lookup.post.ts:17`). Detrás de Vercel, todos los vendedores podrían contar como una sola IP, y 30 fallos en 10 minutos los bloquearían a todos. Hay que comprobarlo en staging.
2. **Varias instancias.** Los bloqueos y contadores de `sellerSessions.ts` viven en la memoria de cada proceso. Vercel puede abrir varios, y entonces no está garantizado que un código se use una sola vez ni que los intentos se cuenten bien.
3. **Registro público cerrado.** `supabase/config.toml` lo cierra en local; hay que confirmarlo en staging y producción.
4. **Staging protegido.** Vercel protege las URL de prueba por defecto [9]. El conector y `/vincular` necesitan un dominio de staging accesible.

## 8. Implementación

- Código: modo remoto en `server.py`, claves y límite de uso en `access.py`, validación remota en `registry.py`, atadura de la clave en `selection.py` y `Dockerfile`.
- Tests, solo los que protegen:
  - acceso: sin clave, con clave errónea o revocada, responde 401;
  - aislamiento: una clave no usa el sistema de otro negocio;
  - identidad: un `selection_token` no sirve con otra clave, se rechaza un enlace de otro origen y el conector remoto no responde sin acceso verificado;
  - arranque: se niega si falta HTTPS, acceso o algún secreto;
  - registros: no contienen claves, tokens ni texto dictado.
- Documentos: `README.md`, `LOCAL.md`, `yachay-agent-api.md` y la decisión D73 en `arquitectura.md`.
- **No incluye:** desplegar, crear cuentas ni dominios, abrir túneles ni tocar producción.

**Pruebas en staging, en este orden:**

1. Añadir el conector con clave en Claude web y usarlo en la **app del celular**.
2. Vincular, consultar, vender y reintentar desde el celular y desde la web.
3. Revocar una clave y una sesión.
4. Medir si el POS responde dentro de los 12 segundos que espera el conector.
5. Comprobar que el proxy de Railway siempre envía `X-Forwarded-Proto: https`. Su documentación lo afirma [15]; no aclara si sustituye un valor enviado por el cliente.

## 9. Decisiones del usuario

| # | Decisión | Recomendación |
|---|---|---|
| 1 | Control de acceso | Clave por persona (opción A): programada |
| 2 | Alojamiento: crear la cuenta y autorizar el gasto | Railway Hobby |
| 3 | Dominio | `conector.<su dominio>`; falta saber cuál es |
| 4 | Plan de Claude de los vendedores | Cuentas propias: una clave por persona. Con Team hay una clave común y la revocación individual se hace en el POS |
| 5 | Puntos 1 y 2 de la sección 7 | Corregirlos en un PR aparte, antes de producción |

La 2 y la 3 hacen falta para desplegar en staging.

## Fuentes

1. [Claude: autenticación de conectores](https://claude.com/docs/connectors/building/authentication)
2. [Claude: añadir un conector por URL](https://claude.com/docs/connectors/custom/add-unlisted)
3. [Supabase: servidor OAuth 2.1](https://supabase.com/docs/guides/auth/oauth-server) y [seguridad de los tokens](https://supabase.com/docs/guides/auth/oauth-server/token-security)
4. [Railway: precios](https://railway.com/pricing) y [dominios](https://docs.railway.com/networking/domains/working-with-domains)
5. [Vercel: precios](https://vercel.com/pricing) y [Python](https://vercel.com/docs/functions/runtimes/python)
6. [Render: precios](https://render.com/pricing)
7. [Vercel: regiones](https://vercel.com/docs/regions)
8. [Anthropic: direcciones IP](https://platform.claude.com/docs/en/api/ip-addresses)
9. [Vercel: protección de despliegues](https://vercel.com/docs/deployment-protection)
10. [Claude: usar conectores](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)
11. [Claude: dónde funcionan los conectores](https://claude.com/docs/connectors/overview)
12. [Fly.io: precios](https://docs.fly.io/about/pricing)
13. [Railway: configuración como código](https://docs.railway.com/reference/config-as-code)
14. [Railway: regiones](https://docs.railway.com/reference/regions)
15. [Railway: especificaciones del proxy](https://docs.railway.com/networking/public-networking/specs-and-limits)
16. [Railway: WAF](https://docs.railway.com/networking/waf)
17. [Railway: reglas del proxy](https://docs.railway.com/networking/edge-rules)
18. [Railway: límites de gasto](https://docs.railway.com/reference/usage-limits)
