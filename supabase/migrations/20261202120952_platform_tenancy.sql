-- F2-T2: tablas y funciones de plataforma (aditiva). Las tablas de negocio no cambian.
--
-- - El negocio #1 (papelería) usa el id de D47 y recibe una membresía por cada perfil existente.
-- - La selección de negocio pertenece a la sesión de Auth (D64): `session_tenants`. Sin fila, una persona con una
--   sola membresía activa queda seleccionada en ese negocio; con varias, elige.
-- - El hook de token emite `tenant_id` y `tenant_role` de esa selección. RLS lo contrasta en cada consulta con la
--   selección vigente, así que un token anterior o una membresía suspendida no sirven.
-- - `tenant_for_insert()` es el DEFAULT de `tenant_id` en F2-T4: sin negocio en la sesión (rutas service-role, RPC
--   antiguas) usa `platform_config.fallback_tenant_id`, que se borra en la puerta del segundo negocio (§1.2).
-- - `platform_admins` y `platform_config` no son accesibles por la API.
--
-- Rollback: supabase/rollbacks/20261202120952_platform_tenancy_down.sql

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  business_type text not null,
  plan text not null default 'free',
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);

create table public.memberships (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'cashier')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.membership_permissions (
  tenant_id uuid not null,
  user_id uuid not null,
  permission text not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id, permission),
  foreign key (tenant_id, user_id) references public.memberships (tenant_id, user_id) on delete cascade
);

-- Selección de negocio por sesión de Auth: se borra con la sesión o con la membresía.
create table public.session_tenants (
  session_id uuid primary key references auth.sessions (id) on delete cascade,
  user_id uuid not null,
  tenant_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, user_id) references public.memberships (tenant_id, user_id) on delete cascade
);
create index session_tenants_membership_idx on public.session_tenants (tenant_id, user_id);

create table public.tenant_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  currency text not null default 'PEN',
  timezone text not null default 'America/Lima',
  locale text not null default 'es-PE',
  default_tax_rate numeric(6, 4) not null default 0.18,
  price_includes_tax boolean not null default true,
  money_decimals smallint not null default 2,
  quantity_decimals smallint not null default 3,
  updated_at timestamptz not null default now()
);

create table public.tenant_modules (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  module_id text not null,
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  enabled_at timestamptz not null default now(),
  primary key (tenant_id, module_id)
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  kind text not null default 'store' check (kind in ('store', 'warehouse')),
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index locations_one_default_idx on public.locations (tenant_id) where is_default;

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Fila única.
create table public.platform_config (
  id boolean primary key default true check (id),
  fallback_tenant_id uuid references public.tenants (id)
);

-- ---------------------------------------------------------------------------------------------------------------
-- Funciones. Las que leen membresías son SECURITY DEFINER: las políticas las usan sin recursión.
-- ---------------------------------------------------------------------------------------------------------------

-- Negocio de la transacción: el fijado por el backend (set_config) o el claim del JWT. Estricta: es la de RLS.
create function public.current_tenant() returns uuid
  language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('app.tenant_id', true), '')::uuid,
    nullif(auth.jwt() ->> 'tenant_id', '')::uuid
  )
$$;

create function public.current_app_user() returns uuid
  language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('app.user_id', true), '')::uuid, auth.uid())
$$;

