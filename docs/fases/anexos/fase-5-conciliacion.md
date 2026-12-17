# Fase 5 — Informe de conciliación de stock (F5-T2)

**Consulta:** [`scripts/audit/stock-reconciliation.sql`](../../../scripts/audit/stock-reconciliation.sql), de solo lectura (transacción `read only` que termina en `rollback`). Sigue §5.1 y §5.3 del [plan de la fase](../fase-5-compras-inventario.md):
- agrega por separado el saldo, los movimientos y los lotes por negocio y producto;
- une los tres resultados;
- devuelve una fila por producto descuadrado, con sus casos y el impacto en valor (`diferencia × promedio del saldo`).

```bash
psql "$DATABASE_ADMIN_URL" -f scripts/audit/stock-reconciliation.sql
```

## Resultado en local (seed, 2026-12-05)

**0 filas.** Las compras, las ventas y el conteo del seed pasan por las RPC y no descuadran. La consulta se probó sumando 2,5 al saldo de SEED-001 dentro de una transacción revertida. Esa fila aparece con los casos `lotes < saldo`, `movimientos ≠ saldo`, `producto ≠ saldo` y `fraccionado`.

## Decisión del dueño (2026-12-16): aprobada

Se aprobó con el ensayo hecho sobre una copia del respaldo de producción del 2026-11-16, en un contenedor desechable. `reconcile_stock()` dejó 0 productos descuadrados y, después, los 394 productos con stock se pudieron vender.

| Caso | Tratamiento aprobado (§5.1) | Filas en el ensayo |
|---|---|---|
| `producto ≠ saldo` | Vale `inventory_balances` | — |
| `lotes < saldo` | Lote `reconciliation` por la diferencia, al costo de D41 | 41 (4159 unidades, S/ 2662.07) |
| `lotes > saldo` | Agotar la diferencia en los lotes, en orden FIFO | 134 (666 unidades, S/ 3966.14) |
| `movimientos ≠ saldo` | Movimiento `reconciliation` por la diferencia | 128 |

El saldo que ve el usuario y los precios no cambian. La conciliación **no comprueba que el saldo sea lo que hay en los estantes**: la última venta del respaldo es del 2026-05-06, así que puede hacer falta un conteo físico antes de abrir (también para el caso `fraccionado`, I2).

`reconcile_stock()` se ejecuta a mano en producción al publicar, tras un respaldo nuevo (§5.2) y con permiso expreso para publicar. Antes se repite el ensayo con ese respaldo.
