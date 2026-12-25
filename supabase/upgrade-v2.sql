-- =====================================================================
-- Family Expenses, version 2: money accounts, transfers, budgets,
-- void instead of delete, month closing, full backup and restore.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Run it after schema.sql. Safe to run more than once.
-- It only adds: no entry or category is changed or removed, and the
-- version 1 website keeps working after it.
-- =====================================================================
begin;

-- ---------- Money accounts (cash, bank, wallet) and loans / cards ----
create table if not exists public.accounts (
  id         bigint generated always as identity primary key,
  code       text unique,                       -- 'cash' and 'bank' are the starting accounts
  name       text not null check (length(trim(name)) > 0),
  type       text not null check (type in ('asset', 'liability')),
  opening    numeric(14, 2) not null default 0,
  opened_on  date,
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  unique (name, type),
  check (opening = 0 or opened_on is not null)
);
insert into public.accounts (code, name, type) values
  ('cash', 'Cash in hand', 'asset'), ('bank', 'Bank account', 'asset')
on conflict do nothing;

alter table public.categories add column if not exists budget numeric(14, 2) check (budget > 0);

-- ---------- Entries --------------------------------------------------
alter table public.transactions
  add column if not exists ref           text not null default gen_random_uuid()::text,
  add column if not exists account_id    bigint references public.accounts (id) on delete restrict,
  add column if not exists to_account_id bigint references public.accounts (id) on delete restrict,
  add column if not exists voided_at     timestamptz,
  add column if not exists updated_at    timestamptz,
  add column if not exists updated_by    uuid references public.profiles (id);

create unique index if not exists transactions_ref_key on public.transactions (ref);

-- Older entries: cash and "other" belong to Cash in hand, bank and card to Bank account
drop trigger if exists transactions_guard on public.transactions;
update public.transactions t set account_id = a.id
  from public.accounts a
 where t.account_id is null
   and a.code = case when t.method in ('bank', 'card') then 'bank' else 'cash' end;

alter table public.transactions drop constraint if exists transactions_kind_check;
alter table public.transactions add constraint transactions_kind_check check (kind in ('inflow', 'outflow', 'transfer'));
alter table public.transactions drop constraint if exists transactions_transfer_check;
alter table public.transactions add constraint transactions_transfer_check check (
  case when kind = 'transfer' then to_account_id is not null and to_account_id <> account_id and category_id is null
       else to_account_id is null end);

-- ---------- Closed months --------------------------------------------
-- Closing a month locks it and every month before it.
create table if not exists public.closed_months (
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
  if tg_op <> 'INSERT' then perform public.check_month_open(old.tx_date); end if;
  if tg_op = 'DELETE' then return old; end if;
  perform public.check_month_open(new.tx_date);
  if new.account_id is null then      -- entries added by the version 1 website
    select id into new.account_id from public.accounts
     where code = case when new.method in ('bank', 'card') then 'bank' else 'cash' end;
  end if;
  if new.category_id is not null and not exists
     (select 1 from public.categories c where c.id = new.category_id and c.kind = new.kind) then
    raise exception 'WRONG_CATEGORY' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by; new.created_at := old.created_at; new.ref := old.ref;
    new.updated_at := now(); new.updated_by := auth.uid();
  end if;
  return new;
end $$;
create trigger transactions_guard before insert or update or delete on public.transactions
  for each row execute function public.guard_transaction();
alter table public.transactions alter column account_id set not null;

create or replace function public.guard_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.opening = old.opening and new.opened_on is not distinct from old.opened_on then return new; end if;
  if tg_op <> 'INSERT' and old.opening <> 0 then perform public.check_month_open(old.opened_on); end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.opening <> 0 then perform public.check_month_open(new.opened_on); end if;
  return new;
end $$;
drop trigger if exists accounts_guard on public.accounts;
create trigger accounts_guard before insert or update or delete on public.accounts
  for each row execute function public.guard_account();

-- Reopen a month (and any later closed one) but keep the months before it locked
create or replace function public.reopen_month(m text) returns void
language plpgsql set search_path = '' as $$
declare prev text := to_char(to_date(m || '-01', 'YYYY-MM-DD') - 1, 'YYYY-MM');
begin
  if exists (select 1 from public.transactions where tx_date < to_date(m || '-01', 'YYYY-MM-DD')) then
    insert into public.closed_months (month) values (prev) on conflict do nothing;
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

  insert into public.transactions (ref, tx_date, kind, amount, category_id, account_id, to_account_id, method, note, created_by, created_at, voided_at)
  select x.ref, x.date, x.kind, x.amount, c.id, a.id, t.id, coalesce(x.method, 'other'), x.note,
         coalesce(p.id, auth.uid()), coalesce(x.created_at, now()), x.voided_at
    from jsonb_to_recordset(b -> 'entries') as x (ref text, date date, kind text, amount numeric, category text,
           account text, account_type text, to_account text, to_account_type text, method text, note text,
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
alter table public.accounts      enable row level security;
alter table public.closed_months enable row level security;
drop policy if exists "family manages accounts" on public.accounts;
create policy "family manages accounts" on public.accounts for all to authenticated using (true) with check (true);
drop policy if exists "family closes months" on public.closed_months;
create policy "family closes months" on public.closed_months for all to authenticated using (true) with check (true);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.accounts, public.closed_months to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on function public.check_month_open(date), public.reopen_month(text), public.restore_backup(jsonb) from public, anon;
grant execute on function public.check_month_open(date), public.reopen_month(text), public.restore_backup(jsonb) to authenticated;

commit;
notify pgrst, 'reload schema';
