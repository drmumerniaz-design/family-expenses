-- =====================================================================
-- Family Expenses: account codes, and payable / prepaid accounts linked
-- to their expense heads.
--
-- Run once in the Supabase SQL Editor. It adds a code to every account
-- and head, and an optional link from a liability or other asset to an
-- expense head. No entry, amount or balance is changed. Running it a
-- second time stops with an error and changes nothing.
-- =====================================================================
begin;
lock table public.accounts, public.categories in exclusive mode;
alter table public.accounts add column code integer, add column head_id bigint;
alter table public.categories add column code integer;

-- existing accounts and heads take codes in the order they were made
update public.accounts a set code = x.c from (
  select id, case when type = 'liability' then 2000 when money then 1000 else 1200 end
           + row_number() over (partition by owner, type, money order by id) as c from public.accounts) x where x.id = a.id;
update public.categories a set code = x.c from (
  select id, case when kind = 'inflow' then 4000 else 5000 end + row_number() over (partition by owner, kind order by id) as c from public.categories) x where x.id = a.id;

alter table public.accounts add constraint accounts_code_key unique (owner, code);
alter table public.categories add constraint categories_code_key unique (owner, code);
alter table public.accounts add constraint accounts_head_fk foreign key (head_id, owner) references public.categories (id, owner);
create unique index accounts_head_key on public.accounts (owner, head_id, type) where head_id is not null;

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
    if new.head_id is not null and ((new.type = 'asset' and new.money) or not exists
       (select 1 from public.categories c where c.id = new.head_id and c.owner = new.owner and c.kind = 'outflow')) then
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
revoke all on function public.set_code() from public, anon, authenticated;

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
    from jsonb_to_recordset(b -> 'accounts') as x (name text, type text, head text)
    join public.categories c on c.owner = me and c.name = x.head and c.kind = 'outflow'
   where a.owner = me and a.name = x.name and a.type = x.type and a.head_id is null and not (a.type = 'asset' and a.money)
     and not exists (select 1 from public.accounts o where o.owner = me and o.head_id = c.id and o.type = a.type);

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

do $$ begin
  if exists (select 1 from public.accounts where code is null) or exists (select 1 from public.categories where code is null) then
    raise exception 'CANCELLED: a code is missing. Nothing was changed.';
  end if;
end $$;
commit;
notify pgrst, 'reload schema';
select p.display_name as member, (select count(*) from public.accounts a where a.owner = p.id) as accounts,
       (select count(*) from public.categories c where c.owner = p.id) as heads,
       (select min(code) || ' to ' || max(code) from public.categories c where c.owner = p.id and c.kind = 'outflow') as expense_codes,
       (select count(*) from public.transactions t where t.created_by = p.id) as entries
  from public.profiles p order by 1;
