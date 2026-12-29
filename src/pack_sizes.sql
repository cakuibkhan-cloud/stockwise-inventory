-- StockWise: products that are bought and sold in packs and as single units
-- Run this in the Supabase SQL Editor AFTER purchase_price.sql.
-- Safe to run more than once. It deletes nothing and changes no old sale.
-- If you ever run safe_stock_updates.sql again, run this file again after it.
--
-- Stock, unit_price and unit_cost are always for single units. pack_size on a
-- movement only remembers that it was made in packs.

begin;

alter table public.products
  add column if not exists pack_size integer
    check (pack_size is null or pack_size >= 2),
  add column if not exists pack_price numeric
    check (pack_price is null or pack_price >= 0),
  add column if not exists pack_wholesale_price numeric
    check (pack_wholesale_price is null or pack_wholesale_price >= 0);

alter table public.stock_movements
  add column if not exists pack_size integer;

-- A pack of 3 for Rs. 100 is 33.3333... for one unit. These columns must keep
-- all the decimals, or the totals would be a little wrong.
do $$
declare
  c record;
begin
  for c in
    select table_name, column_name from information_schema.columns
    where table_schema = 'public'
      and (table_name, column_name) in (
        ('stock_movements', 'unit_price'), ('stock_movements', 'unit_cost'),
        ('products', 'purchase_price'))
      and (data_type in ('smallint', 'integer', 'bigint', 'real')
        or (data_type = 'numeric' and numeric_scale is not null))
  loop
    execute format('alter table public.%I alter column %I type numeric',
      c.table_name, c.column_name);
  end loop;
end
$$;

-- ---------- Purchases in packs ----------

create or replace function public.stockwise_record_pack_purchase(
  p_product_id bigint,
  p_packs numeric,
  p_pack_size integer,
  p_pack_cost numeric,
  p_supplier_id bigint,
  p_reason text
)
returns void
language plpgsql set search_path = ''
as $$
begin
  if p_packs is null or p_packs <= 0 or p_packs <> trunc(p_packs) then
    raise exception 'Enter a whole number of packs greater than 0.';
  end if;

  if p_pack_size is null or p_pack_size < 2 then
    raise exception 'This product has no pack size.';
  end if;

  if p_pack_cost is null or p_pack_cost < 0 or p_supplier_id is null then
    raise exception 'Enter a supplier and the price of a pack.';
  end if;

  perform public.stockwise_change_stock(p_product_id, p_packs * p_pack_size);

  insert into public.stock_movements
    (product_id, type, quantity, supplier_id, unit_cost, recorded_by, reason, pack_size)
  values
    (p_product_id, 'Stock In', p_packs * p_pack_size, p_supplier_id,
     p_pack_cost / p_pack_size, auth.jwt() ->> 'email', p_reason, p_pack_size);
end
$$;

revoke execute on function
  public.stockwise_record_pack_purchase(bigint, numeric, integer, numeric, bigint, text)
from public, anon;

grant execute on function
  public.stockwise_record_pack_purchase(bigint, numeric, integer, numeric, bigint, text)
to authenticated;

-- ---------- Sales ----------
-- The same as in safe_stock_updates.sql, and each line can have a "pack_size".

create or replace function public.stockwise_complete_sale(
  p_lines jsonb,
  p_customer_id bigint,
  p_customer_name text,
  p_sale_type text,
  p_payment_type text,
  p_subtotal numeric,
  p_discount_percent numeric,
  p_discount_amount numeric,
  p_total numeric
)
returns bigint
language plpgsql set search_path = ''
as $$
declare
  v_invoice_id bigint;
  v_line record;
begin
  if not public.stockwise_can_operate() then
    raise exception 'You do not have permission to record sales.';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one item to the sale.';
  end if;

  if p_payment_type = 'Credit' and p_customer_id is null then
    raise exception 'Select a saved customer for a credit sale.';
  end if;

  insert into public.invoices
    (customer_name, sale_type, payment_type, subtotal, discount_percent,
     discount_amount, total, recorded_by)
  values
    (p_customer_name, p_sale_type, p_payment_type, p_subtotal, p_discount_percent,
     p_discount_amount, p_total, auth.jwt() ->> 'email')
  returning id into v_invoice_id;

  -- Always in product order, so two sales cannot block each other
  for v_line in
    select * from jsonb_to_recordset(p_lines)
      as l(product_id bigint, quantity numeric, unit_price numeric, pack_size integer)
    order by l.product_id
  loop
    if v_line.quantity is null or v_line.quantity <= 0 or v_line.unit_price is null then
      raise exception 'Every item needs a price and a quantity greater than 0.';
    end if;

    if v_line.pack_size is not null
       and (v_line.pack_size < 2 or v_line.quantity % v_line.pack_size <> 0) then
      raise exception 'The quantity does not match the pack size.';
    end if;

    perform public.stockwise_change_stock(v_line.product_id, -v_line.quantity);

    insert into public.stock_movements
      (product_id, type, quantity, unit_price, sale_type, invoice_id, customer_name,
       customer_id, payment_type, recorded_by, reason, pack_size)
    values
      (v_line.product_id, 'Stock Out', v_line.quantity, v_line.unit_price, p_sale_type,
       v_invoice_id, p_customer_name, p_customer_id, p_payment_type,
       auth.jwt() ->> 'email', 'Sale', v_line.pack_size);
  end loop;

  return v_invoice_id;
