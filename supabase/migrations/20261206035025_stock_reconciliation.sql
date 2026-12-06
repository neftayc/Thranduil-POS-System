-- F5-T4: conciliación de stock a la fuente única (docs/fases/fase-5-compras-inventario.md §5.2).
--
-- La migración solo crea el registro y la función: NO concilia nada al aplicarse. La conciliación se ejecuta a mano
-- después de que el dueño apruebe el informe de F5-T2 (docs/fases/anexos/fase-5-conciliacion.md) y del respaldo (D44):
--   select * from public.reconcile_stock();   -- dentro de begin/rollback para ensayar
-- Corre con la tienda cerrada (ventana de mantenimiento); además bloquea saldos, lotes y movimientos mientras dura.
-- Debe ejecutarse antes de que las rutas usen el dominio de inventario (T7, T9, Fase 6): `issue` rechaza si los lotes no
-- cubren la salida aunque el saldo alcance.
--
-- La verdad es el saldo (inventory_balances). Por cada (negocio, producto, ubicación) descuadrado:
-- - movimientos ≠ saldo → movimiento `reconciliation` por la diferencia, al promedio del saldo;
-- - lotes < saldo → lote `reconciliation` por la diferencia, al último costo de compra o, sin compras, al promedio (D41);
-- - lotes > saldo → se agota la diferencia en los lotes, en orden FIFO;
-- - saldo negativo o ausente → no se toca: queda registrado para un conteo físico (D39).
-- products.stock_on_hand no se corrige (deja de leerse); su diferencia queda en el registro (`product_stock_diff`).
-- Cada ejecución lleva su run_id; las filas informativas ya registradas con los mismos valores no se repiten.

create table public.stock_reconciliation_log (
  id bigint generated always as identity primary key,
  run_id uuid not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  product_id uuid not null,
  location_id uuid not null,
  balance numeric(12,3),
  product_stock numeric(12,3),
  movements numeric(12,3) not null,
  layers numeric(12,3) not null,
  action text not null check (action in ('movement', 'layer_in', 'layer_out', 'negative_balance', 'missing_balance', 'product_stock_diff')),
  qty numeric(12,3),
  unit_cost numeric(12,4),
  movement_id uuid,
  layer_id uuid,
  created_at timestamptz not null default now()
);
alter table public.stock_reconciliation_log enable row level security;
revoke all on public.stock_reconciliation_log from anon, authenticated, service_role;
-- Sin políticas permisivas: solo el dueño de la base (migraciones y respaldo) lo lee. tenant_guard como en toda tabla con negocio.
create policy tenant_guard on public.stock_reconciliation_log as restrictive for all to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant())
  with check (tenant_id = public.current_tenant() and public.can_access_tenant());

create function public.reconcile_stock() returns setof public.stock_reconciliation_log
language plpgsql security definer set search_path = public as $$
declare
  v_run uuid := gen_random_uuid();
  r record;
  v_layer record;
  v_cost numeric;
  v_id uuid;
  v_take numeric;
  v_left numeric;
  v_note text;
