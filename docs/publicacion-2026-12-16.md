# Publicación en producción (2026-12-16)

Primera publicación de la refactorización (fases 0 a 9), con permiso del dueño en cada paso. Código: `main` en `4cabe70`.

| Paso | Resultado |
|---|---|
| Respaldo y ensayo con datos reales | Superado: 47 migraciones, conciliación y venta de los 394 productos con stock |
| Registro público | Cerrado (F0-T4) |
| Variables en Vercel | Añadidas: `DATABASE_URL`, `APP_ENV`, `POS_AGENT_SESSION_KEY`, `POS_AGENT_PUBLIC_URL`, `OUTBOX_DISPATCH_SECRET`, `OPENAI_API_KEY` |
| Migraciones | 47 aplicadas con `supabase db push`; ventas, productos y stock iguales antes y después |
| Clave de `app_backend`, secretos del outbox en Vault | Puestos |
| `reconcile_stock()` y los [4 precios](fases/anexos/fase-4-precios-sin-unidad.md) | Aplicados; 0 productos descuadrados |
| Aplicación | Desplegada; `security:sweep` correcto y cabeceras activas |
| `site_url` y URL de redirección | Apuntan a la tienda |
| Hook de token (F2-T6) | Activado **después** de publicar |

**Incidencia:** sin el hook, el dueño podía entrar, pero volvía una y otra vez a «Elige dónde trabajar». El hook debe activarse antes de reabrir la tienda (paso 6 del guion de [la fase 2](fases/fase-2-multi-negocio.md)).

No se usó `pnpm db:release`: su paso 3 reconstruye la base local.

## Pendiente

- Plantillas de correo y SMTP (D27): sin ellas no hay recuperación de contraseña ni invitaciones por correo.
- Desactivar el webhook de WhatsApp en Meta (P4).
- Conteo físico: la última venta regular es de mayo de 2026.
- Respaldos periódicos y consulta diaria de stock (fase 5).
- Migración final que retira las RPC y columnas antiguas ([inventario](fases/anexos/fase-6-funciones-restantes.md)).
