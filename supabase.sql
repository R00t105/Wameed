-- ============================================================
-- Mirrors store — Supabase setup (run ONCE in the SQL Editor)
-- Dashboard → SQL Editor → New query → paste this whole file → Run.
-- No card is needed for the Supabase Free plan.
-- Re-running this file is safe: tables/policies are dropped and
-- recreated, and the 6 starter products are only seeded when the
-- products table is empty.
-- After this, create the admin user (README step 3) and run
-- admin-setup.sql with that user's email.
-- ============================================================

-- ------------------------- tables -------------------------
create table if not exists public.products (
  id bigint generated always as identity primary key,
  name text not null,
  price numeric(12, 2) not null check (price > 0),
  size text not null,
  shape text not null default '',
  frame text not null default '',
  description text not null default '',
  category text not null default 'عام',
  images jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value text not null
);

-- Who is an admin? One row per admin, pointing at an Auth user.
-- Admin users are created in the Supabase dashboard (Authentication
-- → Users), never by public sign-up. See admin-setup.sql.
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Keep updated_at fresh on product edits.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ------------------- Row Level Security -------------------
alter table public.products enable row level security;
alter table public.settings enable row level security;
alter table public.admins enable row level security;

-- Products: anyone can read; only admins can write.
drop policy if exists "Public read products" on public.products;
create policy "Public read products"
  on public.products for select using (true);

drop policy if exists "Admin insert products" on public.products;
create policy "Admin insert products"
  on public.products for insert
  with check (exists (select 1 from public.admins where user_id = auth.uid()));

drop policy if exists "Admin update products" on public.products;
create policy "Admin update products"
  on public.products for update
  using (exists (select 1 from public.admins where user_id = auth.uid()))
  with check (exists (select 1 from public.admins where user_id = auth.uid()));

drop policy if exists "Admin delete products" on public.products;
create policy "Admin delete products"
  on public.products for delete
  using (exists (select 1 from public.admins where user_id = auth.uid()));

-- Settings (WhatsApp number): anyone can read; only admins can write.
drop policy if exists "Public read settings" on public.settings;
create policy "Public read settings"
  on public.settings for select using (true);

drop policy if exists "Admin write settings" on public.settings;
create policy "Admin write settings"
  on public.settings for all
  using (exists (select 1 from public.admins where user_id = auth.uid()))
  with check (exists (select 1 from public.admins where user_id = auth.uid()));

-- Admins: a signed-in user can only see their own row (used by the
-- dashboard to check "is this user an admin?"). Rows are created
-- from the SQL Editor, not through the API.
drop policy if exists "Users read own admin row" on public.admins;
create policy "Users read own admin row"
  on public.admins for select using (auth.uid() = user_id);

-- ---------------------- Storage bucket ----------------------
-- Public bucket for product photos uploaded from the dashboard.
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = excluded.public;

-- Storage policies on storage.objects.
drop policy if exists "Public read product images" on storage.objects;
create policy "Public read product images"
  on storage.objects for select using (bucket_id = 'product-images');

drop policy if exists "Admin upload product images" on storage.objects;
create policy "Admin upload product images"
  on storage.objects for insert
  with check (
    bucket_id = 'product-images'
    and exists (select 1 from public.admins where user_id = auth.uid())
  );

drop policy if exists "Admin update product images" on storage.objects;
create policy "Admin update product images"
  on storage.objects for update
  using (
    bucket_id = 'product-images'
    and exists (select 1 from public.admins where user_id = auth.uid())
  )
  with check (
    bucket_id = 'product-images'
    and exists (select 1 from public.admins where user_id = auth.uid())
  );

drop policy if exists "Admin delete product images" on storage.objects;
create policy "Admin delete product images"
  on storage.objects for delete
  using (
    bucket_id = 'product-images'
    and exists (select 1 from public.admins where user_id = auth.uid())
  );

-- ------------------------- seed data -------------------------
-- WhatsApp number: 01080908274 with Egypt code 20, no leading zero, no +.
insert into public.settings (key, value)
values ('whatsapp_number', '201080908274')
on conflict (key) do nothing;

