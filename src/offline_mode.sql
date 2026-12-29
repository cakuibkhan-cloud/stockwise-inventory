-- StockWise: working without internet
-- Run this in the Supabase SQL Editor AFTER pack_sizes.sql and expenses.sql.
-- Safe to run more than once. It deletes nothing and changes no saved data.
--
-- The app keeps entries on the computer while there is no internet, and sends
-- them when it is back. Every entry has its own key, so an entry that is sent
-- twice is saved only once. The access rules stay the same: an entry can only
-- do what the signed-in user may do.

begin;

-- ---------- Which entries were saved already ----------

create table if not exists public.stockwise_saved_entries (
  entry_key uuid primary key,
  user_id uuid not null default auth.uid(),
  saved_at timestamptz not null default now(),
  result jsonb
);

alter table public.stockwise_saved_entries enable row level security;

revoke all on public.stockwise_saved_entries from public, anon, authenticated;
grant select, insert, update on public.stockwise_saved_entries to authenticated;

-- An Administrator can send the entries that another user left on a computer,
-- and must then see which of them were saved already
drop policy if exists stockwise_saved_entries_own on public.stockwise_saved_entries;
create policy stockwise_saved_entries_own on public.stockwise_saved_entries
  for all to authenticated
  using (user_id = auth.uid() or public.stockwise_role() = 'administrator')
  with check (user_id = auth.uid());

-- The number on a receipt that was printed without internet, such as OFF-K7-12
alter table public.invoices add column if not exists offline_no text;

-- ---------- The real time of an entry made without internet ----------

-- Runs for every new row. It only does something while stockwise_save_entry
-- (below) is saving an entry.
create or replace function public.stockwise_entry_details()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_time text := current_setting('stockwise.entry_time', true);
  v_rows text := current_setting('stockwise.entry_rows', true);
begin
  if v_time <> '' then
    new.created_at := v_time::timestamptz;
  end if;

  if tg_table_name = 'invoices' then
    new.offline_no := nullif(current_setting('stockwise.entry_no', true), '');
  end if;

  -- The app needs the ids of the new movements, for a later return
  if tg_table_name = 'stock_movements' and v_rows <> '' then
    perform set_config('stockwise.entry_rows', (v_rows::jsonb || jsonb_build_object(
      'id', new.id, 'product_id', new.product_id,
      'pack_size', to_jsonb(new) -> 'pack_size'))::text, true);
  end if;

  return new;
end
$$;

do $$
declare
  c record;
