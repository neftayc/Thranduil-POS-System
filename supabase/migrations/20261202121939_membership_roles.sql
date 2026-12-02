-- F2-T3: el rol sale de la membresía del negocio seleccionado, no de profiles.role.
--
-- - user_role() devuelve el rol vigente en el negocio de la sesión (tenant_role(), F2-T2). Las RPC que ya la usan
--   (create_purchase, upsert_product_catalog, ...) y is_owner() quedan por negocio sin cambiar su código.
-- - session_context(): lo que el servidor necesita de la sesión en una sola llamada: negocio seleccionado, rol,
--   permisos concedidos (D57) y los negocios donde la persona tiene membresía activa (selector).
--
-- Rollback: supabase/rollbacks/20261202121939_membership_roles_down.sql

create or replace function public.user_role() returns text
  language sql stable security definer set search_path = '' as $$
  select public.tenant_role()
$$;

create function public.session_context() returns jsonb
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
    ), '[]'::jsonb)
  )
  from ctx
$$;

revoke all on function public.session_context() from public, anon, authenticated, service_role, app_backend;
grant execute on function public.session_context() to authenticated;
