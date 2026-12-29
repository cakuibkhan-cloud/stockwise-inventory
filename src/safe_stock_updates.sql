-- StockWise: safe stock updates
-- Run this in the Supabase SQL Editor AFTER new_features.sql.
-- Safe to run more than once. It does not change or delete any saved data.
-- If pack_sizes.sql was already run, run that file again after this one.
--
-- Each function below saves everything or nothing, and changes stock from the
-- quantity in the database, so two people can work at the same time.

begin;

-- ---------- Who is signed in ----------

-- Role of the signed-in user, or null when there is no active role
create or replace function public.stockwise_role()
returns text
language sql stable security definer set search_path = ''
as $$
  select r.role::text
  from public.stockwise_user_roles r
  where r.user_id::text = auth.uid()::text and r.is_active
  limit 1
$$;

create or replace function public.stockwise_can_operate()
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(public.stockwise_role() in ('administrator', 'stock_operator'), false)
$$;

-- ---------- Stock ----------

-- Adds to (or takes from) the current stock of one product
create or replace function public.stockwise_change_stock(p_product_id bigint, p_change numeric)
returns void
language plpgsql set search_path = ''
as $$
declare
  v_name text;
  v_quantity numeric;
begin
  if not public.stockwise_can_operate() then
    raise exception 'You do not have permission to change stock.';
  end if;

  select name, quantity into v_name, v_quantity
  from public.products where id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found, or you do not have permission to change it.';
  end if;

  if p_change < 0 and v_quantity + p_change < 0 then
    raise exception 'Not enough stock for %. Available: %', v_name, v_quantity;
  end if;

  update public.products set quantity = quantity + p_change where id = p_product_id;

  if not found then
    raise exception 'You do not have permission to change the stock of %.', v_name;
  end if;
end
$$;

-- One Stock In or Stock Out (stock management, purchases, corrections)
create or replace function public.stockwise_record_movement(
  p_product_id bigint,
  p_type text,
  p_quantity numeric,
  p_reason text,
  p_unit_price numeric default null,
  p_sale_type text default null,
  p_customer_name text default null,
  p_supplier_id bigint default null,
  p_unit_cost numeric default null
)
returns void
language plpgsql set search_path = ''
as $$
begin
  if p_type is null or p_type not in ('Stock In', 'Stock Out') then
    raise exception 'Unknown movement type.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Enter a quantity greater than 0.';
  end if;

  perform public.stockwise_change_stock(
    p_product_id,
    case when p_type = 'Stock In' then p_quantity else -p_quantity end
  );

  insert into public.stock_movements
    (product_id, type, quantity, unit_price, sale_type, customer_name,
     supplier_id, unit_cost, recorded_by, reason)
  values
    (p_product_id, p_type, p_quantity, p_unit_price, p_sale_type, p_customer_name,
     p_supplier_id, p_unit_cost, auth.jwt() ->> 'email', p_reason);
end
$$;

-- ---------- Sales ----------

-- p_lines: [{ "product_id", "quantity", "unit_price" }]. Returns the invoice id.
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
      as l(product_id bigint, quantity numeric, unit_price numeric)
    order by l.product_id
  loop
    if v_line.quantity is null or v_line.quantity <= 0 or v_line.unit_price is null then
      raise exception 'Every item needs a price and a quantity greater than 0.';
    end if;

    perform public.stockwise_change_stock(v_line.product_id, -v_line.quantity);

    insert into public.stock_movements
      (product_id, type, quantity, unit_price, sale_type, invoice_id, customer_name,
       customer_id, payment_type, recorded_by, reason)
    values
      (v_line.product_id, 'Stock Out', v_line.quantity, v_line.unit_price, p_sale_type,
       v_invoice_id, p_customer_name, p_customer_id, p_payment_type,
       auth.jwt() ->> 'email', 'Sale');
  end loop;

  return v_invoice_id;
end
$$;

-- ---------- Returns and exchanges ----------

-- p_returns:   [{ "movement_id", "quantity", "unit_price", "condition" }]
-- p_new_items: [{ "product_id", "quantity", "unit_price" }] (empty for a plain return)
-- Returns the highest new movement id, used as the receipt number.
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
      as n(product_id bigint, quantity numeric, unit_price numeric)
  loop
    if v_line.quantity is null or v_line.quantity <= 0 or v_line.unit_price is null then
      raise exception 'Every new item needs a price and a quantity greater than 0.';
    end if;

    insert into public.stock_movements
      (product_id, type, quantity, unit_price, customer_name, customer_id, payment_type,
       reason, invoice_id, sale_type, recorded_by)
    values
      (v_line.product_id, 'Stock Out', v_line.quantity, v_line.unit_price, v_customer,
       v_first.customer_id, v_first.payment_type, 'Exchange', v_first.invoice_id,
       p_new_sale_type, auth.jwt() ->> 'email')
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

-- ---------- Only signed-in users may call these ----------

revoke execute on function
  public.stockwise_role(),
  public.stockwise_can_operate(),
  public.stockwise_change_stock(bigint, numeric),
  public.stockwise_record_movement(bigint, text, numeric, text, numeric, text, text, bigint, numeric),
  public.stockwise_complete_sale(jsonb, bigint, text, text, text, numeric, numeric, numeric, numeric),
  public.stockwise_complete_return(jsonb, jsonb, text)
from public, anon;

grant execute on function
  public.stockwise_role(),
  public.stockwise_can_operate(),
  public.stockwise_change_stock(bigint, numeric),
  public.stockwise_record_movement(bigint, text, numeric, text, numeric, text, text, bigint, numeric),
  public.stockwise_complete_sale(jsonb, bigint, text, text, text, numeric, numeric, numeric, numeric),
  public.stockwise_complete_return(jsonb, jsonb, text)
to authenticated;

-- ---------- Access rules ----------
-- The live database already has role-based rules for every table, named
-- stockwise_<table>_admin_all, _operator_insert, _operator_update and _select.
-- They are not in this repository, so a new database needs them added too.
-- This removes the old open rules and the extra ones an earlier version of
-- this file added (those also let operators edit customers and suppliers).

do $$
declare
  t text;
  p text;
begin
  foreach t in array array['customers', 'payments', 'suppliers'] loop
    foreach p in array array['stockwise_' || t, 'stockwise_read', 'stockwise_add',
                             'stockwise_edit', 'stockwise_delete'] loop
      execute format('drop policy if exists %I on public.%I', p, t);
    end loop;
  end loop;
end
$$;

commit;

-- Make the new functions available to the app straight away
notify pgrst, 'reload schema';
