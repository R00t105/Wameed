-- ============================================================
-- Make one Auth user an admin. Run AFTER creating that user in
-- Authentication → Users in the Supabase dashboard.
-- 1) Replace admin@example.com with the admin user's email.
-- 2) Run in the SQL Editor.
-- Email matching is case-insensitive: Supabase stores Auth emails in
-- lowercase, so an exact-case match would silently insert 0 rows.
-- Safe to re-run: on conflict does nothing.
-- ============================================================

insert into public.admins (user_id)
select id from auth.users where lower(email) = lower('admin@example.com')
on conflict (user_id) do nothing;

-- Verify: this should return 1 row. If it returns 0, the user does not
-- exist in this project or the email does not match.
select user_id from public.admins;