begin
  lock table public.inventory_balances, public.stock_cost_layers, public.stock_movements in share row exclusive mode;
  for r in
    with keys as (
      select tenant_id, product_id, location_id from public.inventory_balances
      union select tenant_id, product_id, location_id from public.stock_movements
      union select tenant_id, product_id, location_id from public.stock_cost_layers
    )
    select k.*, b.stock_on_hand as balance, b.avg_cost, p.stock_on_hand as product_stock,
           coalesce((select sum(m.qty) from public.stock_movements m
                     where (m.tenant_id, m.product_id, m.location_id) = (k.tenant_id, k.product_id, k.location_id)), 0) as movements,
           coalesce((select sum(l.qty_remaining) from public.stock_cost_layers l
                     where (l.tenant_id, l.product_id, l.location_id) = (k.tenant_id, k.product_id, k.location_id)), 0) as layers
    from keys k
    join public.products p on p.id = k.product_id
    left join public.inventory_balances b on (b.tenant_id, b.product_id, b.location_id) = (k.tenant_id, k.product_id, k.location_id)
    order by k.tenant_id, k.product_id, k.location_id
  loop
    v_note := case when r.balance is null then 'missing_balance' when r.balance < 0 then 'negative_balance' end;
    if v_note is null then
      if r.movements <> r.balance then
        insert into public.stock_movements (tenant_id, product_id, location_id, movement_type, qty, cost_unit, ref_table)
          values (r.tenant_id, r.product_id, r.location_id, 'reconciliation', r.balance - r.movements, r.avg_cost, 'stock_reconciliation_log')
          returning id into v_id;
        return query insert into public.stock_reconciliation_log (run_id, tenant_id, product_id, location_id, balance, product_stock, movements, layers, action, qty, unit_cost, movement_id)
          values (v_run, r.tenant_id, r.product_id, r.location_id, r.balance, r.product_stock, r.movements, r.layers, 'movement', r.balance - r.movements, r.avg_cost, v_id) returning *;
      end if;

      if r.layers < r.balance then
        select coalesce(
                 (select pi.cost_unit from public.purchase_items pi join public.purchases pu on pu.id = pi.purchase_id
                  where pi.product_id = r.product_id and pu.location_id = r.location_id order by pu.purchase_date desc, pi.created_at desc limit 1),
                 r.avg_cost, 0)
          into v_cost;
        insert into public.stock_cost_layers (tenant_id, product_id, location_id, source, layer_date, qty_in, qty_remaining, cost_unit, note)
          values (r.tenant_id, r.product_id, r.location_id, 'reconciliation', now(), r.balance - r.layers, r.balance - r.layers, v_cost,
                  'Conciliación F5-T4')
          returning id into v_id;
        return query insert into public.stock_reconciliation_log (run_id, tenant_id, product_id, location_id, balance, product_stock, movements, layers, action, qty, unit_cost, layer_id)
          values (v_run, r.tenant_id, r.product_id, r.location_id, r.balance, r.product_stock, r.movements, r.layers, 'layer_in', r.balance - r.layers, v_cost, v_id) returning *;
      elsif r.layers > r.balance then
        v_left := r.layers - r.balance;
        for v_layer in
          select id, qty_remaining, cost_unit from public.stock_cost_layers
          where (tenant_id, product_id, location_id) = (r.tenant_id, r.product_id, r.location_id) and qty_remaining > 0
          order by layer_date, fifo_order
          for update
        loop
          exit when v_left <= 0;
          v_take := least(v_left, v_layer.qty_remaining);
          update public.stock_cost_layers set qty_remaining = qty_remaining - v_take, updated_at = now() where id = v_layer.id;
          v_left := v_left - v_take;
          return query insert into public.stock_reconciliation_log (run_id, tenant_id, product_id, location_id, balance, product_stock, movements, layers, action, qty, unit_cost, layer_id)
            values (v_run, r.tenant_id, r.product_id, r.location_id, r.balance, r.product_stock, r.movements, r.layers, 'layer_out', v_take, v_layer.cost_unit, v_layer.id) returning *;
        end loop;
      end if;

      if r.product_stock is distinct from r.balance and r.location_id = public.default_location_id(r.tenant_id) then
        v_note := 'product_stock_diff';
      end if;
    end if;

    -- Informative row (nothing changes): skipped when the same finding was already logged with the same values.
    if v_note is not null then
      return query insert into public.stock_reconciliation_log (run_id, tenant_id, product_id, location_id, balance, product_stock, movements, layers, action)
        select v_run, r.tenant_id, r.product_id, r.location_id, r.balance, r.product_stock, r.movements, r.layers, v_note
        where not exists (select 1 from public.stock_reconciliation_log g
                          where (g.tenant_id, g.product_id, g.location_id, g.action) = (r.tenant_id, r.product_id, r.location_id, v_note)
                            and g.balance is not distinct from r.balance and g.product_stock is not distinct from r.product_stock)
        returning *;
    end if;
  end loop;
end $$;
revoke execute on function public.reconcile_stock() from public, anon, authenticated, app_backend, service_role;
