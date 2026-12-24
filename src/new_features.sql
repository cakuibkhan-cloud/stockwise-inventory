-- StockWise new features: customer accounts, suppliers, batch and expiry
-- Safe to run more than once. It only adds things; nothing is removed.

-- Customers and their payments
create table if not exists public.customers (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null,
  phone text,
  address text
);

create table if not exists public.payments (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  customer_id bigint not null,
  amount numeric not null,
  note text,
  recorded_by text
);

-- Suppliers
create table if not exists public.suppliers (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null,
  phone text
);

-- New columns on existing tables
alter table public.stock_movements
  add column if not exists customer_id bigint,
  add column if not exists payment_type text,
  add column if not exists supplier_id bigint,
  add column if not exists unit_cost numeric;

alter table public.products
  add column if not exists batch_no text,
  add column if not exists expiry_date date;

-- Security rules for the new tables (the rules are only in the live database)
alter table public.customers enable row level security;
alter table public.payments enable row level security;
alter table public.suppliers enable row level security;

grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.suppliers to authenticated;

-- The access rules (who can read, add, edit and delete) are only in the live
-- database, not in this repository. Without them nobody can use these tables.