end
$$;

-- ---------- Returns and exchanges ----------
-- The same as in safe_stock_updates.sql, and each new item can have a "pack_size".

create or replace function public.stockwise_complete_return(
  p_returns jsonb,
  p_new_items jsonb,
  p_new_sale_type text
)
returns bigint
language plpgsql set search_path = ''
as $$
declare
  v_line record;
  v_sale public.stock_movements%rowtype;
  v_first public.stock_movements%rowtype;
  v_returned numeric;
  v_customer text;
  v_changes jsonb := '[]'::jsonb;
  v_id bigint;
begin
  if not public.stockwise_can_operate() then
    raise exception 'You do not have permission to record returns.';
  end if;

  if p_returns is null or jsonb_array_length(p_returns) = 0 then
    raise exception 'Enter a return quantity for at least one item.';
  end if;

  -- One return at a time, so the same item cannot be returned twice
  perform pg_advisory_xact_lock(hashtext('stockwise_complete_return'));

  for v_line in
    select * from jsonb_to_recordset(p_returns)
      as r(movement_id bigint, quantity numeric, unit_price numeric, condition text)
  loop
    select * into v_sale from public.stock_movements
    where id = v_line.movement_id and type = 'Stock Out';

    if not found then
      raise exception 'The original sale was not found.';
    end if;

    if v_line.condition is null or v_line.condition not in ('Back to stock', 'Damaged') then
      raise exception 'Unknown return condition.';
    end if;

    select coalesce(sum(quantity), 0) into v_returned
    from public.stock_movements
    where return_of = v_sale.id and type = 'Return';

    if v_line.quantity is null or v_line.quantity <= 0
       or v_line.quantity > v_sale.quantity - v_returned then
      raise exception 'Only % unit(s) of this item can still be returned.',
        v_sale.quantity - v_returned;
    end if;

    if v_first.id is null then
      v_first := v_sale;
    end if;

    v_customer := coalesce(v_customer, v_sale.customer_name);

    insert into public.stock_movements
      (product_id, type, quantity, unit_price, customer_name, customer_id, payment_type,
       reason, return_of, invoice_id, return_condition, recorded_by)
    values
      (v_sale.product_id, 'Return', v_line.quantity,
       coalesce(v_sale.unit_price, v_line.unit_price),
       v_sale.customer_name, v_sale.customer_id, v_sale.payment_type,
       case when v_line.condition = 'Damaged' then 'Return (damaged)' else 'Return' end,
       v_sale.id, v_sale.invoice_id, v_line.condition, auth.jwt() ->> 'email')
    returning id into v_id;

    if v_line.condition = 'Back to stock' then
      v_changes := v_changes || jsonb_build_object(
        'product_id', v_sale.product_id, 'change', v_line.quantity);
    end if;
  end loop;

  for v_line in
    select * from jsonb_to_recordset(coalesce(p_new_items, '[]'::jsonb))
      as n(product_id bigint, quantity numeric, unit_price numeric, pack_size integer)
  loop
    if v_line.quantity is null or v_line.quantity <= 0 or v_line.unit_price is null then
      raise exception 'Every new item needs a price and a quantity greater than 0.';
    end if;

    if v_line.pack_size is not null
       and (v_line.pack_size < 2 or v_line.quantity % v_line.pack_size <> 0) then
      raise exception 'The quantity does not match the pack size.';
    end if;

    insert into public.stock_movements
      (product_id, type, quantity, unit_price, customer_name, customer_id, payment_type,
       reason, invoice_id, sale_type, recorded_by, pack_size)
    values
      (v_line.product_id, 'Stock Out', v_line.quantity, v_line.unit_price, v_customer,
       v_first.customer_id, v_first.payment_type, 'Exchange', v_first.invoice_id,
       p_new_sale_type, auth.jwt() ->> 'email', v_line.pack_size)
    returning id into v_id;

    v_changes := v_changes || jsonb_build_object(
      'product_id', v_line.product_id, 'change', -v_line.quantity);
  end loop;

  -- Damaged items are not in v_changes, so they do not go back to stock
  for v_line in
    select c.product_id, sum(c.change) as change
    from jsonb_to_recordset(v_changes) as c(product_id bigint, change numeric)
    group by c.product_id
    having sum(c.change) <> 0
    order by c.product_id
  loop
    perform public.stockwise_change_stock(v_line.product_id, v_line.change);
  end loop;

  return v_id;
end
$$;

commit;

-- Make the changes available to the app straight away
notify pgrst, 'reload schema';
