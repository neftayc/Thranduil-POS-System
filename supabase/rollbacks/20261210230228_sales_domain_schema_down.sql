-- Rollback de 20261210230228_sales_domain_schema.sql. Pierde los números, pagos, cajas y devoluciones registrados.
revoke execute on function public.membership_role(uuid, uuid) from app_backend;
drop table public.cash_movements, public.sale_return_items, public.sale_returns, public.sale_payments;
alter table public.sales drop constraint sales_cash_session_fkey;
drop table public.cash_sessions, public.document_series;
drop trigger set_default_location on public.sales;
alter table public.sales drop column location_id, drop column doc_type, drop column series, drop column number, drop column status,
  drop column issued_at, drop column cash_session_id, drop column source, drop column source_id, drop column client_request_id,
  drop column subtotal, drop column tax_total, drop column voided_at, drop column voided_by, drop column void_reason;
alter table public.sale_items drop column item_kind, drop column tax_rate, drop column tax_amount;
alter table public.sales_order_items drop column item_kind, drop column qty_base, drop column price_unit_base, drop column manual_discount_pct,
  drop column manual_discount_amount, drop column manual_discount_reason, drop column tax_rate, drop column tax_amount;
alter table public.sales_orders drop column expires_at, drop column cancelled_at, drop column cancelled_by, drop column cancel_reason,
  drop column sold_by;
alter table public.tenant_settings drop column cash_sessions_required, drop column order_reservation_hours;
