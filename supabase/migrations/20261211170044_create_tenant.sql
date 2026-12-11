-- F8-T12: creating a business. The backend cannot write tenants, settings, locations or memberships (they decide who
-- belongs where), so this definer function creates the business with its owner, settings, main location and
-- document series. The business-type template (units, categories, payment methods, modules) is loaded afterwards
-- by the createTenant use case, inside the same transaction and already acting as the new owner.
create function public.create_tenant(p_slug text, p_name text, p_business_type text, p_owner uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.tenants (slug, name, business_type, created_by)
  values (p_slug, p_name, p_business_type, p_owner)
  returning id into v_id;
  insert into public.tenant_settings (tenant_id) values (v_id);
  insert into public.locations (tenant_id, name, is_default) values (v_id, 'Tienda', true);
  insert into public.memberships (tenant_id, user_id, role) values (v_id, p_owner, 'owner');
  insert into public.document_series (tenant_id, doc_type, series)
  values (v_id, 'ticket', 'T001'), (v_id, 'return_note', 'D001'), (v_id, 'order', 'P001');
  return v_id;
end $$;

revoke all on function public.create_tenant(text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_tenant(text, text, text, uuid) to app_backend;
