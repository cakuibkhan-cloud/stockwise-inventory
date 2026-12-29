-- StockWise: dummy data to try out packs, sale prices and Sales History
-- Run this in the Supabase SQL Editor AFTER pack_sizes.sql.
--
-- It only adds products, a customer and a supplier whose names start with
-- "Test". Running it again first removes those test entries, and everything
-- recorded for the test products, and then adds them fresh. Nothing else is
-- changed. Do not use it in a real shop.

begin;

do $$
declare
  v_names text[] := array['Test Tablets', 'Test Capsules', 'Test Sachets', 'Test Soap', 'Test Syrup'];
  v_old_products bigint[];
  v_old_invoices bigint[];
  v_admin text;
  v_supplier bigint;
  v_customer bigint;
  v_tablets bigint;
  v_capsules bigint;
  v_sachets bigint;
  v_soap bigint;
  v_syrup bigint;
  v_old_sale bigint;
  v_sale bigint;
  v_sold bigint;
  v_last_month timestamptz := date_trunc('month', now()) - interval '10 days';
begin
  -- The sale and purchase functions only work for a StockWise user
  select user_id::text into v_admin
  from public.stockwise_user_roles
  where role::text = 'administrator' and is_active
  limit 1;

  if v_admin is null then
    raise exception 'No active Administrator was found.';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'email', 'dummy-data@test', 'role', 'authenticated')::text, true);

  -- ---------- Remove the test entries of an earlier run ----------

  select array_agg(id) into v_old_products from public.products where name = any(v_names);
  select array_agg(distinct invoice_id) into v_old_invoices
  from public.stock_movements
  where product_id = any(v_old_products) and invoice_id is not null;

  delete from public.stock_movements where product_id = any(v_old_products);
  delete from public.invoices i
  where i.id = any(v_old_invoices)
    and not exists (select 1 from public.stock_movements m where m.invoice_id = i.id);
  delete from public.products where id = any(v_old_products);
  delete from public.payments
  where customer_id in (select id from public.customers where name = 'Test Traders');
  delete from public.customers c
  where c.name = 'Test Traders'
    and not exists (select 1 from public.stock_movements m where m.customer_id = c.id);
  delete from public.suppliers s
  where s.name = 'Test Supplier'
    and not exists (select 1 from public.stock_movements m where m.supplier_id = s.id);

  -- ---------- Category, supplier, customer and products ----------

  insert into public.categories (name)
  select 'Test items'
  where not exists (select 1 from public.categories where name = 'Test items');

  insert into public.suppliers (name, phone) values ('Test Supplier', '0300-0000000')
  returning id into v_supplier;
  insert into public.customers (name, phone) values ('Test Traders', '0300-1111111')
  returning id into v_customer;

  -- Packs of 10 and 20 with their own prices
  insert into public.products
    (name, category, quantity, price, wholesale_price, pack_size, pack_price, pack_wholesale_price)
  values ('Test Tablets', 'Test items', 0, 5, 4.5, 10, 45, 42) returning id into v_tablets;
  insert into public.products
    (name, category, quantity, price, wholesale_price, pack_size, pack_price, pack_wholesale_price)
  values ('Test Capsules', 'Test items', 0, 15, 14, 20, 280, 260) returning id into v_capsules;

  -- Pack of 3 for Rs. 100: one unit is Rs. 33.33...
  insert into public.products
    (name, category, quantity, price, wholesale_price, pack_size, pack_price, pack_wholesale_price)
  values ('Test Sachets', 'Test items', 0, 40, null, 3, 100, null) returning id into v_sachets;

  -- Pack of 12 without a pack price: the app starts at 12 x 60 = 720
  insert into public.products
    (name, category, quantity, price, wholesale_price, pack_size, pack_price, pack_wholesale_price)
  values ('Test Soap', 'Test items', 0, 60, 55, 12, null, null) returning id into v_soap;

  -- Sold as single units only
  insert into public.products (name, category, quantity, price, wholesale_price)
  values ('Test Syrup', 'Test items', 0, 150, 140) returning id into v_syrup;

  -- ---------- Last month: purchases and one credit sale ----------

  perform public.stockwise_record_pack_purchase(v_tablets, 20, 10, 35, v_supplier, 'Purchase: TEST-1');
  perform public.stockwise_record_pack_purchase(v_capsules, 5, 20, 220, v_supplier, 'Purchase: TEST-1');
  perform public.stockwise_record_pack_purchase(v_sachets, 10, 3, 80, v_supplier, 'Purchase: TEST-1');
  perform public.stockwise_record_pack_purchase(v_soap, 3, 12, 540, v_supplier, 'Purchase: TEST-1');
  perform public.stockwise_record_movement(
    p_product_id => v_syrup, p_type => 'Stock In', p_quantity => 12,
    p_reason => 'Purchase: TEST-1', p_supplier_id => v_supplier, p_unit_cost => 110);

  -- 5 packs of tablets at 42 and 2 packs of capsules at 260
  v_old_sale := public.stockwise_complete_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_tablets, 'quantity', 50, 'unit_price', 4.2, 'pack_size', 10),
      jsonb_build_object('product_id', v_capsules, 'quantity', 40, 'unit_price', 13, 'pack_size', 20)),
    v_customer, 'Test Traders', 'wholesale', 'Credit', 730, 0, 0, 730);

  update public.stock_movements set created_at = v_last_month
  where product_id in (v_tablets, v_capsules, v_sachets, v_soap, v_syrup) and type = 'Stock In';
  update public.stock_movements set created_at = v_last_month + interval '1 day'
  where invoice_id = v_old_sale;
  update public.invoices set created_at = v_last_month + interval '1 day'
  where id = v_old_sale;

  insert into public.payments (customer_id, amount, note, recorded_by)
  values (v_customer, 500, 'Test payment', 'dummy-data@test');

  -- ---------- Today: three sales and one return ----------

  -- 1 pack and 3 loose tablets on the same bill, and 2 bottles of syrup
  perform public.stockwise_complete_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_tablets, 'quantity', 10, 'unit_price', 4.5, 'pack_size', 10),
      jsonb_build_object('product_id', v_tablets, 'quantity', 3, 'unit_price', 5),
      jsonb_build_object('product_id', v_syrup, 'quantity', 2, 'unit_price', 150)),
    null, 'Test Walk-in', 'retail', 'Cash', 360, 0, 0, 360);

  -- 2 packs of sachets at 100 and 2 loose ones at 40; then 1 pack comes back
  v_sale := public.stockwise_complete_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_sachets, 'quantity', 6, 'unit_price', 100 / 3.0, 'pack_size', 3),
      jsonb_build_object('product_id', v_sachets, 'quantity', 2, 'unit_price', 40)),
    v_customer, 'Test Traders', 'retail', 'Cash', 280, 0, 0, 280);

  select id into v_sold from public.stock_movements
  where invoice_id = v_sale and pack_size = 3;

  perform public.stockwise_complete_return(
    jsonb_build_array(jsonb_build_object(
      'movement_id', v_sold, 'quantity', 3, 'unit_price', 100 / 3.0, 'condition', 'Back to stock')),
    '[]'::jsonb, 'retail');

  -- 1 pack of soap for 500, which is less than the 540 it cost
  perform public.stockwise_complete_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_soap, 'quantity', 12, 'unit_price', 500 / 12.0, 'pack_size', 12)),
    null, 'Test Walk-in', 'retail', 'Cash', 500, 0, 0, 500);
end
$$;

commit;

-- What you should see: 137, 60, 25, 24 and 10 units
select name, quantity as units, pack_size,
  case when pack_size is null then '-'
    else (quantity::int / pack_size) || ' packs + ' || (quantity::int % pack_size) || ' units'
  end as in_packs
from public.products
where name in ('Test Tablets', 'Test Capsules', 'Test Sachets', 'Test Soap', 'Test Syrup')
order by id;
