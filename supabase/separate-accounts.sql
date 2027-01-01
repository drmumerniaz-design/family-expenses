-- =====================================================================
-- Family Expenses: turn the shared books into separate books per login.
--
-- Run once in the Supabase SQL Editor on the shared version. Each entry
-- goes to the person who entered it. Shared accounts, budgets and opening
-- balances stay with the first login. Everyone else gets their own copies
-- of the heads and accounts they used, plus the standard starting ones.
-- At the end every entry is compared with its original: if anything at
-- all differs, the whole change is cancelled.
-- =====================================================================
begin;
lock table public.accounts, public.categories, public.transactions, public.closed_months in exclusive mode;

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'owner') then
    raise exception 'STOPPED: the books are already separate. Nothing was changed.';
  end if;
end $$;

-- what every entry says now, in words, to compare with at the end
create temporary table entries_before on commit drop as
select t.id, t.ref, t.tx_date, t.kind, t.amount, c.name as head, c.kind as head_kind, a.name as account, a.type as account_type,
       b.name as to_account, b.type as to_type, t.note, t.created_by, t.created_at, t.updated_by, t.updated_at, t.voided_at
  from public.transactions t left join public.categories c on c.id = t.category_id
  join public.accounts a on a.id = t.account_id left join public.accounts b on b.id = t.to_account_id;
create temporary table openings_before on commit drop as
select id, name, type, opening, opened_on, archived from public.accounts;
create temporary table first_login on commit drop as select id from auth.users order by created_at, id limit 1;

alter table public.transactions disable trigger transactions_guard;
alter table public.accounts disable trigger accounts_guard;

-- ---------- Owners ---------------------------------------------------
alter table public.accounts   add column owner uuid references public.profiles (id) on delete cascade;
alter table public.categories add column owner uuid references public.profiles (id) on delete cascade;
update public.accounts   set owner = (select id from first_login);
update public.categories set owner = (select id from first_login);
alter table public.accounts   alter column owner set not null, alter column owner set default auth.uid(),
  drop constraint accounts_name_type_key, add unique (owner, name, type), add unique (id, owner);
alter table public.categories alter column owner set not null, alter column owner set default auth.uid(),
  drop constraint categories_name_kind_key, add unique (owner, name, kind), add unique (id, owner);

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

-- ---------- Books for everyone else ----------------------------------
select public.start_books(id) from public.profiles where id <> (select id from first_login);
insert into public.accounts (owner, name, type)
select distinct e.created_by, v.name, v.type from entries_before e
  cross join lateral (values (e.account, e.account_type), (e.to_account, e.to_type)) as v (name, type)
 where v.name is not null on conflict do nothing;
insert into public.categories (owner, name, kind)
select distinct created_by, head, head_kind from entries_before where head is not null on conflict do nothing;

update public.transactions t
   set account_id    = (select a.id from public.accounts a   where a.owner = e.created_by and a.name = e.account    and a.type = e.account_type),
       to_account_id = (select a.id from public.accounts a   where a.owner = e.created_by and a.name = e.to_account and a.type = e.to_type),
       category_id   = (select c.id from public.categories c where c.owner = e.created_by and c.name = e.head       and c.kind = e.head_kind)
  from entries_before e where e.id = t.id and t.created_by <> (select id from first_login);

-- an entry can only use heads and accounts of the same person
alter table public.transactions
  drop constraint transactions_category_id_fkey, drop constraint transactions_account_id_fkey, drop constraint transactions_to_account_id_fkey,
  drop constraint transactions_ref_key, add constraint transactions_ref_key unique (created_by, ref),
  add constraint transactions_category_fk   foreign key (category_id, created_by)   references public.categories (id, owner),
  add constraint transactions_account_fk    foreign key (account_id, created_by)    references public.accounts (id, owner),
  add constraint transactions_to_account_fk foreign key (to_account_id, created_by) references public.accounts (id, owner);
drop index if exists public.transactions_tx_date_idx;
create index transactions_owner_date_idx on public.transactions (created_by, tx_date);

-- ---------- Closed months: months closed for all stay closed for each -
alter table public.closed_months add column owner uuid references public.profiles (id) on delete cascade;
alter table public.closed_months drop constraint closed_months_pkey;
update public.closed_months set owner = (select id from first_login);
insert into public.closed_months (owner, month, closed_at)
select p.id, m.month, m.closed_at from public.profiles p cross join public.closed_months m where p.id <> m.owner;
alter table public.closed_months alter column owner set not null, alter column owner set default auth.uid(),
  add primary key (owner, month), drop column closed_by;

