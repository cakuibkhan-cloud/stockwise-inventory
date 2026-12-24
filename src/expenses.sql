-- StockWise: shop expenses (rent, electricity, salaries and other bills)
-- Run this in the Supabase SQL Editor AFTER safe_stock_updates.sql.
-- Safe to run more than once. It only adds one new table; no saved data changes.
--
-- Administrators can add, see and delete expenses.
-- Stock operators can add and see them. Viewers cannot see them.

begin;

create table if not exists public.expenses (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  expense_date date not null default current_date,
  category text not null check (length(trim(category)) > 0),
  amount numeric not null check (amount > 0 and amount < 1000000000),
  paid_by text not null default 'Cash' check (paid_by in ('Cash', 'Bank')),
  details text,
  bill_no text,
  recorded_by text default (auth.jwt() ->> 'email')
);

alter table public.expenses enable row level security;

-- The app sends only these columns; who saved it and when is set by the database
revoke all on public.expenses from public, anon, authenticated;
grant select, delete on public.expenses to authenticated;
grant insert (expense_date, category, amount, paid_by, details, bill_no)
  on public.expenses to authenticated;

drop policy if exists stockwise_expenses_select on public.expenses;
create policy stockwise_expenses_select on public.expenses
  for select to authenticated using (public.stockwise_can_operate());

drop policy if exists stockwise_expenses_insert on public.expenses;
create policy stockwise_expenses_insert on public.expenses
  for insert to authenticated with check (public.stockwise_can_operate());

drop policy if exists stockwise_expenses_admin_delete on public.expenses;
create policy stockwise_expenses_admin_delete on public.expenses
  for delete to authenticated using (public.stockwise_role() = 'administrator');

commit;

-- Make the new table available to the app straight away
notify pgrst, 'reload schema';