-- Delivery price per governorate (EGP). 300 everywhere by default;
-- the admin dashboard can change each one, stored as one JSON object.
insert into public.settings (key, value)
values ('delivery_rates', '{"القاهرة":300,"الجيزة":300,"القليوبية":300,"الإسكندرية":300,"البحيرة":300,"مطروح":300,"دمياط":300,"الدقهلية":300,"كفر الشيخ":300,"الغربية":300,"المنوفية":300,"الشرقية":300,"بورسعيد":300,"الإسماعيلية":300,"السويس":300,"الفيوم":300,"بني سويف":300,"المنيا":300,"أسيوط":300,"سوهاج":300,"قنا":300,"الأقصر":300,"أسوان":300,"البحر الأحمر":300,"الوادي الجديد":300,"شمال سيناء":300,"جنوب سيناء":300}')
on conflict (key) do nothing;

-- 6 starter mirrors, seeded only when the table is empty.
-- Replace their photos from the dashboard with your real photos.
insert into public.products (name, price, size, shape, frame, description, category, images)
select * from (values
  (
    'مراية قوس ذهبية', 2450, '120 × 80 سم', 'قوس', 'إطار ذهبي معدني',
    'مراية قوس أنيقة بإطار ذهبي رفيع، بتنوّر أي مدخل أو أوضة نوم وبتدي إحساس بالوسع.',
    'قوس',
    '["https://images.unsplash.com/photo-1618220179428-22790b461013?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?q=80&w=1200&auto=format&fit=crop"]'::jsonb
  ),
  (
    'مراية دائرية بإضاءة LED', 3200, 'قطر 80 سم', 'دائرية', 'إطار أسود + إضاءة LED',
    'مراية دائرية بإضاءة LED حوالين الإطار، مثالية للحمام وأوضة المكياج، إضاءة واضحة ومريحة للعين.',
    'دائرية',
    '["https://images.unsplash.com/photo-1584622650111-993a426fbf0a?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1620626011761-996317b8d101?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?q=80&w=1200&auto=format&fit=crop"]'::jsonb
  ),
  (
    'مراية مستطيلة بإطار خشبي', 1850, '150 × 90 سم', 'مستطيلة', 'إطار خشب طبيعي',
    'مراية مستطيلة كلاسيك بإطار خشب طبيعي دافي، مناسبة للريسبشن وغرف المعيشة.',
    'مستطيلة',
    '["https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1616046229478-9901c5536a45?q=80&w=1200&auto=format&fit=crop"]'::jsonb
  ),
  (
    'مراية موجة عضوية', 2750, '110 × 70 سم', 'موجة / عضوي', 'بدون إطار',
    'مراية بشكل موجة عضوي غير تقليدي، قطعة ديكور بحد ذاتها، بتليق على الأماكن المودرن والكافيهات.',
    'موجة',
    '["https://images.unsplash.com/photo-1631679706909-1844bbd07221?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1615873968403-89e068629265?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?q=80&w=1200&auto=format&fit=crop"]'::jsonb
  ),
  (
    'مراية حمام ضد البخار', 2950, '90 × 60 سم', 'مستطيلة', 'ألومنيوم + إضاءة',
    'مراية حمام بطبقة ضد البخار وإضاءة مدمجة، بتفضل واضحة بعد الدش السخن على طول.',
    'حمام',
    '["https://images.unsplash.com/photo-1617806118233-18e1de247200?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1615874959474-d609969a20ed?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1584622650111-993a426fbf0a?q=80&w=1200&auto=format&fit=crop"]'::jsonb
  ),
  (
    'مراية أرضية طويلة', 3600, '180 × 60 سم', 'مستطيلة طويلة', 'إطار أسود رفيع',
    'مراية أرضية كاملة الطول للبس والتصوير، ثابتة وآمنة، بتكمل أي أوضة أو محل ملابس.',
    'أرضية',
    '["https://images.unsplash.com/photo-1616594039964-ae9021a400a0?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1595428774223-ef52624120d2?q=80&w=1200&auto=format&fit=crop", "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?q=80&w=1200&auto=format&fit=crop"]'::jsonb
  )
) as seed (name, price, size, shape, frame, description, category, images)
where not exists (select 1 from public.products);

-- Next step (do NOT run yet): after you create the admin user in
-- Authentication → Users, run admin-setup.sql with that user's email.