-- Rol de una membresía activa en un negocio activo; NULL si no la hay.
create function public.membership_role(p_user uuid, p_tenant uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select m.role
  from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = p_user and m.tenant_id = p_tenant and m.active and t.status = 'active'
$$;

-- Negocio seleccionado en una sesión de Auth. Con fila, solo esa (NULL si la membresía o el negocio ya no están
-- activos); sin fila, la única membresía activa de la persona.
create function public.session_tenant(p_user uuid, p_session uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.session_tenants s where s.session_id = p_session) then (
      select s.tenant_id from public.session_tenants s
      where s.session_id = p_session and s.user_id = p_user
        and public.membership_role(p_user, s.tenant_id) is not null
    )
    else (
      select (array_agg(m.tenant_id))[1]
      from public.memberships m
      join public.tenants t on t.id = m.tenant_id
      where m.user_id = p_user and m.active and t.status = 'active'
      having count(*) = 1
    )
  end
$$;

-- Rol vigente del usuario en el negocio de la transacción, o NULL si no puede operar en él.
-- Backend (set_config): membresía activa. PostgREST (JWT): además, el claim debe ser la selección vigente de la sesión.
create function public.tenant_role() returns text
  language sql stable security definer set search_path = '' as $$
  select public.membership_role(public.current_app_user(), public.current_tenant())
  where nullif(current_setting('app.tenant_id', true), '') is not null
     or public.current_tenant() = public.session_tenant(auth.uid(), nullif(auth.jwt() ->> 'session_id', '')::uuid)
$$;

create function public.can_access_tenant() returns boolean
  language sql stable set search_path = '' as $$
  select public.tenant_role() is not null
$$;

create function public.has_tenant_role(roles text[]) returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(public.tenant_role() = any (roles), false)
$$;

-- Solo para el DEFAULT de tenant_id (F2-T4): sin negocio en la sesión, el de respaldo de negocio único.
create function public.tenant_for_insert() returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := coalesce(
    public.current_tenant(),
    (select c.fallback_tenant_id from public.platform_config c)
  );
begin
  if v_tenant is null then
    raise exception 'tenant_for_insert: no hay negocio en la sesión' using errcode = '42501';
  end if;
  return v_tenant;
end
$$;

-- Custom Access Token Hook de Supabase Auth: emite el negocio seleccionado en la sesión y su rol.
-- Sin selección emite solo la identidad (cuenta y selector).
create function public.custom_access_token_hook(event jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (event ->> 'user_id')::uuid;
  v_tenant uuid := public.session_tenant(v_user, nullif(event -> 'claims' ->> 'session_id', '')::uuid);
  v_claims jsonb := (event -> 'claims') - 'tenant_id' - 'tenant_role';
begin
  if v_tenant is not null then
    v_claims := v_claims || jsonb_build_object(
      'tenant_id', v_tenant,
      'tenant_role', public.membership_role(v_user, v_tenant)
    );
  end if;
  return jsonb_build_object('claims', v_claims);
end
$$;

-- Supabase concede EXECUTE por defecto a anon, authenticated y service_role, y F1-T14 a app_backend.
revoke all on function
  public.current_tenant(), public.current_app_user(), public.membership_role(uuid, uuid),
  public.session_tenant(uuid, uuid), public.tenant_role(), public.can_access_tenant(),
  public.has_tenant_role(text[]), public.tenant_for_insert(), public.custom_access_token_hook(jsonb)
  from public, anon, authenticated, service_role, app_backend;

grant execute on function
  public.current_tenant(), public.current_app_user(), public.tenant_role(), public.can_access_tenant(),
  public.has_tenant_role(text[]), public.tenant_for_insert()
  to authenticated, service_role, app_backend;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------------------------------------------
-- RLS y permisos. Solo lectura por la API, salvo la selección propia de la sesión.
-- ---------------------------------------------------------------------------------------------------------------

alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_permissions enable row level security;
alter table public.session_tenants enable row level security;
alter table public.tenant_settings enable row level security;
alter table public.tenant_modules enable row level security;
alter table public.locations enable row level security;
alter table public.platform_admins enable row level security;
alter table public.platform_config enable row level security;

revoke all on
  public.tenants, public.memberships, public.membership_permissions, public.session_tenants,
  public.tenant_settings, public.tenant_modules, public.locations, public.platform_admins, public.platform_config
  from anon, authenticated, app_backend;

grant select on
  public.tenants, public.memberships, public.membership_permissions,
  public.tenant_settings, public.tenant_modules, public.locations
  to authenticated, app_backend;
grant select, insert, update, delete on public.session_tenants to authenticated;

-- Los negocios donde la persona tiene membresía (selector).
create policy tenants_member on public.tenants for select to authenticated, app_backend
  using (id in (select m.tenant_id from public.memberships m where m.user_id = public.current_app_user()));

-- Las propias, y todas las del negocio actual para su dueño.
create policy memberships_read on public.memberships for select to authenticated, app_backend
  using (
    user_id = public.current_app_user()
    or (tenant_id = public.current_tenant() and public.has_tenant_role('{owner}'))
  );

create policy membership_permissions_read on public.membership_permissions for select to authenticated, app_backend
  using (
    tenant_id = public.current_tenant()
    and (user_id = public.current_app_user() or public.has_tenant_role('{owner}'))
  );

create policy tenant_settings_member on public.tenant_settings for select to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant());
create policy tenant_modules_member on public.tenant_modules for select to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant());
create policy locations_member on public.locations for select to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant());

-- Solo la sesión que hace la petición, y solo hacia una membresía activa.
create policy session_tenants_own on public.session_tenants for all to authenticated
  using (user_id = auth.uid() and session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid)
  with check (
    user_id = auth.uid()
    and session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    and exists (
      select 1 from public.memberships m join public.tenants t on t.id = m.tenant_id
      where m.tenant_id = session_tenants.tenant_id and m.user_id = auth.uid() and m.active and t.status = 'active'
    )
  );

-- El hook corre como supabase_auth_admin y lee por funciones SECURITY DEFINER: no necesita tablas.

-- ---------------------------------------------------------------------------------------------------------------
-- Datos: el negocio #1 (D47) con su configuración, módulos, ubicación y las membresías de los perfiles actuales.
-- ---------------------------------------------------------------------------------------------------------------

insert into public.tenants (id, slug, name, business_type)
values ('00000000-0000-0000-0000-000000000001', 'papeleria-kuska', 'Papelería Kuska', 'papeleria');

insert into public.tenant_settings (tenant_id) values ('00000000-0000-0000-0000-000000000001');

insert into public.tenant_modules (tenant_id, module_id)
values
  ('00000000-0000-0000-0000-000000000001', 'papeleria'),
  ('00000000-0000-0000-0000-000000000001', 'kits'),
  ('00000000-0000-0000-0000-000000000001', 'agent');

insert into public.locations (tenant_id, name, is_default)
values ('00000000-0000-0000-0000-000000000001', 'Tienda', true);

insert into public.platform_config (fallback_tenant_id) values ('00000000-0000-0000-0000-000000000001');

insert into public.memberships (tenant_id, user_id, role)
select '00000000-0000-0000-0000-000000000001', p.id, p.role from public.profiles p;

-- platform_admins queda vacía: los operadores de plataforma se dan de alta a mano, por UUID (§7.3).
