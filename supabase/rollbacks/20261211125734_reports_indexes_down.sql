create index if not exists idx_sale_items_product on public.sale_items (product_id);
create index if not exists idx_sale_items_sale on public.sale_items (sale_id);
drop index if exists public.sales_tenant_sale_date_idx, public.sales_tenant_created_at_idx, public.sale_items_tenant_product_idx,
  public.sale_items_tenant_sale_idx, public.sale_returns_tenant_created_at_idx, public.purchase_items_tenant_product_idx,
  public.stock_movements_tenant_product_created_idx, public.inventory_count_items_tenant_applied_idx,
  public.sale_cost_allocations_tenant_item_idx, public.products_name_trgm_idx, public.customers_name_trgm_idx,
  public.school_list_items_list_idx, public.school_list_item_brands_item_idx, public.school_list_item_brands_product_idx;
