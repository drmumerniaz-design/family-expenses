-- =====================================================================
-- Family Expenses: complete database setup, in one run.
-- Every login gets its own separate books. Nobody can see another person's.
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
  perform public.start_books(new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Money accounts (cash, bank, wallet), loans and cards -----
create table public.accounts (
  id         bigint generated always as identity primary key,
  owner      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (length(trim(name)) > 0),
  type       text not null check (type in ('asset', 'liability')),
  money      boolean not null default true, -- an asset that is cash, bank or wallet; false for other assets (lent, invested, owned)
  code       integer, -- set by the database when left empty
  head_id    bigint,  -- the expense head this is the payable or the prepaid account of
  opening    numeric(14, 2) not null default 0,
  opened_on  date check (opened_on >= '2000-01-01'),
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner, name, type),
  unique (id, owner),
  constraint accounts_code_key unique (owner, code),
  check (opening = 0 or opened_on is not null)
);

-- ---------- Income and expense heads ---------------------------------
create table public.categories (
  id       bigint generated always as identity primary key,
  owner    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name     text not null check (length(trim(name)) > 0),
  kind     text not null check (kind in ('inflow', 'outflow')),
  budget   numeric(14, 2) check (budget > 0),
  archived boolean not null default false,
  code     integer, -- set by the database when left empty
  unique (owner, name, kind),
  unique (id, owner),
  constraint categories_code_key unique (owner, code)
);
alter table public.accounts add constraint accounts_head_fk foreign key (head_id, owner) references public.categories (id, owner);
create unique index accounts_head_key on public.accounts (owner, head_id, type) where head_id is not null; -- one payable and one prepaid account a head

-- ---------- Account codes and links ---------------------------------
-- Codes follow a chart of accounts: 1001-1199 cash and bank, 1201-1999 other assets (prepaid, lent, owned),
-- 2001-2999 liabilities, 4001-4999 income, 5001-5999 expenses. 3000 is opening balances (kept by the app).
-- A liability or a non-money asset can be linked to one expense head: its payable, or its prepaid account.
create or replace function public.set_code() returns trigger
language plpgsql set search_path = '' as $$
declare lo integer; hi integer; taken integer;
begin
  if tg_table_name = 'accounts' then
    if new.type = 'liability' then lo := 2001; hi := 2999;
    elsif new.money then lo := 1001; hi := 1199;
    else lo := 1201; hi := 1999; end if;
    -- a liability is the payable of an expense head; a non-money asset is the prepaid account of an expense head or the receivable of an income head
    if new.head_id is not null and ((new.type = 'asset' and new.money) or not exists
       (select 1 from public.categories c where c.id = new.head_id and c.owner = new.owner and (c.kind = 'outflow' or new.type = 'asset'))) then
      raise exception 'BAD_LINK' using errcode = 'P0001';
    end if;
    if new.code is null then select max(code) into taken from public.accounts where owner = new.owner and code between lo and hi; end if;
  else
    if new.kind = 'inflow' then lo := 4001; hi := 4999; else lo := 5001; hi := 5999; end if;
    if new.code is null then select max(code) into taken from public.categories where owner = new.owner and code between lo and hi; end if;
  end if;
  if new.code is null then new.code := coalesce(taken + 1, lo); end if;
  if new.code not between lo and hi then raise exception 'BAD_CODE % %', lo, hi using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger accounts_code before insert or update on public.accounts for each row execute function public.set_code();
create trigger categories_code before insert or update on public.categories for each row execute function public.set_code();


