-- F8-T9 (D50): the combo planner becomes the kits module. Its drafts table is renamed and becomes backend-only:
-- the route checks kits.plan and scopes rows to the business and the user.
alter table public.combo_workspaces rename to kit_workspaces;
alter table public.kit_workspaces rename constraint combo_workspaces_pkey to kit_workspaces_pkey;
alter table public.kit_workspaces rename constraint combo_workspaces_combos_check to kit_workspaces_combos_check;
alter table public.kit_workspaces rename constraint combo_workspaces_user_id_fkey to kit_workspaces_user_id_fkey;
alter table public.kit_workspaces rename constraint combo_workspaces_tenant_fk to kit_workspaces_tenant_fk;

drop policy combo_workspaces_select_own on public.kit_workspaces;
drop policy combo_workspaces_insert_own on public.kit_workspaces;
drop policy combo_workspaces_update_own on public.kit_workspaces;
drop policy combo_workspaces_delete_own on public.kit_workspaces;
revoke all on public.kit_workspaces from anon, authenticated;
alter index public.combo_workspaces_tenant_idx rename to kit_workspaces_tenant_idx;
