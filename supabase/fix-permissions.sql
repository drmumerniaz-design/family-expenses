-- Run this ONLY if schema.sql was already run and the app says
-- "permission denied" or shows no categories.
-- Supabase → SQL Editor → New query → paste → Run.  Safe to run more than once.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Make sure every invited user has a profile row
insert into public.profiles (id, display_name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- Make sure the settings row exists
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
