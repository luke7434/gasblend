-- GasBlend database schema for Supabase (PostgreSQL).
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
--
-- Security model: only signed-in users can read or write. Fill records can be
-- added and read but never edited or deleted from the app, so the fill log is
-- an audit trail. Turn off public sign-ups in Authentication settings and add
-- your fill station users yourself.

create extension if not exists pgcrypto;

-- Customers -----------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  email text,
  cert_agency text,
  cert_level text,
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists customers_name_unique on public.customers (lower(name));

-- Custom cylinder sizes (built-in sizes live in the app) --------------------
create table if not exists public.cylinder_types (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  water_l numeric not null check (water_l > 0),
  rated_bar numeric not null check (rated_bar > 0),
  created_at timestamptz not null default now()
);

-- Fill log --------------------------------------------------------------------
-- Tracking numbers come from the database so two devices can never issue the
-- same number. To continue from an older system, run for example:
--   select setval('public.fill_tracking_seq', 250);
create sequence if not exists public.fill_tracking_seq start 100;

create table if not exists public.fills (
  id uuid primary key default gen_random_uuid(),
  tracking_number text not null unique
    default ('TF-' || lpad(nextval('public.fill_tracking_seq')::text, 5, '0')),
  customer_id uuid references public.customers (id),
  customer_name text not null,
  phone text,
  fill_date date not null default current_date,
  mode text not null check (mode in ('partial', 'continuous', 'price_pressure', 'price_volume')),
  cylinder_label text,
  water_l numeric,
  rated_bar numeric,
  doubles boolean not null default false,
  description text,
  start_o2 numeric, start_he numeric, start_bar numeric, bleed_to_bar numeric,
  target_o2 numeric, target_he numeric, target_bar numeric,
  helium_cf numeric not null default 0,
  oxygen_cf numeric not null default 0,
  air_cf numeric not null default 0,
  analyzed_o2 numeric check (analyzed_o2 is null or (analyzed_o2 > 0 and analyzed_o2 <= 100)),
  analyzed_he numeric check (analyzed_he is null or (analyzed_he >= 0 and analyzed_he < 100)),
  analyzed_by text,
  units text not null default 'imperial',
  prices jsonb not null default '{}',
  line_items jsonb not null default '[]',
  total numeric not null default 0,
  details jsonb not null default '{}',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists fills_customer_name on public.fills (lower(customer_name));
create index if not exists fills_created_at on public.fills (created_at desc);

-- Station settings (prices, units, label layout) ------------------------------
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict do nothing;

-- Row level security ----------------------------------------------------------
alter table public.customers enable row level security;
alter table public.cylinder_types enable row level security;
alter table public.fills enable row level security;
alter table public.settings enable row level security;

create policy "signed in read customers" on public.customers for select to authenticated using (true);
create policy "signed in add customers" on public.customers for insert to authenticated with check (true);
create policy "signed in update customers" on public.customers for update to authenticated using (true) with check (true);

create policy "signed in read cylinders" on public.cylinder_types for select to authenticated using (true);
create policy "signed in add cylinders" on public.cylinder_types for insert to authenticated with check (true);

create policy "signed in read fills" on public.fills for select to authenticated using (true);
create policy "signed in add fills" on public.fills for insert to authenticated with check (created_by = auth.uid());
-- No update or delete policy: saved fills cannot be changed from the app.

create policy "signed in read settings" on public.settings for select to authenticated using (true);
create policy "signed in update settings" on public.settings for update to authenticated using (true) with check (true);

grant usage, select on sequence public.fill_tracking_seq to authenticated;