-- The heads and accounts every new login starts with
create or replace function public.start_books(who uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.accounts (owner, name, type)
  values (who, 'Cash in hand', 'asset'), (who, 'Bank account', 'asset') on conflict do nothing;
  insert into public.categories (owner, name, kind) select who, v.name, v.kind from (values
  ('Salary', 'inflow'), ('Business Income', 'inflow'), ('Gift / Other Income', 'inflow'),
  ('Groceries', 'outflow'), ('Utilities (Electricity, Gas, Water)', 'outflow'), ('Internet & Mobile', 'outflow'),
  ('School / Education', 'outflow'), ('Fuel & Transport', 'outflow'), ('Medical', 'outflow'), ('Rent / Home', 'outflow'),
  ('Dining Out', 'outflow'), ('Clothing', 'outflow'), ('Household Help', 'outflow'), ('Charity', 'outflow'), ('Other Expense', 'outflow')
  ) as v (name, kind) on conflict do nothing;
$$;

insert into public.profiles (id, display_name)
select id, coalesce(nullif(split_part(email, '@', 1), ''), 'Family member') from auth.users;
select public.start_books(id) from public.profiles;

-- ---------- Entries --------------------------------------------------
create table public.transactions (
  id            bigint generated always as identity primary key,
  ref           text not null default gen_random_uuid()::text, -- stops a retried save from doubling
  tx_date       date not null check (tx_date >= '2000-01-01'),
  kind          text not null check (kind in ('inflow', 'outflow', 'transfer')),
  amount        numeric(14, 2) not null check (amount > 0),
  category_id   bigint,
  account_id    bigint not null,
  to_account_id bigint,
  note          text,
  reversed      boolean not null default false, -- a journal entry the other way round: credits an expense head, or debits an income head
  created_by    uuid not null default auth.uid() references public.profiles (id), -- whose books it is in
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles (id),
  updated_at    timestamptz,
  voided_at     timestamptz,
  constraint transactions_ref_key unique (created_by, ref),
  -- an entry can only use heads and accounts of the same person
  constraint transactions_category_fk   foreign key (category_id, created_by)   references public.categories (id, owner),
  constraint transactions_account_fk    foreign key (account_id, created_by)    references public.accounts (id, owner),
  constraint transactions_to_account_fk foreign key (to_account_id, created_by) references public.accounts (id, owner),
  constraint transactions_shape check (
    case when kind = 'transfer' then category_id is null and to_account_id is not null and to_account_id <> account_id
         else category_id is not null and to_account_id is null end)
);
create index transactions_owner_date_idx on public.transactions (created_by, tx_date);

-- ---------- Closed months: a month and every month before it ---------
create table public.closed_months (
  owner           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  month           text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  closing_balance numeric(14, 2),
  closed_at       timestamptz not null default now(),
  primary key (owner, month)
);

create or replace function public.check_month_open(d date, who uuid) returns void
language plpgsql stable set search_path = '' as $$
declare through text;
begin
  select max(month) into through from public.closed_months where owner = who;
  if d is not null and to_char(d, 'YYYY-MM') <= through then
    raise exception 'MONTH_CLOSED %', to_char(d, 'YYYY-MM') using errcode = 'P0001';
  end if;
end $$;

create or replace function public.guard_transaction() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    perform public.check_month_open(old.tx_date, old.created_by);
    new.ref := old.ref; new.created_by := old.created_by; new.created_at := old.created_at;
    new.updated_by := auth.uid(); new.updated_at := now();
  end if;
  perform public.check_month_open(new.tx_date, new.created_by);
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
    new.owner := old.owner;
    if new.opening = old.opening and new.opened_on is not distinct from old.opened_on then return new; end if;
    if old.opening <> 0 then perform public.check_month_open(old.opened_on, old.owner); end if;
  end if;
  if new.opening <> 0 then perform public.check_month_open(new.opened_on, new.owner); end if;
  return new;
end $$;
create trigger accounts_guard before insert or update on public.accounts
  for each row execute function public.guard_account();

-- Reopen a month (and any later closed one) but keep the months before it locked
create or replace function public.reopen_month(m text) returns void
language plpgsql set search_path = '' as $$
declare first_day date := to_date(m || '-01', 'YYYY-MM-DD');
begin
  if exists (select 1 from public.transactions where created_by = auth.uid() and tx_date < first_day)
     or exists (select 1 from public.accounts where owner = auth.uid() and opening <> 0 and opened_on < first_day) then
    insert into public.closed_months (month) values (to_char(first_day - 1, 'YYYY-MM')) on conflict do nothing;
  end if;
  delete from public.closed_months where owner = auth.uid() and month >= m;
end $$;

-- ---------- Restore a backup: all of it, or nothing ------------------
-- Adds what is missing to your own books. Never deletes or overwrites an entry.
create or replace function public.restore_backup(b jsonb) returns integer
language plpgsql set search_path = '' as $$
declare n integer; me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;

  insert into public.accounts as a (name, type, money, opening, opened_on, archived)
  select x.name, x.type, coalesce(x.money, true), coalesce(x.opening, 0), x.opened_on, coalesce(x.archived, false)
    from jsonb_to_recordset(b -> 'accounts') as x (name text, type text, money boolean, opening numeric, opened_on date, archived boolean)
  on conflict (owner, name, type) do update set opening = excluded.opening, opened_on = excluded.opened_on
    where a.opening = 0 and excluded.opening <> 0;

  insert into public.categories as c (name, kind, budget, archived)
  select x.name, x.kind, x.budget, coalesce(x.archived, false)
    from jsonb_to_recordset(b -> 'categories') as x (name text, kind text, budget numeric, archived boolean)
  on conflict (owner, name, kind) do update set budget = excluded.budget
    where c.budget is null and excluded.budget is not null;

  -- link payable and prepaid accounts to their expense heads again
  update public.accounts a set head_id = c.id
    from jsonb_to_recordset(b -> 'accounts') as x (name text, type text, head text, head_kind text)
    join public.categories c on c.owner = me and c.name = x.head and c.kind = coalesce(x.head_kind, 'outflow')
   where (c.kind = 'outflow' or a.type = 'asset') and a.owner = me and a.name = x.name and a.type = x.type and a.head_id is null and not (a.type = 'asset' and a.money)
     and not exists (select 1 from public.accounts o where o.owner = me and o.head_id = c.id and o.type = a.type);

  insert into public.transactions (ref, tx_date, kind, amount, category_id, account_id, to_account_id, note, reversed, created_by, created_at, voided_at)
  select x.ref, x.date, x.kind, x.amount, c.id, a.id, t.id, x.note, coalesce(x.reversed, false), me, coalesce(x.created_at, now()), x.voided_at
    from jsonb_to_recordset(b -> 'entries') as x (ref text, date date, kind text, amount numeric, category text,
           account text, account_type text, to_account text, to_account_type text, note text, reversed boolean,
           created_at timestamptz, voided_at timestamptz)
    left join public.categories c on c.owner = me and c.name = x.category and c.kind = x.kind
    left join public.accounts a on a.owner = me and a.name = x.account and a.type = x.account_type
    left join public.accounts t on t.owner = me and t.name = x.to_account and t.type = x.to_account_type
   where not exists (select 1 from public.transactions o where o.created_by = me and o.ref = x.ref);
  get diagnostics n = row_count;

  insert into public.closed_months (month, closing_balance)
  select x.month, x.closing_balance from jsonb_to_recordset(b -> 'closed_months') as x (month text, closing_balance numeric)
  on conflict do nothing;
  return n;
end $$;

-- ---------- Security: only logged-in (invited) family members --------
-- Each person sees and changes only their own rows. Nobody can delete an entry; it is voided instead.
alter table public.profiles      enable row level security;
alter table public.accounts      enable row level security;
alter table public.categories    enable row level security;
alter table public.transactions  enable row level security;
alter table public.closed_months enable row level security;

create policy "own" on public.profiles      for all to authenticated using (id = (select auth.uid()))         with check (id = (select auth.uid()));
create policy "own" on public.accounts      for all to authenticated using (owner = (select auth.uid()))      with check (owner = (select auth.uid()));
create policy "own" on public.categories    for all to authenticated using (owner = (select auth.uid()))      with check (owner = (select auth.uid()));
create policy "own" on public.closed_months for all to authenticated using (owner = (select auth.uid()))      with check (owner = (select auth.uid()));
create policy "own" on public.transactions  for all to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

revoke all on public.profiles, public.accounts, public.categories, public.transactions, public.closed_months from anon, authenticated;
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.accounts, public.categories, public.transactions to authenticated;
grant select, insert, update, delete on public.closed_months to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on function public.handle_new_user(), public.start_books(uuid), public.guard_transaction(), public.guard_account(), public.set_code(),
  public.check_month_open(date, uuid), public.reopen_month(text), public.restore_backup(jsonb) from public, anon, authenticated;
grant execute on function public.check_month_open(date, uuid), public.reopen_month(text), public.restore_backup(jsonb) to authenticated;

commit;
notify pgrst, 'reload schema';

select (select count(*) from public.profiles) as logins, (select count(*) from public.accounts) as accounts,
       (select count(*) from public.categories) as heads, (select count(*) from public.transactions) as entries;