-- ---------- Rules, now per person ------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(split_part(new.email, '@', 1), ''), 'Family member')) on conflict (id) do nothing;
  perform public.start_books(new.id);
  return new;
end $$;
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
drop function public.check_month_open(date);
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
create or replace function public.restore_backup(b jsonb) returns integer
language plpgsql set search_path = '' as $$
declare n integer; me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;

  insert into public.accounts as a (name, type, opening, opened_on, archived)
  select x.name, x.type, coalesce(x.opening, 0), x.opened_on, coalesce(x.archived, false)
    from jsonb_to_recordset(b -> 'accounts') as x (name text, type text, opening numeric, opened_on date, archived boolean)
  on conflict (owner, name, type) do update set opening = excluded.opening, opened_on = excluded.opened_on
    where a.opening = 0 and excluded.opening <> 0;

  insert into public.categories as c (name, kind, budget, archived)
  select x.name, x.kind, x.budget, coalesce(x.archived, false)
    from jsonb_to_recordset(b -> 'categories') as x (name text, kind text, budget numeric, archived boolean)
  on conflict (owner, name, kind) do update set budget = excluded.budget
    where c.budget is null and excluded.budget is not null;

  insert into public.transactions (ref, tx_date, kind, amount, category_id, account_id, to_account_id, note, created_by, created_at, voided_at)
  select x.ref, x.date, x.kind, x.amount, c.id, a.id, t.id, x.note, me, coalesce(x.created_at, now()), x.voided_at
    from jsonb_to_recordset(b -> 'entries') as x (ref text, date date, kind text, amount numeric, category text,
           account text, account_type text, to_account text, to_account_type text, note text,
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

alter table public.transactions enable trigger transactions_guard;
alter table public.accounts enable trigger accounts_guard;

drop policy "read" on public.profiles; drop policy "own" on public.profiles;
drop policy "family" on public.accounts; drop policy "family" on public.categories; drop policy "family" on public.closed_months;
drop policy "read" on public.transactions; drop policy "add" on public.transactions; drop policy "change" on public.transactions;
create policy "own" on public.profiles      for all to authenticated using (id = (select auth.uid()))         with check (id = (select auth.uid()));
create policy "own" on public.accounts      for all to authenticated using (owner = (select auth.uid()))      with check (owner = (select auth.uid()));
create policy "own" on public.categories    for all to authenticated using (owner = (select auth.uid()))      with check (owner = (select auth.uid()));
create policy "own" on public.closed_months for all to authenticated using (owner = (select auth.uid()))      with check (owner = (select auth.uid()));
create policy "own" on public.transactions  for all to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));


revoke all on function public.handle_new_user(), public.start_books(uuid), public.guard_transaction(), public.guard_account(),
  public.check_month_open(date, uuid), public.reopen_month(text), public.restore_backup(jsonb) from public, anon, authenticated;
grant execute on function public.check_month_open(date, uuid), public.reopen_month(text), public.restore_backup(jsonb) to authenticated;


-- ---------- Proof: nothing may differ --------------------------------
do $$
declare changed int; total int; moved int;
begin
  select count(*) into total from entries_before;
  select count(*) into changed from (
    (select * from entries_before except
     select t.id, t.ref, t.tx_date, t.kind, t.amount, c.name, c.kind, a.name, a.type, b.name, b.type, t.note, t.created_by, t.created_at, t.updated_by, t.updated_at, t.voided_at
       from public.transactions t left join public.categories c on c.id = t.category_id and c.owner = t.created_by
       join public.accounts a on a.id = t.account_id and a.owner = t.created_by left join public.accounts b on b.id = t.to_account_id and b.owner = t.created_by)) x;
  select count(*) into moved from (select * from openings_before except
    select id, name, type, opening, opened_on, archived from public.accounts where owner = (select id from first_login)) y;
  if changed <> 0 or moved <> 0 or total <> (select count(*) from public.transactions) then
    raise exception 'CANCELLED: % entries and % accounts would have changed. Nothing was changed.', changed, moved;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';

select p.display_name as member, (select count(*) from public.accounts a where a.owner = p.id) as accounts,
       (select count(*) from public.categories c where c.owner = p.id) as heads,
       (select count(*) from public.transactions t where t.created_by = p.id) as entries,
       (select count(*) from public.transactions t where t.created_by = p.id and t.voided_at is not null) as voided
  from public.profiles p join auth.users u on u.id = p.id order by u.created_at;
