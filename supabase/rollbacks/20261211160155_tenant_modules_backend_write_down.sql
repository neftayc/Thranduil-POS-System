drop policy if exists app_backend_write on public.tenant_modules;
revoke insert, update on public.tenant_modules from app_backend;
