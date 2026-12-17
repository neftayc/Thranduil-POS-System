-- Failed attempts on /vincular, per business and key (client IP, or email + IP), shared by every server instance:
-- counters kept in memory would let an attacker start over on each one. Only the SHA-256 of the key is stored.
create table public.agent_identification_failures (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  key_hash text not null,
  failures integer not null default 1,
  since timestamptz not null default now(),
  primary key (tenant_id, key_hash)
);

alter table public.agent_identification_failures enable row level security;
revoke all on public.agent_identification_failures from public, anon, authenticated;
grant select, insert, update, delete on public.agent_identification_failures to app_backend;
create policy tenant_guard on public.agent_identification_failures as restrictive for all to app_backend
  using (tenant_id = (select public.current_tenant())) with check (tenant_id = (select public.current_tenant()));
create policy app_backend_all on public.agent_identification_failures for all to app_backend using (true) with check (true);
