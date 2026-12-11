-- F8-T4 (D18): the sales agent keeps its state in the database instead of files, per business.
-- Records keep the shape of the existing ports (jsonb), so the agent logic does not change.
-- Only the backend reaches these tables. It sets app.tenant_id itself: the agent connector has no user session,
-- so tenant_guard checks the business only (no membership), and authenticated gets no privileges at all.

create table public.agent_requests (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  id uuid not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

create table public.agent_operations (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  id uuid not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

create table public.agent_identifications (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  id uuid not null,
  user_code text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

-- A code can repeat after its identification expired: the lookup takes the latest one.
create index agent_identifications_code_idx on public.agent_identifications (tenant_id, user_code, updated_at desc);

create table public.agent_seller_sessions (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  id uuid not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

do $$
declare t text;
begin
  foreach t in array array['agent_requests', 'agent_operations', 'agent_identifications', 'agent_seller_sessions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to app_backend', t);
    execute format($p$create policy tenant_guard on public.%I as restrictive for all to app_backend
      using (tenant_id = (select public.current_tenant())) with check (tenant_id = (select public.current_tenant()))$p$, t);
    execute format('create policy app_backend_all on public.%I for all to app_backend using (true) with check (true)', t);
  end loop;
end $$;
