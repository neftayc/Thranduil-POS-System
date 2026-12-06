-- F5-T10: barrido de reservas vencidas (docs/fases/fase-5-compras-inventario.md F5-T10).
--
-- Una reserva vencida deja de contar en el disponible en cuanto pasa `expires_at`. El barrido solo la marca `expired`;
-- el backend publica `ReservationExpired` en la misma transacción. Lo ejecuta cada minuto el tick de pg_cron que ya
-- llama a /api/internal/outbox/dispatch. Es security definer porque el tick no tiene usuario de ningún negocio (RLS).
--
-- Rollback: supabase/rollbacks/20261206162428_reservation_sweep_down.sql

create function public.expire_due_reservations()
returns table (id uuid, tenant_id uuid, product_id uuid, location_id uuid, qty_base numeric, source_type text, source_id uuid)
language sql security definer set search_path = public as $$
  update public.stock_reservations r set status = 'expired', updated_at = now()
  where r.status = 'active' and r.expires_at <= now()
  returning r.id, r.tenant_id, r.product_id, r.location_id, r.qty_base, r.source_type, r.source_id
$$;
revoke execute on function public.expire_due_reservations() from public, anon, authenticated;
grant execute on function public.expire_due_reservations() to app_backend;
