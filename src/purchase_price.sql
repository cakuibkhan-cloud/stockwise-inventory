-- StockWise: purchase price of products, and the cost of every sale
-- Run this in the Supabase SQL Editor AFTER safe_stock_updates.sql.
-- Safe to run more than once. It deletes nothing and changes no old sale.

begin;

-- What one unit costs the shop. Empty means not known yet.
alter table public.products
  add column if not exists purchase_price numeric
  check (purchase_price is null or purchase_price >= 0);

-- Start with the price of the newest recorded purchase of each product
update public.products p
set purchase_price = latest.unit_cost
from (
  select distinct on (product_id) product_id, unit_cost
  from public.stock_movements
  where type = 'Stock In' and supplier_id is not null and unit_cost > 0
  order by product_id, created_at desc, id desc
) latest
where latest.product_id = p.id and p.purchase_price is null;

-- Runs by itself for every new stock movement:
--   a sale or other stock out remembers the purchase price of that moment
--   a return takes the cost of the sale it belongs to
--   a purchase from a supplier becomes the new purchase price of the product
create or replace function public.stockwise_movement_cost()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.type = 'Stock Out' and new.unit_cost is null then
    select purchase_price into new.unit_cost
    from public.products where id = new.product_id;
  elsif new.type = 'Return' and new.unit_cost is null then
    select unit_cost into new.unit_cost
    from public.stock_movements where id = new.return_of;
  elsif new.type = 'Stock In' and new.supplier_id is not null and new.unit_cost > 0 then
    update public.products set purchase_price = new.unit_cost
    where id = new.product_id;
  end if;

  return new;
end
$$;

drop trigger if exists stockwise_movement_cost on public.stock_movements;
create trigger stockwise_movement_cost
  before insert on public.stock_movements
  for each row execute function public.stockwise_movement_cost();

commit;

-- Make the new column available to the app straight away
notify pgrst, 'reload schema';
