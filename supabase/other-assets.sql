-- =====================================================================
-- Family Expenses: assets other than money (lent, invested, owned).
--
-- Run once in the Supabase SQL Editor. It adds one yes/no column to the
-- accounts table and updates the restore function. No entry, balance or
-- existing account is changed: every account already there stays a
-- money account. Safe to run twice.
-- =====================================================================
begin;
alter table public.accounts add column if not exists money boolean not null default true;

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
commit;
notify pgrst, 'reload schema';
select (select count(*) from public.accounts) as accounts, (select count(*) from public.accounts where not money) as other_assets,
       (select count(*) from public.transactions) as entries;
