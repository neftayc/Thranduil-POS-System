-- Note: products.embedding comes back empty. The lost vectors were filled by scripts/embed-catalog.mjs, deleted in
-- F8-T11; restore it from git history (git show ecee313^:scripts/embed-catalog.mjs) to recompute them.
-- Rollback of 20261213195829_drop_legacy_photo_reading.sql: restores the structures (empty). The caches start empty
-- and the vectors of products.embedding must be computed again; the code that used them is in git history (F8-T11).
alter table public.products add column embedding public.vector(1536);
create index products_embedding_idx on public.products using ivfflat (embedding public.vector_cosine_ops) with (lists = '50');

create table public.image_cache (
  hash text primary key,
  response_json jsonb not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);
create table public.match_cache (
  hash text not null,
  response_json jsonb not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants(id),
  primary key (tenant_id, hash)
);
create index match_cache_tenant_idx on public.match_cache (tenant_id);
alter table public.image_cache enable row level security;
alter table public.match_cache enable row level security;
create policy image_cache_auth on public.image_cache to authenticated using (true) with check (true);
create policy match_cache_auth on public.match_cache to authenticated using (true) with check (true);
create policy app_backend_all on public.image_cache to app_backend using (true) with check (true);
create policy app_backend_all on public.match_cache to app_backend using (true) with check (true);
create policy tenant_guard on public.match_cache as restrictive to app_backend, authenticated
  using (tenant_id = (select public.current_tenant()) and (select public.can_access_tenant()))
  with check (tenant_id = (select public.current_tenant()) and (select public.can_access_tenant()));
alter table public.match_cache rename constraint match_cache_tenant_id_fkey to match_cache_tenant_fk;
grant select, insert, update, delete on public.image_cache, public.match_cache to authenticated, app_backend;

create function public.match_products(query_embedding public.vector, match_threshold double precision default 0.3, match_count integer default 5)
returns table(id uuid, sku text, name text, unit text, sale_price numeric, stock_on_hand numeric, similarity double precision)
language sql stable as $$
  select p.id, p.sku, p.name, p.unit, p.sale_price, p.stock_on_hand, 1 - (p.embedding <=> query_embedding) as similarity
    from products p
   where p.active = true and p.embedding is not null and 1 - (p.embedding <=> query_embedding) > match_threshold
   order by p.embedding <=> query_embedding
   limit match_count;
$$;
revoke all on function public.match_products(public.vector, double precision, integer) from public, anon;
grant execute on function public.match_products(public.vector, double precision, integer) to authenticated, service_role, app_backend;
