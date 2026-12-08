-- ============================================================
-- Make one Auth user an admin. Run AFTER creating that user in
-- Authentication → Users in the Supabase dashboard.
-- 1) Replace admin@example.com with the admin user's email.
-- 2) Run in the SQL Editor.
-- Safe to re-run: on conflict does nothing.
-- ============================================================

insert into public.admins (user_id)
select id from auth.users where email = 'admin@example.com'
on conflict (user_id) do nothing;
