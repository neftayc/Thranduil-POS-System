-- Rollback de 20261202120952_platform_tenancy.sql (F2-T2).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).
-- Antes, desactivar el Custom Access Token Hook (panel de Supabase o supabase/config.toml).

begin;

drop function if exists public.custom_access_token_hook(jsonb);
drop function if exists public.tenant_for_insert();
drop function if exists public.has_tenant_role(text[]);
drop function if exists public.can_access_tenant();
drop function if exists public.tenant_role();
drop function if exists public.session_tenant(uuid, uuid);
drop function if exists public.membership_role(uuid, uuid);
drop function if exists public.current_app_user();
drop function if exists public.current_tenant();

drop table if exists public.platform_config;
drop table if exists public.platform_admins;
drop table if exists public.locations;
drop table if exists public.tenant_modules;
drop table if exists public.tenant_settings;
drop table if exists public.session_tenants;
drop table if exists public.membership_permissions;
drop table if exists public.memberships;
drop table if exists public.tenants;

commit;
