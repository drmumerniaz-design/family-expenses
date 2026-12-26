-- =====================================================================
-- Family Expenses: complete database setup, in one run.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- It rebuilds the app's tables from the start and keeps the logins.
-- If any entry or opening balance is already recorded it stops and
-- changes nothing, so it can never wipe real data.
-- =====================================================================
begin;

do $$
declare used boolean := false;
begin
  if to_regclass('public.transactions') is not null then
    execute 'select exists (select 1 from public.transactions)' into used;
  end if;
  if not used and to_regclass('public.accounts') is not null then
    execute 'select exists (select 1 from public.accounts where opening <> 0)' into used;
  end if;
  if used then raise exception 'STOPPED: entries are already recorded here. Nothing was changed.'; end if;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
drop table if exists public.transactions, public.closed_months, public.accounts,
                     public.categories, public.app_settings, public.profiles cascade;

-- ---------- Family members: one row for every login ------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at   timestamptz not null default now()
);
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(split_part(new.email, '@', 1), ''), 'Family member')) on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
insert into public.profiles (id, display_name)
select id, coalesce(nullif(split_part(email, '@', 1), ''), 'Family member') from auth.users;

create table public.app_settings (
  id          int primary key default 1 check (id = 1),
  family_name text not null default 'Our Family'
);
insert into public.app_settings default values;

-- ---------- Money accounts (cash, bank, wallet), loans and cards -----
create table public.accounts (
  id         bigint generated always as identity primary key,
  name       text not null check (length(trim(name)) > 0),
  type       text not null check (type in ('asset', 'liability')),
  opening    numeric(14, 2) not null default 0,
  opened_on  date check (opened_on >= '2000-01-01'),
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  unique (name, type),
  check (opening = 0 or opened_on is not null)
);
insert into public.accounts (name, type) values ('Cash in hand', 'asset'), ('Bank account', 'asset');

-- ---------- Income and expense heads ---------------------------------
create table public.categories (
  id       bigint generated always as identity primary key,
  name     text not null check (length(trim(name)) > 0),
  kind     text not null check (kind in ('inflow', 'outflow')),
  budget   numeric(14, 2) check (budget > 0),
  archived boolean not null default false,
  unique (name, kind)
);
insert into public.categories (name, kind) values
  ('Salary', 'inflow'), ('Business Income', 'inflow'), ('Gift / Other Income', 'inflow'),
  ('Groceries', 'outflow'), ('Utilities (Electricity, Gas, Water)', 'outflow'), ('Internet & Mobile', 'outflow'),
  ('School / Education', 'outflow'), ('Fuel & Transport', 'outflow'), ('Medical', 'outflow'), ('Rent / Home', 'outflow'),
  ('Dining Out', 'outflow'), ('Clothing', 'outflow'), ('Household Help', 'outflow'), ('Charity', 'outflow'), ('Other Expense', 'outflow');

-- ---------- Entries --------------------------------------------------
create table public.transactions (
  id            bigint generated always as identity primary key,
  ref           text not null default gen_random_uuid()::text unique, -- stops a retried save from doubling
  tx_date       date not null check (tx_date >= '2000-01-01'),
  kind          text not null check (kind in ('inflow', 'outflow', 'transfer')),
  amount        numeric(14, 2) not null check (amount > 0),
  category_id   bigint references public.categories (id) on delete restrict,
  account_id    bigint not null references public.accounts (id) on delete restrict,
  to_account_id bigint references public.accounts (id) on delete restrict,
  note          text,
  created_by    uuid not null default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles (id),
  updated_at    timestamptz,
  voided_at     timestamptz,
  constraint transactions_shape check (
    case when kind = 'transfer' then category_id is null and to_account_id is not null and to_account_id <> account_id
         else category_id is not null and to_account_id is null end)
);
create index transactions_tx_date_idx on public.transactions (tx_date);

-- ---------- Closed months: a month and every month before it ---------
create table public.closed_months (
  month           text primary key check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  closing_balance numeric(14, 2),
  closed_at       timestamptz not null default now(),
  closed_by       uuid default auth.uid() references public.profiles (id)
);

create or replace function public.check_month_open(d date) returns void
language plpgsql stable security definer set search_path = '' as $$
declare through text;
begin
  select max(month) into through from public.closed_months;
  if d is not null and to_char(d, 'YYYY-MM') <= through then
    raise exception 'MONTH_CLOSED %', to_char(d, 'YYYY-MM') using errcode = 'P0001';
  end if;
end $$;

create or replace function public.guard_transaction() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    perform public.check_month_open(old.tx_date);
    new.ref := old.ref; new.created_by := old.created_by; new.created_at := old.created_at;
    new.updated_by := auth.uid(); new.updated_at := now();
  end if;
  perform public.check_month_open(new.tx_date);
  if new.category_id is not null and not exists
     (select 1 from public.categories c where c.id = new.category_id and c.kind = new.kind) then
    raise exception 'WRONG_CATEGORY' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger transactions_guard before insert or update on public.transactions
  for each row execute function public.guard_transaction();

