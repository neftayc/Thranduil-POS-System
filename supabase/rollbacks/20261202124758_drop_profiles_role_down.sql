-- Rollback de 20261202124758_drop_profiles_role.sql (F2-T10).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).
-- Recupera profiles.role desde la membresía del negocio #1; handle_new_user sigue creando solo el perfil.

alter table public.profiles add column role text not null default 'cashier'
  check (role in ('owner', 'manager', 'cashier'));

update public.profiles p set role = m.role
from public.memberships m
where m.user_id = p.id and m.tenant_id = '00000000-0000-0000-0000-000000000001';
