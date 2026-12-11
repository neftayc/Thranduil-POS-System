-- F7-T2: indexes for the report queries (ranges by date and aggregation by product), all led by tenant_id.
-- Plain CREATE INDEX: the migration runs in a transaction. With the current volume the lock is brief; publish it
-- outside business hours (D44: backup first).
create index if not exists sales_tenant_sale_date_idx on public.sales (tenant_id, sale_date);
create index if not exists sales_tenant_created_at_idx on public.sales (tenant_id, created_at desc);
create index if not exists sale_items_tenant_product_idx on public.sale_items (tenant_id, product_id);
create index if not exists sale_items_tenant_sale_idx on public.sale_items (tenant_id, sale_id);
create index if not exists sale_returns_tenant_created_at_idx on public.sale_returns (tenant_id, created_at);
create index if not exists purchase_items_tenant_product_idx on public.purchase_items (tenant_id, product_id);
create index if not exists stock_movements_tenant_product_created_idx on public.stock_movements (tenant_id, product_id, created_at);
create index if not exists inventory_count_items_tenant_applied_idx on public.inventory_count_items (tenant_id, applied, applied_at);
create index if not exists sale_cost_allocations_tenant_item_idx on public.sale_cost_allocations (tenant_id, sale_item_id);
create index if not exists products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);
create index if not exists customers_name_trgm_idx on public.customers using gin (name extensions.gin_trgm_ops);
-- Foreign keys of the school lists without an index (R7).
create index if not exists school_list_items_list_idx on public.school_list_items (list_id);
create index if not exists school_list_item_brands_item_idx on public.school_list_item_brands (item_id);
create index if not exists school_list_item_brands_product_idx on public.school_list_item_brands (product_id);
-- The single-column indexes now covered by the tenant-led ones.
drop index if exists public.idx_sale_items_product;
drop index if exists public.idx_sale_items_sale;
