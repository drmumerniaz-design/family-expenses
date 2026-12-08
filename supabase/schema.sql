-- =====================================================================
-- Family Expenses — database setup
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run once on a fresh project.
-- =====================================================================

-- ---------- Family member profiles ----------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at   timestamptz not null default now()
);

-- Create a profile automatically whenever a user is invited / signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Back-fill profiles for any users that already exist
insert into public.profiles (id, display_name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ---------- App settings (single row) -------------------------------
create table public.app_settings (
  id          int primary key default 1 check (id = 1),
  family_name text not null default 'Our Family',
  currency    text not null default 'PKR'
);
insert into public.app_settings (id) values (1);

-- ---------- Categories ----------------------------------------------
create table public.categories (
  id       bigint generated always as identity primary key,
  name     text not null,
  kind     text not null check (kind in ('inflow', 'outflow')),
  archived boolean not null default false,
  unique (name, kind)
);

insert into public.categories (name, kind) values
  ('Salary', 'inflow'),
  ('Business Income', 'inflow'),
  ('Gift / Other Income', 'inflow'),
  ('Groceries', 'outflow'),
  ('Utilities (Electricity, Gas, Water)', 'outflow'),
  ('Internet & Mobile', 'outflow'),
  ('School / Education', 'outflow'),
  ('Fuel & Transport', 'outflow'),
  ('Medical', 'outflow'),
  ('Rent / Home', 'outflow'),
  ('Dining Out', 'outflow'),
  ('Clothing', 'outflow'),
  ('Household Help', 'outflow'),
  ('Charity', 'outflow'),
  ('Other Expense', 'outflow');

-- ---------- Transactions --------------------------------------------
create table public.transactions (
  id          bigint generated always as identity primary key,
  tx_date     date not null default current_date,
  kind        text not null check (kind in ('inflow', 'outflow')),
  amount      numeric(14, 2) not null check (amount > 0),
  category_id bigint references public.categories (id) on delete restrict,
  method      text not null default 'cash' check (method in ('cash', 'bank', 'card', 'other')),
  note        text,
  created_by  uuid not null default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now()
);

create index transactions_tx_date_idx on public.transactions (tx_date desc);

-- ---------- Security: only logged-in (invited) family members --------
alter table public.profiles     enable row level security;
alter table public.app_settings enable row level security;
alter table public.categories   enable row level security;
alter table public.transactions enable row level security;

create policy "family can read profiles"  on public.profiles
  for select to authenticated using (true);
create policy "edit own profile"          on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "family can read settings"  on public.app_settings
  for select to authenticated using (true);
create policy "family can edit settings"  on public.app_settings
  for update to authenticated using (true) with check (true);

create policy "family manages categories" on public.categories
  for all to authenticated using (true) with check (true);

create policy "family can read entries"   on public.transactions
  for select to authenticated using (true);
create policy "add own entries"           on public.transactions
  for insert to authenticated with check (created_by = auth.uid());
create policy "family can edit entries"   on public.transactions
  for update to authenticated using (true) with check (true);
create policy "family can delete entries" on public.transactions
  for delete to authenticated using (true);

-- ---------- Table permissions for logged-in users -------------------
-- (Older Supabase projects add these automatically; newer ones may not.)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
