-- F8-T1: the backend activates and deactivates modules of the session's business (settings.manage).
-- tenant_modules has no restrictive tenant_guard, so the write policy itself is limited to the current business.
grant insert, update on public.tenant_modules to app_backend;

create policy app_backend_write on public.tenant_modules
  for all to app_backend
  using (tenant_id = (select public.current_tenant()) and (select public.can_access_tenant()))
  with check (tenant_id = (select public.current_tenant()) and (select public.can_access_tenant()));