begin
  for c in
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'created_at'
      and table_name in ('products', 'categories', 'customers', 'payments',
        'suppliers', 'expenses', 'invoices', 'stock_movements')
  loop
    execute format('drop trigger if exists stockwise_entry_details on public.%I', c.table_name);
    execute format('create trigger stockwise_entry_details before insert on public.%I
      for each row execute function public.stockwise_entry_details()', c.table_name);
  end loop;
end
$$;

-- The answer to a sale can get lost while the sale itself was saved. The app
-- then prints an offline number, which is added to that invoice afterwards.
-- Works only for a sale that has no such number yet, and that was made by the
-- signed-in user or is sent by an Administrator.
create or replace function public.stockwise_note_offline_no(p_key uuid, p_offline_no text)
returns void
language sql security definer set search_path = ''
as $$
  update public.invoices i
  set offline_no = p_offline_no
  from public.stockwise_saved_entries e
  where e.entry_key = p_key
    and i.id = (e.result ->> 'id')::bigint
    and i.offline_no is null
    and public.stockwise_can_operate()
    and (public.stockwise_role() = 'administrator'
      or (e.user_id = auth.uid() and i.recorded_by = auth.jwt() ->> 'email'))
$$;

-- ---------- Save one entry, once ----------

-- p_entry: { "kind": "insert" | "update" | "delete" | "rpc",
--            "name": the table or function, "args": {...} }
-- p_age_seconds: how long ago the entry was made without internet, or null
create or replace function public.stockwise_save_entry(
  p_key uuid,
  p_entry jsonb,
  p_age_seconds numeric default null,
  p_offline_no text default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_kind text := p_entry ->> 'kind';
  v_name text := p_entry ->> 'name';
  v_args jsonb := coalesce(p_entry -> 'args', '{}'::jsonb);
  v_values jsonb := v_args -> 'values';
  v_column text;
  v_columns text;
  v_id jsonb;
  v_count integer := 1;
  v_result jsonb;
begin
  if p_key is null then
    raise exception 'The entry has no key.';
  end if;

  -- The same entry sent again waits here until the first one is finished
  insert into public.stockwise_saved_entries (entry_key) values (p_key)
  on conflict do nothing;

  if not found then
    select result into v_result from public.stockwise_saved_entries
    where entry_key = p_key;

    if not found then
      raise exception 'This entry was saved by another user.';
    end if;

    if v_name = 'stockwise_complete_sale' and p_offline_no is not null then
      perform public.stockwise_note_offline_no(p_key, p_offline_no);
    end if;

    return v_result;
  end if;

  -- In the future or more than 90 days ago means that the clock of the computer
  -- was wrong. Then the entry gets the time at which it is saved.
  perform set_config('stockwise.entry_time', case
    when p_age_seconds between 0 and 7776000
    then (now() - make_interval(secs => p_age_seconds::float8))::text
    else '' end, true);
  perform set_config('stockwise.entry_no', coalesce(p_offline_no, ''), true);
  perform set_config('stockwise.entry_rows', '[]', true);

  if v_kind in ('insert', 'update') then
    select string_agg(quote_ident(key), ', ') into v_columns
    from jsonb_object_keys(v_values) as key;

    if v_columns is null then
      raise exception 'The entry is empty.';
    end if;
  end if;

  if v_kind = 'insert' and v_name in
    ('products', 'categories', 'customers', 'payments', 'suppliers', 'expenses')
  then
    execute format(
      'insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) returning to_jsonb(id)',
      v_name, v_columns, v_columns, v_name) into v_id using v_values;

  elsif (v_kind = 'update' and v_name in ('products', 'categories', 'customers'))
    or (v_kind = 'delete' and v_name in ('products', 'categories', 'expenses'))
  then
    -- "match" has one column: the id, or the category of the products
    select key into v_column from jsonb_object_keys(v_args -> 'match') as key limit 1;

    if v_column is null or v_column not in ('id', 'category') then
      raise exception 'Unknown entry.';
    end if;

    if v_kind = 'update' then
      execute format(
        'update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where %I::text = $2',
        v_name, v_columns, v_columns, v_name, v_column)
      using v_values, v_args -> 'match' ->> v_column;
    else
      execute format('delete from public.%I where %I::text = $1', v_name, v_column)
      using v_args -> 'match' ->> v_column;
    end if;

    get diagnostics v_count = row_count;

    if v_count = 0 and v_column = 'id' then
      raise exception 'The record is gone, or you do not have permission to change it.';
    end if;

  elsif v_kind = 'rpc' and v_name = 'stockwise_record_movement' then
    perform public.stockwise_record_movement(
      p_product_id => (v_args ->> 'p_product_id')::bigint,
      p_type => v_args ->> 'p_type',
      p_quantity => (v_args ->> 'p_quantity')::numeric,
      p_reason => v_args ->> 'p_reason',
      p_unit_price => (v_args ->> 'p_unit_price')::numeric,
      p_supplier_id => (v_args ->> 'p_supplier_id')::bigint,
      p_unit_cost => (v_args ->> 'p_unit_cost')::numeric);

  elsif v_kind = 'rpc' and v_name = 'stockwise_record_pack_purchase' then
    perform public.stockwise_record_pack_purchase(
      p_product_id => (v_args ->> 'p_product_id')::bigint,
      p_packs => (v_args ->> 'p_packs')::numeric,
      p_pack_size => (v_args ->> 'p_pack_size')::integer,
      p_pack_cost => (v_args ->> 'p_pack_cost')::numeric,
      p_supplier_id => (v_args ->> 'p_supplier_id')::bigint,
      p_reason => v_args ->> 'p_reason');

  elsif v_kind = 'rpc' and v_name = 'stockwise_complete_sale' then
    v_id := to_jsonb(public.stockwise_complete_sale(
      p_lines => v_args -> 'p_lines',
      p_customer_id => (v_args ->> 'p_customer_id')::bigint,
      p_customer_name => v_args ->> 'p_customer_name',
      p_sale_type => v_args ->> 'p_sale_type',
      p_payment_type => v_args ->> 'p_payment_type',
      p_subtotal => (v_args ->> 'p_subtotal')::numeric,
      p_discount_percent => (v_args ->> 'p_discount_percent')::numeric,
      p_discount_amount => (v_args ->> 'p_discount_amount')::numeric,
      p_total => (v_args ->> 'p_total')::numeric));

  elsif v_kind = 'rpc' and v_name = 'stockwise_complete_return' then
    v_id := to_jsonb(public.stockwise_complete_return(
      p_returns => v_args -> 'p_returns',
      p_new_items => v_args -> 'p_new_items',
      p_new_sale_type => v_args ->> 'p_new_sale_type'));

  else
    raise exception 'Unknown entry.';
  end if;

  v_result := jsonb_build_object('id', v_id, 'count', v_count,
    'rows', current_setting('stockwise.entry_rows', true)::jsonb);

  update public.stockwise_saved_entries set result = v_result
  where entry_key = p_key;

  return v_result;
end
$$;

revoke execute on function
  public.stockwise_save_entry(uuid, jsonb, numeric, text),
  public.stockwise_note_offline_no(uuid, text)
from public, anon;

grant execute on function
  public.stockwise_save_entry(uuid, jsonb, numeric, text),
  public.stockwise_note_offline_no(uuid, text)
to authenticated;

commit;

-- Make the changes available to the app straight away
notify pgrst, 'reload schema';
