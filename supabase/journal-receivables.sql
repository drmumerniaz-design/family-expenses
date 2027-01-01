-- =====================================================================
-- Family Expenses: journal entries and receivables.
--
-- Run once in the Supabase SQL Editor. It adds one yes/no column to the
-- entries table (false for every existing entry), lets a non-money asset
-- be the receivable of an income head, and updates the restore function.
-- No existing entry, amount or balance is changed.
-- =====================================================================
begin;
alter table public.transactions add column if not exists reversed boolean not null default false;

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

do $$ begin
  if exists (select 1 from public.transactions where reversed) then raise exception 'CANCELLED: an existing entry would change. Nothing was changed.'; end if;
end $$;
commit;
notify pgrst, 'reload schema';
select (select count(*) from public.transactions) as entries, (select count(*) from public.transactions where reversed) as reversed_entries;
