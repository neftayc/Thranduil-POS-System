alter table public.memberships
  add column invitation_pending boolean not null default false,
  add constraint memberships_pending_inactive check (not invitation_pending or not active);

-- Preserve the pending state of accounts that have not completed an earlier invitation.
update public.memberships m
set active = false, invitation_pending = true
from auth.users u
where m.user_id = u.id and m.active and u.invited_at is not null
  and (u.email_confirmed_at is null or nullif(u.encrypted_password, '') is null);

-- The server checks the owner's role before calling. Lock the Auth row so membership
-- creation and password setup remain consistent if the email is opened immediately.
create function public.prepare_user_membership(p_tenant_id uuid, p_user_id uuid, p_email text, p_role text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  email_verified boolean;
  password_set boolean;
  membership_active boolean;
  membership_pending boolean;
begin
  select u.email_confirmed_at is not null, nullif(u.encrypted_password, '') is not null
    into strict email_verified, password_set
    from auth.users u
    where u.id = p_user_id and lower(u.email) = lower(p_email) and u.deleted_at is null
    for update;

  insert into public.memberships (tenant_id, user_id, role, active, invitation_pending)
  values (p_tenant_id, p_user_id, p_role, email_verified and password_set, not (email_verified and password_set))
  on conflict (tenant_id, user_id) do nothing;

  if found and email_verified and password_set then
    return 'added';
  end if;

  select m.active, m.invitation_pending into strict membership_active, membership_pending
    from public.memberships m
    where m.tenant_id = p_tenant_id and m.user_id = p_user_id;

  if membership_pending then
    return case when email_verified then 'recovery' else 'invite' end;
  end if;
  return case when membership_active then 'existing' else 'inactive' end;
end;
$$;

revoke execute on function public.prepare_user_membership(uuid, uuid, text, text) from public, anon, authenticated, app_backend;
grant execute on function public.prepare_user_membership(uuid, uuid, text, text) to service_role;

-- Commit password setup and activation together. Keep the trigger function off the Data API.
create schema if not exists private;

create function private.activate_invited_memberships()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.memberships
    set active = true, invitation_pending = false
    where user_id = new.id and invitation_pending;
  return new;
end;
$$;

revoke execute on function private.activate_invited_memberships() from public, anon, authenticated, app_backend, service_role;

create trigger activate_invited_memberships
after update of encrypted_password on auth.users
for each row when (
  new.email_confirmed_at is not null and nullif(new.encrypted_password, '') is not null
  and old.encrypted_password is distinct from new.encrypted_password
)
execute function private.activate_invited_memberships();

create or replace function public.session_context() returns jsonb
language sql stable security definer set search_path = '' as $$
  with ctx as (select public.tenant_role() as role, public.current_tenant() as tenant_id)
  select jsonb_build_object(
    'tenant_id', case when ctx.role is not null then ctx.tenant_id end,
    'role', ctx.role,
    'permissions', coalesce((
      select jsonb_agg(p.permission order by p.permission)
      from public.membership_permissions p
      where ctx.role is not null and p.tenant_id = ctx.tenant_id and p.user_id = auth.uid()
    ), '[]'::jsonb),
    'tenants', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', m.role) order by t.name)
      from public.memberships m
      join public.tenants t on t.id = m.tenant_id
      where m.user_id = auth.uid() and m.active and t.status = 'active'
    ), '[]'::jsonb),
    'password_setup_required', exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.invitation_pending
    )
  )
  from ctx
$$;
