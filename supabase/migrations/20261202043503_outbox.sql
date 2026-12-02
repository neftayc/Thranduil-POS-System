-- F1-T15 (D23, arquitectura 8.3): outbox transaccional + entregas por suscriptor + barrido con pg_cron.
--
-- - `outbox_events`: el caso de uso escribe el evento en la MISMA transacción que su efecto (UnitOfWork).
--   `dispatched_at` se marca cuando todas las entregas del evento fueron acusadas.
-- - `outbox_deliveries`: una fila por (evento, suscriptor), única. Lleva intentos, último error, acuse
--   (`acked_at`), reclamo (`claimed_at`, con expiración para recuperar trabajos interrumpidos) y
--   `next_attempt_at` (retroceso entre reintentos). Las filas las crea el publicador en la misma transacción,
--   según los suscriptores registrados en el código para ese tipo de evento.
-- - `tenant_id` sin FK: la tabla de negocios llega en la Fase 2. Política temporal `app_backend_all` como en F1-T14.
-- - `outbox_pending_alert(umbral)`: número y antigüedad de entregas pendientes por encima del umbral (alerta).
-- - Barrido: `pg_cron` ejecuta cada minuto `outbox_trigger_dispatch()`, que llama con `pg_net` a
--   /api/internal/outbox/dispatch. La URL y el secreto se leen de `supabase_vault` (nombres `outbox_dispatch_url` y
--   `outbox_dispatch_secret`); nunca van en la migración. Sin ellos la función no hace nada.
-- - Si `pg_cron` o `pg_net` no están disponibles en el entorno, las tablas se crean igual y el job se omite con un aviso.
--
-- Rollback: supabase/rollbacks/20261202043503_outbox_down.sql

create table public.outbox_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  attempts integer not null default 0,
  last_error text
);

create index outbox_events_undispatched_idx
  on public.outbox_events (created_at)
  where dispatched_at is null;

create table public.outbox_deliveries (
  event_id uuid not null references public.outbox_events (id) on delete cascade,
  subscriber_id text not null,
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  claimed_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  acked_at timestamptz,
  primary key (event_id, subscriber_id)
);

create index outbox_deliveries_pending_idx
  on public.outbox_deliveries (next_attempt_at, created_at)
  where acked_at is null;

alter table public.outbox_events enable row level security;
alter table public.outbox_deliveries enable row level security;

create policy app_backend_all on public.outbox_events
  for all to app_backend using (true) with check (true);
create policy app_backend_all on public.outbox_deliveries
  for all to app_backend using (true) with check (true);

grant select, insert, update, delete on public.outbox_events, public.outbox_deliveries to app_backend;

-- Pending deliveries older than `threshold` (default 5 minutes: the sweep runs every minute, so five missed
-- sweeps). One row: how many are late, the age of the oldest one and the total pending.
create function public.outbox_pending_alert(threshold interval default interval '5 minutes')
returns table (late_count bigint, oldest_age interval, pending_count bigint)
language sql
stable
set search_path = ''
as $$
  select
    count(*) filter (where d.created_at < now() - threshold),
    max(now() - d.created_at) filter (where d.created_at < now() - threshold),
    count(*)
  from public.outbox_deliveries d
  where d.acked_at is null
$$;

-- Called by pg_cron. Reads URL and secret from the vault; does nothing until both exist.
create function public.outbox_trigger_dispatch()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispatch_url text;
  dispatch_secret text;
begin
  select decrypted_secret into dispatch_url
    from vault.decrypted_secrets where name = 'outbox_dispatch_url';
  select decrypted_secret into dispatch_secret
    from vault.decrypted_secrets where name = 'outbox_dispatch_secret';
  if dispatch_url is null or dispatch_secret is null then
    return;
  end if;
  perform net.http_post(
    url := dispatch_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-outbox-secret', dispatch_secret),
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function public.outbox_trigger_dispatch() from public, anon, authenticated, app_backend;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    -- Same name replaces the job, so the migration can be re-applied.
    perform cron.schedule('outbox-dispatch', '* * * * *', 'select public.outbox_trigger_dispatch()');
  else
    raise notice 'pg_cron/pg_net no disponibles: job outbox-dispatch omitido. Crearlo a mano al habilitarlas.';
  end if;
end $$;
