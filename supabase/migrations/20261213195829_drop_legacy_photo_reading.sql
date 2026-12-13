-- F8-T11: the photo reading of school lists now goes through the shared AI provider and search_products_hybrid
-- (vertical papelería). The legacy reading (server/utils/aiLogic.ts) and what only it used are removed: its two
-- caches, the match_products function and the products.embedding vectors with their ivfflat index (the only
-- embeddings index left is product_search_index's). Rollback: supabase/rollbacks/20261213195829_drop_legacy_photo_reading_down.sql.
drop function public.match_products(public.vector, double precision, integer);
drop table public.image_cache;
drop table public.match_cache;
drop index public.products_embedding_idx;
alter table public.products drop column embedding;
