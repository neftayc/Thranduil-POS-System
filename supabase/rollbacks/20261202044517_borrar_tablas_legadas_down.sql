-- Rollback de 20261202044517_borrar_tablas_legadas.sql: recrea la ESTRUCTURA vacía de las tablas borradas (sin datos).
-- Los datos solo se recuperan desde el respaldo tomado antes de la migración (pnpm db:backup, D44).
-- Se recrean sin acceso para anon/authenticated, como quedaron tras F0-T7/T7b.

begin;

CREATE TABLE IF NOT EXISTS "public"."import_batches" (
    "batch_code" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);
ALTER TABLE ONLY "public"."import_batches"
    ADD CONSTRAINT "import_batches_pkey" PRIMARY KEY ("batch_code");
alter table public.import_batches enable row level security;
revoke all on public.import_batches from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."stg_compras_ayrampo_import" (
    "supplier_name" "text",
    "supplier_code" "text",
    "purchase_batch" "text",
    "product_sku" "text",
    "product_name" "text",
    "unit" "text",
    "qty" numeric,
    "cost_unit" numeric,
    "total_cost" numeric,
    "etiqueta_nuevo" "text"
);
alter table public.stg_compras_ayrampo_import enable row level security;
revoke all on public.stg_compras_ayrampo_import from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."stg_compras_tania_import" (
    "supplier_name" "text",
    "supplier_code" "text",
    "purchase_batch" "text",
    "product_sku" "text",
    "product_name" "text",
    "unit" "text",
    "qty" numeric,
    "cost_unit" numeric,
    "total_cost" numeric,
    "etiqueta_nuevo" "text"
);
alter table public.stg_compras_tania_import enable row level security;
revoke all on public.stg_compras_tania_import from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."stg_productos_import" (
    "sku" "text",
    "producto" "text",
    "tipo" "text",
    "marca" "text",
    "unidad" "text",
    "precio_venta_referencia" numeric,
    "costo_referencia" numeric,
    "etiqueta_nuevo" "text"
);
alter table public.stg_productos_import enable row level security;
revoke all on public.stg_productos_import from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."stg_stock_actual_hoja2_import" (
    "product_sku" "text",
    "product_name" "text",
    "brand" "text",
    "tipo" "text",
    "unit" "text",
    "stock_current" numeric
);
alter table public.stg_stock_actual_hoja2_import enable row level security;
revoke all on public.stg_stock_actual_hoja2_import from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."stg_ventas_hoja2_import" (
    "sale_ref" "text",
    "customer_code" "text",
    "customer_name" "text",
    "product_sku" "text",
    "product_name" "text",
    "brand" "text",
    "tipo" "text",
    "unit" "text",
    "qty" numeric,
    "price_unit" numeric,
    "line_total" numeric,
    "cost_total" numeric,
    "profit_total" numeric,
    "weeks" "text"
);
alter table public.stg_ventas_hoja2_import enable row level security;
revoke all on public.stg_ventas_hoja2_import from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."stg_ventas_hoja2_zero_import" (
    "product_sku" "text",
    "product_name" "text",
    "brand" "text",
    "tipo" "text",
    "unit" "text",
    "customer_code" "text",
    "customer_name" "text",
    "week_ref" "text",
    "qty" numeric,
    "price_unit" numeric,
    "cost_unit" numeric,
    "sales_total" numeric,
    "cost_total" numeric,
    "profit_total" numeric
);
alter table public.stg_ventas_hoja2_zero_import enable row level security;
revoke all on public.stg_ventas_hoja2_zero_import from anon, authenticated;

CREATE TABLE IF NOT EXISTS "public"."whatsapp_sessions" (
    "phone_number" "text" NOT NULL,
    "state" "text" DEFAULT 'WAITING_LIST'::"text" NOT NULL,
    "draft_cart" "jsonb" DEFAULT '{}'::"jsonb",
    "last_interaction" timestamp with time zone DEFAULT "now"(),
    "created_at" timestamp with time zone DEFAULT "now"(),
    "current_order_id" "uuid",
    "preferences" "jsonb" DEFAULT '{}'::"jsonb",
    "school_selection" "jsonb" DEFAULT '{}'::"jsonb"
);
ALTER TABLE ONLY "public"."whatsapp_sessions"
    ADD CONSTRAINT "whatsapp_sessions_pkey" PRIMARY KEY ("phone_number");
ALTER TABLE ONLY "public"."whatsapp_sessions"
    ADD CONSTRAINT "whatsapp_sessions_current_order_id_fkey" FOREIGN KEY ("current_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE SET NULL;
alter table public.whatsapp_sessions enable row level security;
revoke all on public.whatsapp_sessions from anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."update_whatsapp_last_interaction"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.last_interaction = NOW();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER "trg_update_whatsapp_last_interaction" BEFORE UPDATE ON "public"."whatsapp_sessions" FOR EACH ROW EXECUTE FUNCTION "public"."update_whatsapp_last_interaction"();

create policy "Service role can do all on whatsapp_sessions" on public.whatsapp_sessions to service_role using (true) with check (true);

commit;
