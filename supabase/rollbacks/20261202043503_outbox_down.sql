-- Rollback de 20261202043503_outbox.sql.
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).
-- Borra los eventos y entregas pendientes: vaciar o despachar antes. Las extensiones pg_cron y pg_net se dejan.

begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'outbox-dispatch';
  end if;
end $$;

drop function if exists public.outbox_trigger_dispatch();
drop function if exists public.outbox_pending_alert(interval);
drop table if exists public.outbox_deliveries;
drop table if exists public.outbox_events;

commit;