-- an opening balance dated in a closed month is locked too
create or replace function public.guard_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.opening = old.opening and new.opened_on is not distinct from old.opened_on then return new; end if;
    if old.opening <> 0 then perform public.check_month_open(old.opened_on); end if;
  end if;
  if new.opening <> 0 then perform public.check_month_open(new.opened_on); end if;
  return new;
end $$;
create trigger accounts_guard before insert or update on public.accounts
  for each row execute function public.guard_account();

-- Reopen a month (and any later closed one) but keep the months before it locked
create or replace function public.reopen_month(m text) returns void
language plpgsql set search_path = '' as $$
declare first_day date := to_date(m || '-01', 'YYYY-MM-DD');
begin
  if exists (select 1 from public.transactions where tx_date < first_day)
     or exists (select 1 from public.accounts where opening <> 0 and opened_on < first_day) then
    insert into public.closed_months (month) values (to_char(first_day - 1, 'YYYY-MM')) on conflict do nothing;
  end if;
  delete from public.closed_months where month >= m;
end $$;

-- ---------- Restore a backup: all of it, or nothing ------------------
-- Adds what is missing. Never deletes or overwrites an entry.
create or replace function public.restore_backup(b jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;

  insert into public.accounts as a (name, type, opening, opened_on, archived)
  select x.name, x.type, coalesce(x.opening, 0), x.opened_on, coalesce(x.archived, false)
    from jsonb_to_recordset(b -> 'accounts') as x (name text, type text, opening numeric, opened_on date, archived boolean)
  on conflict (name, type) do update set opening = excluded.opening, opened_on = excluded.opened_on
    where a.opening = 0 and excluded.opening <> 0;

  insert into public.categories as c (name, kind, budget, archived)
  select x.name, x.kind, x.budget, coalesce(x.archived, false)
    from jsonb_to_recordset(b -> 'categories') as x (name text, kind text, budget numeric, archived boolean)
  on conflict (name, kind) do update set budget = excluded.budget
    where c.budget is null and excluded.budget is not null;

  insert into public.transactions (ref, tx_date, kind, amount, category_id, account_id, to_account_id, note, created_by, created_at, voided_at)
  select x.ref, x.date, x.kind, x.amount, c.id, a.id, t.id, x.note, coalesce(p.id, auth.uid()), coalesce(x.created_at, now()), x.voided_at
    from jsonb_to_recordset(b -> 'entries') as x (ref text, date date, kind text, amount numeric, category text,
           account text, account_type text, to_account text, to_account_type text, note text,
           created_by text, created_at timestamptz, voided_at timestamptz)
    left join public.categories c on c.name = x.category and c.kind = x.kind
    left join public.accounts a on a.name = x.account and a.type = x.account_type
    left join public.accounts t on t.name = x.to_account and t.type = x.to_account_type
    left join public.profiles p on p.id::text = x.created_by
   where not exists (select 1 from public.transactions o where o.ref = x.ref);
  get diagnostics n = row_count;

  insert into public.closed_months (month, closing_balance)
  select x.month, x.closing_balance from jsonb_to_recordset(b -> 'closed_months') as x (month text, closing_balance numeric)
  on conflict do nothing;
  return n;
end $$;

-- ---------- Security: only logged-in (invited) family members --------
-- Every member sees everything. Nobody can delete an entry; it is voided instead.
alter table public.profiles      enable row level security;
alter table public.app_settings  enable row level security;
alter table public.accounts      enable row level security;
alter table public.categories    enable row level security;
alter table public.transactions  enable row level security;
alter table public.closed_months enable row level security;

create policy "read"   on public.profiles for select to authenticated using (true);
create policy "own"    on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "read"   on public.app_settings for select to authenticated using (true);
create policy "change" on public.app_settings for update to authenticated using (true) with check (true);
create policy "family" on public.accounts      for all to authenticated using (true) with check (true);
create policy "family" on public.categories    for all to authenticated using (true) with check (true);
create policy "family" on public.closed_months for all to authenticated using (true) with check (true);
create policy "read"   on public.transactions for select to authenticated using (true);
create policy "add"    on public.transactions for insert to authenticated with check (created_by = auth.uid());
create policy "change" on public.transactions for update to authenticated using (true) with check (true);

revoke all on public.profiles, public.app_settings, public.accounts, public.categories, public.transactions, public.closed_months from anon, authenticated;
grant usage on schema public to authenticated;
grant select, update on public.profiles, public.app_settings to authenticated;
grant select, insert, update on public.accounts, public.categories, public.transactions to authenticated;
grant select, insert, update, delete on public.closed_months to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on function public.handle_new_user(), public.guard_transaction(), public.guard_account(),
  public.check_month_open(date), public.reopen_month(text), public.restore_backup(jsonb) from public, anon, authenticated;
grant execute on function public.check_month_open(date), public.reopen_month(text), public.restore_backup(jsonb) to authenticated;

commit;
notify pgrst, 'reload schema';

select (select count(*) from public.profiles) as logins, (select count(*) from public.accounts) as accounts,
       (select count(*) from public.categories) as heads, (select count(*) from public.transactions) as entries;
