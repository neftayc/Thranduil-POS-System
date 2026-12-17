# Fase 4 — Precios con unidad sin configurar (F4-T2)

Resultado de [`scripts/audit/pricing-rules.sql`](../../../scripts/audit/pricing-rules.sql) sobre el respaldo de producción del 2026-11-16: 4 reglas `V3 unidad no configurada`. No se aplican, porque el producto no tiene esa presentación.

## Decisión del dueño (2026-12-16): aprobada

| Producto | Regla actual | Cambio aprobado |
|---|---|---|
| Papel Bond (`SKU-DDAC91E10D`) | `sobre` a S/ 14.00 | Pasa a `paquete` (500 hojas, presentación ya configurada) a S/ 14.00 |
| Papel Bond (`SKU-DDAC91E10D`) | `ciento` a S/ 4.00 | Se añade la presentación `ciento` = 100 hojas; el precio se mantiene |
| Papel Bond (`SKU-DDAC91E10D`) | `par` a S/ 0.10 | Se desactiva: equivale a 2 hojas al precio base (S/ 0.05) |
| Caja de Lapicero Brillante x12 (`SKU-B298BDA13D`) | `caja` a S/ 10.00 | Se desactiva: la unidad del producto ya es la caja de 12, a S/ 5.00 |

**Se aplica en producción el día de la publicación**, tras el respaldo nuevo y con permiso expreso para publicar. Después:

1. La auditoría debe devolver 0 filas `V3`.
2. Comprobar los precios de Papel Bond: 1 paquete, S/ 14.00 (hoy saldría a S/ 25.00); 1 ciento, S/ 4.00; 1 hoja, S/ 0.05.
