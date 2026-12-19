-- Hardening (2026-12-19).
--
-- 1. Staff list. This Supabase project is shared with another app whose users
--    can sign themselves up, so "signed in" is not enough to see GasBlend's
--    customers and fills. Only logins listed in gasblend_staff may read or
--    write GasBlend tables. Add a login with:
--      insert into public.gasblend_staff (user_id, note)
--      select id, 'front desk' from auth.users where email = 'someone@example.com';
-- 2. Signed-in users can no longer choose a fill's tracking number or its
--    saved-at time; the database always sets both.
-- 3. Removes table rights the app never uses (truncate, trigger, references)
--    from the public API roles.
-- 4. Gas amounts and totals on a fill can't be negative.

create table if not exists public.gasblend_staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text,
  added_at timestamptz not null default now()
);
alter table public.gasblend_staff enable row level security;
-- Each login may only see whether it is on the list itself.
drop policy if exists "see own staff row" on public.gasblend_staff;
create policy "see own staff row" on public.gasblend_staff for select to authenticated using (user_id = (select auth.uid()));
grant select on public.gasblend_staff to authenticated;

create or replace function public.is_gasblend_staff()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.gasblend_staff where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_gasblend_staff() from public, anon;
grant execute on function public.is_gasblend_staff() to authenticated;

-- Policies: same rules as before, plus "is on the staff list".
drop policy if exists "signed in read customers" on public.customers;
drop policy if exists "signed in add customers" on public.customers;
drop policy if exists "signed in update customers" on public.customers;
create policy "staff read customers" on public.customers for select to authenticated using (public.is_gasblend_staff());
create policy "staff add customers" on public.customers for insert to authenticated with check (public.is_gasblend_staff());
create policy "staff update customers" on public.customers for update to authenticated using (public.is_gasblend_staff()) with check (public.is_gasblend_staff());

drop policy if exists "signed in read cylinders" on public.cylinder_types;
drop policy if exists "signed in add cylinders" on public.cylinder_types;
create policy "staff read cylinders" on public.cylinder_types for select to authenticated using (public.is_gasblend_staff());
create policy "staff add cylinders" on public.cylinder_types for insert to authenticated with check (public.is_gasblend_staff());

drop policy if exists "signed in read fills" on public.fills;
drop policy if exists "signed in add fills" on public.fills;
create policy "staff read fills" on public.fills for select to authenticated using (public.is_gasblend_staff());
create policy "staff add fills" on public.fills for insert to authenticated with check (created_by = (select auth.uid()) and public.is_gasblend_staff());
-- Still no update or delete policy: saved fills cannot be changed from the app.

drop policy if exists "signed in read settings" on public.settings;
drop policy if exists "signed in update settings" on public.settings;
create policy "staff read settings" on public.settings for select to authenticated using (public.is_gasblend_staff());
create policy "staff update settings" on public.settings for update to authenticated using (public.is_gasblend_staff()) with check (public.is_gasblend_staff());

-- Tracking numbers and saved-at times come from the database only.
revoke insert on public.fills from authenticated;
grant insert (
  id, customer_id, customer_name, phone, fill_date, mode, cylinder_label, water_l, rated_bar, doubles, description,
  start_o2, start_he, start_bar, bleed_to_bar, target_o2, target_he, target_bar,
  helium_cf, oxygen_cf, air_cf, analyzed_o2, analyzed_he, analyzed_by,
  units, prices, line_items, total, details, created_by
) on public.fills to authenticated;

-- Rights the app never uses.
revoke truncate, trigger, references on public.customers, public.cylinder_types, public.fills, public.settings from anon, authenticated;
revoke all on public.gasblend_staff from anon;

-- No negative gas or money on a fill.
alter table public.fills drop constraint if exists fills_amounts_not_negative;
alter table public.fills add constraint fills_amounts_not_negative
  check (helium_cf >= 0 and oxygen_cf >= 0 and air_cf >= 0 and total >= 0);

-- Everyone who could sign in to GasBlend when this was applied stays on the
-- staff list, so nobody already using it is locked out.
insert into public.gasblend_staff (user_id, note)
select id, 'login existing when staff list was created' from auth.users
on conflict do nothing;
