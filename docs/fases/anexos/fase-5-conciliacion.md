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

## Pendiente: producción

El descuadre real solo se conoce con datos de producción. Necesita permiso del dueño para leerla, con `pnpm db:refresh` o con la consulta en una sesión de solo lectura. Con ese resultado:

| Caso | Tratamiento propuesto (§5.1) | Decisión del dueño |
|---|---|---|
| `producto ≠ saldo` | Vale `inventory_balances` | Pendiente |
| `lotes < saldo` | Lote `reconciliation` por la diferencia, al costo de D41 | Pendiente |
| `lotes > saldo` | Agotar la diferencia en los lotes, en orden FIFO | Pendiente |
| `movimientos ≠ saldo` | Movimiento `reconciliation` por la diferencia | Pendiente |
| `fraccionado` truncado por el conteo (I2) | Revisar con el dueño; puede requerir un conteo físico | Pendiente |

F5-T4 deja la función `reconcile_stock()` y su registro; se ejecuta a mano en producción solo tras esta aprobación y el respaldo (§5.2).
