-- F8-T5 (D54): each business connects its agent with its own credential. Only the token's SHA-256 is stored; the
-- token is shown once when created. The business comes from the credential, never from the request.

create table public.agent_credentials (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  token_hash text not null unique,
  label text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

alter table public.agent_credentials enable row level security;
revoke all on public.agent_credentials from public, anon, authenticated;
grant select, insert, update on public.agent_credentials to app_backend;
create policy tenant_guard on public.agent_credentials as restrictive for all to app_backend
  using (tenant_id = (select public.current_tenant()) and (select public.can_access_tenant()))
  with check (tenant_id = (select public.current_tenant()) and (select public.can_access_tenant()));
create policy app_backend_all on public.agent_credentials for all to app_backend using (true) with check (true);

-- Business of an active credential, looked up before any business is known (the connector has no session).
create function public.agent_credential_tenant(p_token_hash text) returns uuid
language sql stable security definer set search_path = '' as $$
  select tenant_id from public.agent_credentials where token_hash = p_token_hash and revoked_at is null
$$;

-- Business of a pending seller identification, for /vincular (a public page: the code is the only input).
-- Businesses with a pending, unexpired identification under this code (expires_at is epoch ms). Codes are unique
-- per business only: the caller treats more than one business as an invalid code, never picks one.
create function public.agent_identification_tenant(p_user_code text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct tenant_id from public.agent_identifications
  where user_code = p_user_code and data->>'status' = 'pending'
    and (data->>'expires_at')::bigint > (extract(epoch from now()) * 1000)::bigint
$$;

revoke all on function public.agent_credential_tenant(text) from public, anon, authenticated;
revoke all on function public.agent_identification_tenant(text) from public, anon, authenticated;
grant execute on function public.agent_credential_tenant(text) to app_backend;
grant execute on function public.agent_identification_tenant(text) to app_backend;
