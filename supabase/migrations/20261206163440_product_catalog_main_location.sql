-- F5-T11/T14: product_catalog lee el saldo de la ubicación principal. Antes cruzaba inventory_balances solo por
-- producto: con una segunda ubicación (transferencias, F5-T11) duplicaba el producto. Misma definición y columnas;
-- solo cambia el join del saldo.
--
-- Rollback: supabase/rollbacks/20261206163440_product_catalog_main_location_down.sql

create or replace view public.product_catalog with (security_invoker = true) as
 SELECT p.id,
    p.sku,
    p.name,
    p.description,
    p.brand,
    COALESCE(pcat.name, p.product_type) AS product_type,
    p.unit,
    p.barcode,
    p.tax_code,
    p.taxable,
    p.active,
    COALESCE(cp.sale_price, p.sale_price, (0)::numeric) AS sale_price,
    COALESCE(inv.stock_on_hand, p.stock_on_hand, (0)::numeric) AS stock_on_hand,
    COALESCE(pcost.avg_purchase_cost, inv.avg_cost, p.avg_cost, (0)::numeric) AS avg_cost,
    COALESCE(inv.min_stock, p.min_stock, (0)::numeric) AS min_stock,
    cp.currency,
    p.created_at,
    p.updated_at,
    COALESCE(pcost.last_purchase_cost, (0)::numeric) AS last_purchase_cost,
    COALESCE(fifo.fifo_stock_qty, (0)::numeric) AS fifo_stock_qty,
    COALESCE(fifo.fifo_stock_value, (0)::numeric) AS fifo_stock_value,
    COALESCE(fifo.fifo_next_cost, (0)::numeric) AS fifo_next_cost,
    COALESCE(uom.needs_presentation_setup, false) AS needs_presentation_setup,
    COALESCE(uom.missing_purchase_units, ARRAY[]::text[]) AS missing_purchase_units,
    COALESCE(fifo.fifo_next_qty, (0)::numeric) AS fifo_next_qty,
    p.category_id,
    pcat.code AS category_code,
    pcat.name AS category_name
   FROM ((((((products p
     LEFT JOIN product_categories pcat ON ((pcat.id = p.category_id)))
     LEFT JOIN LATERAL ( SELECT pp.sale_price,
            pp.currency
           FROM product_prices pp
          WHERE ((pp.product_id = p.id) AND (pp.price_list = 'retail'::text) AND (pp.is_current = true))
          ORDER BY pp.valid_from DESC, pp.created_at DESC
         LIMIT 1) cp ON (true))
     LEFT JOIN LATERAL ( WITH base_unit AS (
                 SELECT COALESCE(resolve_uom_code(p.unit), normalize_uom_code(p.unit), 'unidad'::text) AS base_unit_code
                ), purchase_units AS (
                 SELECT DISTINCT COALESCE(resolve_uom_code(pi.unit_name), normalize_uom_code(pi.unit_name), 'unidad'::text) AS unit_code
                   FROM purchase_items pi
                  WHERE (pi.product_id = p.id)
                ), missing AS (
                 SELECT pu.unit_code
                   FROM (purchase_units pu
                     CROSS JOIN base_unit bu)
                  WHERE ((pu.unit_code <> bu.base_unit_code) AND (NOT (EXISTS ( SELECT 1
                           FROM product_unit_conversions puc
                          WHERE ((puc.product_id = p.id) AND (COALESCE(resolve_uom_code(puc.unit_name), normalize_uom_code(puc.unit_name), 'unidad'::text) = pu.unit_code) AND (puc.is_active = true))))))
                )
         SELECT ( SELECT (count(*) > 0)
                   FROM missing) AS needs_presentation_setup,
            COALESCE(( SELECT array_agg(m.unit_code ORDER BY m.unit_code) AS array_agg
                   FROM missing m), ARRAY[]::text[]) AS missing_purchase_units) uom ON (true))
     LEFT JOIN LATERAL ( WITH pi_norm AS (
                 SELECT pi.id,
                    COALESCE(pi.total_cost, (0)::numeric) AS total_cost,
                    COALESCE(pi.cost_unit, (0)::numeric) AS cost_unit_base,
                    COALESCE(pi.qty, (0)::numeric) AS qty_base_recorded,
                    COALESCE(pi.qty_uom, (0)::numeric) AS qty_uom_recorded,
                    COALESCE(pi.factor_to_base, (0)::numeric) AS factor_item,
                    COALESCE(puc.factor_to_base, (0)::numeric) AS factor_catalog,
                    COALESCE(resolve_uom_code(pi.unit_name), normalize_uom_code(pi.unit_name), 'unidad'::text) AS unit_code,
                    COALESCE(resolve_uom_code(p.unit), normalize_uom_code(p.unit), 'unidad'::text) AS base_unit_code,
                    COALESCE(pu.purchase_date, pu.created_at, pi.created_at, now()) AS purchase_dt,
                    COALESCE(pi.created_at, pu.created_at, now()) AS item_dt
                   FROM ((purchase_items pi
                     JOIN purchases pu ON ((pu.id = pi.purchase_id)))
                     LEFT JOIN product_unit_conversions puc ON (((puc.product_id = pi.product_id) AND (COALESCE(resolve_uom_code(puc.unit_name), normalize_uom_code(puc.unit_name), 'unidad'::text) = COALESCE(resolve_uom_code(pi.unit_name), normalize_uom_code(pi.unit_name), 'unidad'::text)) AND (puc.is_active = true))))
                  WHERE (pi.product_id = p.id)
                ), pi_calc AS (
                 SELECT pi_norm.id,
                    pi_norm.total_cost,
                    pi_norm.cost_unit_base,
                    pi_norm.purchase_dt,
                    pi_norm.item_dt,
                    pi_norm.qty_uom_recorded,
                        CASE
                            WHEN (pi_norm.unit_code = pi_norm.base_unit_code) THEN (1)::numeric
                            WHEN (pi_norm.factor_catalog > (0)::numeric) THEN pi_norm.factor_catalog
                            ELSE NULL::numeric
                        END AS factor_effective
                   FROM pi_norm
                ), pi_metrics AS (
                 SELECT pi_calc.id,
                    pi_calc.total_cost,
                    pi_calc.purchase_dt,
                    pi_calc.item_dt,
                        CASE
                            WHEN ((pi_calc.qty_uom_recorded > (0)::numeric) AND (pi_calc.factor_effective > (0)::numeric)) THEN (pi_calc.qty_uom_recorded * pi_calc.factor_effective)
                            ELSE (0)::numeric
                        END AS qty_base_effective,
                        CASE
                            WHEN (
                            CASE
                                WHEN ((pi_calc.qty_uom_recorded > (0)::numeric) AND (pi_calc.factor_effective > (0)::numeric)) THEN (pi_calc.qty_uom_recorded * pi_calc.factor_effective)
                                ELSE (0)::numeric
                            END > (0)::numeric) THEN round((pi_calc.total_cost /
                            CASE
                                WHEN ((pi_calc.qty_uom_recorded > (0)::numeric) AND (pi_calc.factor_effective > (0)::numeric)) THEN (pi_calc.qty_uom_recorded * pi_calc.factor_effective)
                                ELSE (1)::numeric
                            END), 4)
                            ELSE pi_calc.cost_unit_base
                        END AS cost_unit_effective
                   FROM pi_calc
                )
         SELECT
                CASE
                    WHEN (sum(pi_metrics.qty_base_effective) > (0)::numeric) THEN round((sum(pi_metrics.total_cost) / sum(pi_metrics.qty_base_effective)), 4)
                    ELSE NULL::numeric
                END AS avg_purchase_cost,
            ( SELECT m.cost_unit_effective
                   FROM pi_metrics m
                  ORDER BY m.purchase_dt DESC, m.item_dt DESC, m.id DESC
                 LIMIT 1) AS last_purchase_cost
           FROM pi_metrics) pcost ON (true))
     LEFT JOIN LATERAL ( WITH base_unit AS (
                 SELECT COALESCE(resolve_uom_code(p.unit), normalize_uom_code(p.unit), 'unidad'::text) AS base_unit_code
                ), purchase_raw AS (
                 SELECT pi.id,
                    COALESCE(pu.purchase_date, pu.created_at, pi.created_at, now()) AS purchase_dt,
                    COALESCE(pi.created_at, pu.created_at, now()) AS item_dt,
                    COALESCE(pi.total_cost, (0)::numeric) AS total_cost,
                    COALESCE(pi.qty_uom, (0)::numeric) AS qty_uom_raw,
                    COALESCE(resolve_uom_code(pi.unit_name), normalize_uom_code(pi.unit_name), 'unidad'::text) AS unit_code,
                    COALESCE(puc.factor_to_base, (0)::numeric) AS factor_catalog,
                    bu.base_unit_code
                   FROM (((purchase_items pi
                     JOIN purchases pu ON ((pu.id = pi.purchase_id)))
                     CROSS JOIN base_unit bu)
                     LEFT JOIN product_unit_conversions puc ON (((puc.product_id = pi.product_id) AND (COALESCE(resolve_uom_code(puc.unit_name), normalize_uom_code(puc.unit_name), 'unidad'::text) = COALESCE(resolve_uom_code(pi.unit_name), normalize_uom_code(pi.unit_name), 'unidad'::text)) AND (puc.is_active = true))))
                  WHERE (pi.product_id = p.id)
                ), purchase_metrics AS (
                 SELECT pr.id,
                    pr.purchase_dt,
                    pr.item_dt,
                        CASE
                            WHEN (pr.unit_code = pr.base_unit_code) THEN (1)::numeric
                            WHEN (pr.factor_catalog > (0)::numeric) THEN pr.factor_catalog
                            ELSE NULL::numeric
                        END AS factor_effective,
                    pr.qty_uom_raw,
                    pr.total_cost
                   FROM purchase_raw pr
                ), purchase_layers AS (
                 SELECT pm.id,
                    pm.purchase_dt,
                    pm.item_dt,
                    (pm.qty_uom_raw * pm.factor_effective) AS qty_base_effective,
                        CASE
                            WHEN ((pm.qty_uom_raw * pm.factor_effective) > (0)::numeric) THEN round((pm.total_cost / (pm.qty_uom_raw * pm.factor_effective)), 4)
                            ELSE (0)::numeric
                        END AS cost_base_effective
                   FROM purchase_metrics pm
                  WHERE ((pm.factor_effective > (0)::numeric) AND (pm.qty_uom_raw > (0)::numeric))
                ), sales_raw AS (
                 SELECT si.id,
                    COALESCE(s.sale_date, s.created_at, si.created_at, now()) AS sale_dt,
                    COALESCE(si.qty_uom, (0)::numeric) AS qty_uom_raw,
                    COALESCE(resolve_uom_code(si.unit_name), normalize_uom_code(si.unit_name), 'unidad'::text) AS unit_code,
                    COALESCE(puc.factor_to_base, (0)::numeric) AS factor_catalog,
                    bu.base_unit_code
                   FROM (((sale_items si
                     JOIN sales s ON ((s.id = si.sale_id)))
                     CROSS JOIN base_unit bu)
                     LEFT JOIN product_unit_conversions puc ON (((puc.product_id = si.product_id) AND (COALESCE(resolve_uom_code(puc.unit_name), normalize_uom_code(puc.unit_name), 'unidad'::text) = COALESCE(resolve_uom_code(si.unit_name), normalize_uom_code(si.unit_name), 'unidad'::text)) AND (puc.is_active = true))))
                  WHERE (si.product_id = p.id)
                ), sales_metrics AS (
                 SELECT sr.id,
                    sr.sale_dt,
                        CASE
                            WHEN (sr.unit_code = sr.base_unit_code) THEN (1)::numeric
                            WHEN (sr.factor_catalog > (0)::numeric) THEN sr.factor_catalog
                            ELSE NULL::numeric
                        END AS factor_effective,
                    sr.qty_uom_raw
                   FROM sales_raw sr
                ), sold_total AS (
                 SELECT COALESCE(sum((sm.qty_uom_raw * sm.factor_effective)), (0)::numeric) AS qty_sold_base
                   FROM sales_metrics sm
                  WHERE ((sm.factor_effective > (0)::numeric) AND (sm.qty_uom_raw > (0)::numeric))
                ), purchase_ranked AS (
                 SELECT pl.id,
                    pl.purchase_dt,
                    pl.item_dt,
                    pl.qty_base_effective,
                    pl.cost_base_effective,
                    sum(pl.qty_base_effective) OVER (ORDER BY pl.purchase_dt, pl.item_dt, pl.id) AS purchased_cum,
                    COALESCE(sum(pl.qty_base_effective) OVER (ORDER BY pl.purchase_dt, pl.item_dt, pl.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), (0)::numeric) AS purchased_cum_prev
                   FROM purchase_layers pl
                ), layer_remaining AS (
                 SELECT pr.purchase_dt,
                    pr.item_dt,
                    pr.id,
                    pr.cost_base_effective,
                    GREATEST((0)::numeric, (pr.qty_base_effective - GREATEST((0)::numeric, LEAST(pr.qty_base_effective, (st.qty_sold_base - pr.purchased_cum_prev))))) AS qty_remaining_effective
                   FROM (purchase_ranked pr
                     CROSS JOIN sold_total st)
                )
         SELECT (COALESCE(sum(lr.qty_remaining_effective), (0)::numeric))::numeric(12,3) AS fifo_stock_qty,
            (COALESCE(sum((lr.qty_remaining_effective * lr.cost_base_effective)), (0)::numeric))::numeric(14,4) AS fifo_stock_value,
            (( SELECT lr2.cost_base_effective
                   FROM layer_remaining lr2
                  WHERE (lr2.qty_remaining_effective > (0)::numeric)
                  ORDER BY lr2.purchase_dt, lr2.item_dt, lr2.id
                 LIMIT 1))::numeric(12,4) AS fifo_next_cost,
            (( SELECT lr2.qty_remaining_effective
                   FROM layer_remaining lr2
                  WHERE (lr2.qty_remaining_effective > (0)::numeric)
                  ORDER BY lr2.purchase_dt, lr2.item_dt, lr2.id
                 LIMIT 1))::numeric(12,3) AS fifo_next_qty
           FROM layer_remaining lr) fifo ON (true))
     LEFT JOIN inventory_balances inv ON (((inv.product_id = p.id) AND (inv.location_id = default_location_id(p.tenant_id)))));
