-- =============================================================
-- EL FANNAN — المرحلة 1: النواة الشغالة
-- الجداول + الصلاحيات (RLS) + الدوال. يتشغّل مرة واحدة في SQL Editor.
-- =============================================================

create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('owner','manager','staff');
exception when duplicate_object then null; end $$;

-- ---------------- الجداول ----------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'EGP',
  created_at timestamptz not null default now()
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  address text,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,
  full_name text,
  role public.app_role not null default 'staff',
  created_at timestamptz not null default now()
);

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null,
  kind text not null default 'PS5',
  hourly_price numeric(10,2) not null default 30 check (hourly_price >= 0),
  status text not null default 'free' check (status in ('free','busy','maintenance')),
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  device_id uuid not null references public.devices(id),
  opened_by uuid references public.profiles(id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  hourly_price numeric(10,2) not null,
  minutes numeric(10,2),
  time_total numeric(10,2) not null default 0,
  items_total numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  status text not null default 'open' check (status in ('open','closed')),
  note text
);
create unique index if not exists one_open_session_per_device
  on public.sessions(device_id) where status = 'open';

create table if not exists public.cafeteria_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  price numeric(10,2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.session_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  item_id uuid references public.cafeteria_items(id),
  item_name text not null,
  unit_price numeric(10,2) not null,
  qty integer not null check (qty > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  session_id uuid references public.sessions(id),
  number text not null,
  device_name text,
  minutes numeric(10,2) not null default 0,
  time_total numeric(10,2) not null default 0,
  items_total numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  paid numeric(10,2) not null default 0,
  payment_method text not null default 'cash' check (payment_method in ('cash','wallet','visa')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind text not null check (kind in ('in','out')),
  amount numeric(10,2) not null check (amount > 0),
  reason text,
  session_id uuid references public.sessions(id),
  invoice_id uuid references public.invoices(id),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ---------------- دوال الصلاحيات ----------------
create or replace function public.current_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select shop_id from public.profiles where id = auth.uid();
$$;

create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','manager') from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' from public.profiles where id = auth.uid()), false);
$$;
-- shop_id الافتراضي بيتحدد من البروفايل (بعد ما الدوال بقت موجودة)
alter table public.branches        alter column shop_id set default public.current_shop_id();
alter table public.devices         alter column shop_id set default public.current_shop_id();
alter table public.sessions        alter column shop_id set default public.current_shop_id();
alter table public.cafeteria_items alter column shop_id set default public.current_shop_id();
alter table public.session_items   alter column shop_id set default public.current_shop_id();
alter table public.invoices        alter column shop_id set default public.current_shop_id();
alter table public.cash_movements  alter column shop_id set default public.current_shop_id();

-- ---------------- RLS ----------------
alter table public.shops           enable row level security;
alter table public.branches        enable row level security;
alter table public.profiles        enable row level security;
alter table public.devices         enable row level security;
alter table public.sessions        enable row level security;
alter table public.cafeteria_items enable row level security;
alter table public.session_items   enable row level security;
alter table public.invoices        enable row level security;
alter table public.cash_movements  enable row level security;

-- shops
drop policy if exists shops_select on public.shops;
create policy shops_select on public.shops for select to authenticated
  using (id = public.current_shop_id());
drop policy if exists shops_update on public.shops;
create policy shops_update on public.shops for update to authenticated
  using (id = public.current_shop_id() and public.is_owner())
  with check (id = public.current_shop_id() and public.is_owner());

-- branches
drop policy if exists branches_select on public.branches;
create policy branches_select on public.branches for select to authenticated
  using (shop_id = public.current_shop_id());
drop policy if exists branches_write on public.branches;
create policy branches_write on public.branches for all to authenticated
  using (shop_id = public.current_shop_id() and public.is_manager())
  with check (shop_id = public.current_shop_id() and public.is_manager());

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or shop_id = public.current_shop_id());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (shop_id = public.current_shop_id() and public.is_owner())
  with check (shop_id = public.current_shop_id() and public.is_owner());

-- devices
drop policy if exists devices_select on public.devices;
create policy devices_select on public.devices for select to authenticated
  using (shop_id = public.current_shop_id());
drop policy if exists devices_write on public.devices;
create policy devices_write on public.devices for all to authenticated
  using (shop_id = public.current_shop_id() and public.is_manager())
  with check (shop_id = public.current_shop_id() and public.is_manager());

-- cafeteria items
drop policy if exists items_select on public.cafeteria_items;
create policy items_select on public.cafeteria_items for select to authenticated
  using (shop_id = public.current_shop_id());
drop policy if exists items_write on public.cafeteria_items;
create policy items_write on public.cafeteria_items for all to authenticated
  using (shop_id = public.current_shop_id() and public.is_manager())
  with check (shop_id = public.current_shop_id() and public.is_manager());

-- sessions: القراءة للمحل بس — الفتح والقفل من الدوال بس (مفيش سياسة إدخال)
drop policy if exists sessions_select on public.sessions;
create policy sessions_select on public.sessions for select to authenticated
  using (shop_id = public.current_shop_id());

-- session items
drop policy if exists session_items_select on public.session_items;
create policy session_items_select on public.session_items for select to authenticated
  using (shop_id = public.current_shop_id());

-- invoices
drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated
  using (shop_id = public.current_shop_id());

-- cash: المدير والمالك بس
drop policy if exists cash_select on public.cash_movements;
create policy cash_select on public.cash_movements for select to authenticated
  using (shop_id = public.current_shop_id() and public.is_manager());
drop policy if exists cash_insert on public.cash_movements;
create policy cash_insert on public.cash_movements for insert to authenticated
  with check (shop_id = public.current_shop_id() and public.is_manager() and created_by = auth.uid());

-- ---------------- منح الصلاحيات (API) ----------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.shops, public.branches, public.profiles, public.devices,
  public.sessions, public.cafeteria_items, public.session_items,
  public.invoices, public.cash_movements
  to authenticated;
revoke all on
  public.shops, public.branches, public.profiles, public.devices,
  public.sessions, public.cafeteria_items, public.session_items,
  public.invoices, public.cash_movements
  from anon;

-- ---------------- إنشاء بروفايل تلقائي مع كل حساب جديد ----------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------- دوال التشغيل ----------------
-- 1) إنشاء محل لأول مرة (المستخدم يبقى مالك)
create or replace function public.create_shop(p_name text, p_branch text default 'الفرع الرئيسي')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_shop uuid; v_branch uuid;
begin
  if auth.uid() is null then raise exception 'لازم تسجل دخول الأول'; end if;
  if (select shop_id from public.profiles where id = auth.uid()) is not null then
    raise exception 'عندك محل بالفعل';
  end if;
  insert into public.shops (name) values (p_name) returning id into v_shop;
  insert into public.branches (shop_id, name) values (v_shop, p_branch) returning id into v_branch;
  update public.profiles set shop_id = v_shop, role = 'owner' where id = auth.uid();
  return v_shop;
end $$;

-- 2) بيانات تجريبية (أجهزة + كافيتريا + فرع تاني)
create or replace function public.seed_demo()
returns void language plpgsql security definer set search_path = public as $$
declare v_shop uuid; v_branch uuid; v_branch2 uuid; d text; i record;
begin
  v_shop := public.current_shop_id();
  if v_shop is null then raise exception 'مفيش محل'; end if;
  if not public.is_manager() then raise exception 'مش من صلاحياتك'; end if;
  select id into v_branch from public.branches where shop_id = v_shop order by created_at limit 1;
  if v_branch is null then
    insert into public.branches (shop_id, name) values (v_shop, 'الفرع الرئيسي') returning id into v_branch;
  end if;
  select id into v_branch2 from public.branches where shop_id = v_shop and id <> v_branch limit 1;
  if v_branch2 is null then
    insert into public.branches (shop_id, name) values (v_shop, 'فرع المعادي') returning id into v_branch2;
  end if;
  if not exists (select 1 from public.devices where shop_id = v_shop) then
    foreach d in array array['PS5-1','PS5-2','PS5-3','PS5-4','PS4-1','PC-1'] loop
      insert into public.devices (shop_id, branch_id, name, kind, hourly_price)
      values (v_shop, v_branch,
              d,
              case when d like 'PS5%' then 'PS5' when d like 'PS4%' then 'PS4' else 'PC' end,
              case when d like 'PS5%' then 40 when d like 'PS4%' then 25 else 20 end);
    end loop;
    insert into public.devices (shop_id, branch_id, name, kind, hourly_price)
    values (v_shop, v_branch2, 'PS5-5', 'PS5', 45);
  end if;
  if not exists (select 1 from public.cafeteria_items where shop_id = v_shop) then
    for i in select * from (values
        ('بيبسي', 15::numeric, 24), ('شيبسي', 10::numeric, 30),
        ('ريد بول', 35::numeric, 12), ('قهوة', 20::numeric, 20),
        ('مياه', 5::numeric, 40), ('شوكولاتة', 12::numeric, 18)
      ) as t(nm, pr, st) loop
      insert into public.cafeteria_items (shop_id, name, price, stock)
      values (v_shop, i.nm, i.pr, i.st);
    end loop;
  end if;
end $$;

-- 3) فتح جلسة على جهاز
create or replace function public.open_session(p_device uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_device public.devices; v_id uuid;
begin
  select * into v_device from public.devices where id = p_device;
  if v_device is null or v_device.shop_id <> public.current_shop_id() then
    raise exception 'الجهاز مش موجود في محلك';
  end if;
  if v_device.status <> 'free' then raise exception 'الجهاز مشغول أو خارج الخدمة'; end if;
  if exists (select 1 from public.sessions where device_id = p_device and status = 'open') then
    raise exception 'في جلسة مفتوحة على الجهاز ده بالفعل';
  end if;
  insert into public.sessions (shop_id, branch_id, device_id, opened_by, hourly_price)
  values (v_device.shop_id, v_device.branch_id, v_device.id, auth.uid(), v_device.hourly_price)
  returning id into v_id;
  update public.devices set status = 'busy' where id = v_device.id;
  return v_id;
end $$;

-- 4) إضافة صنف من الكافيتريا على الجلسة (ويخصم من المخزون)
create or replace function public.add_item(p_session uuid, p_item uuid, p_qty integer default 1)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.sessions; it public.cafeteria_items; v_id uuid;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'الكمية لازم تكون أكبر من صفر'; end if;
  select * into s from public.sessions where id = p_session;
  if s is null or s.shop_id <> public.current_shop_id() then raise exception 'الجلسة مش موجودة'; end if;
  if s.status <> 'open' then raise exception 'الجلسة مقفولة'; end if;
  select * into it from public.cafeteria_items where id = p_item for update;
  if it is null or it.shop_id <> s.shop_id then raise exception 'الصنف مش موجود'; end if;
  if it.stock < p_qty then raise exception 'المخزون خلص (المتاح %)', it.stock; end if;
  update public.cafeteria_items set stock = stock - p_qty where id = it.id;
  insert into public.session_items (shop_id, session_id, item_id, item_name, unit_price, qty)
  values (s.shop_id, s.id, it.id, it.name, it.price, p_qty)
  returning id into v_id;
  return v_id;
end $$;

-- 5) قفل الجلسة وحساب الفاتورة
create or replace function public.close_session(p_session uuid, p_method text default 'cash', p_paid numeric default null)
returns public.invoices language plpgsql security definer set search_path = public as $$
declare s public.sessions; v_dev text; v_min numeric; v_time numeric; v_items numeric; v_total numeric;
        v_inv public.invoices; v_num text; v_paid numeric;
begin
  select * into s from public.sessions where id = p_session for update;
  if s is null or s.shop_id <> public.current_shop_id() then raise exception 'الجلسة مش موجودة'; end if;
  if s.status <> 'open' then raise exception 'الجلسة مقفولة بالفعل'; end if;
  select name into v_dev from public.devices where id = s.device_id;
  v_min := greatest(1, ceil(extract(epoch from (now() - s.started_at)) / 60.0));
  v_time := round(v_min / 60.0 * s.hourly_price, 2);
  select coalesce(sum(unit_price * qty), 0) into v_items from public.session_items where session_id = s.id;
  v_total := v_time + v_items;
  v_paid := coalesce(p_paid, v_total);
  update public.sessions
     set ended_at = now(), status = 'closed', minutes = v_min,
         time_total = v_time, items_total = v_items, total = v_total
   where id = s.id;
  update public.devices set status = 'free' where id = s.device_id;
  v_num := 'INV-' || to_char(now(), 'YYMMDD') || '-' ||
           lpad(((select count(*) from public.invoices where shop_id = s.shop_id) + 1)::text, 4, '0');
  insert into public.invoices (shop_id, session_id, number, device_name, minutes, time_total, items_total, total, paid, payment_method, created_by)
  values (s.shop_id, s.id, v_num, v_dev, v_min, v_time, v_items, v_total, v_paid, p_method, auth.uid())
  returning * into v_inv;
  insert into public.cash_movements (shop_id, kind, amount, reason, session_id, invoice_id, created_by)
  values (s.shop_id, 'in', v_paid, 'فاتورة ' || v_num, s.id, v_inv.id, auth.uid());
  return v_inv;
end $$;

-- 6) حركة خزينة يدوية (قبض/صرف) — للمدير والمالك
create or replace function public.add_cash(p_kind text, p_amount numeric, p_reason text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_manager() then raise exception 'الخزينة للمدير والمالك بس'; end if;
  if p_kind not in ('in','out') then raise exception 'نوع الحركة غلط'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ لازم يكون أكبر من صفر'; end if;
  insert into public.cash_movements (shop_id, kind, amount, reason, created_by)
  values (public.current_shop_id(), p_kind, p_amount, p_reason, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.create_shop(text,text)      from public, anon;
revoke all on function public.seed_demo()                   from public, anon;
revoke all on function public.open_session(uuid)            from public, anon;
revoke all on function public.add_item(uuid,uuid,integer)   from public, anon;
revoke all on function public.close_session(uuid,text,numeric) from public, anon;
revoke all on function public.add_cash(text,numeric,text)   from public, anon;
grant execute on function public.create_shop(text,text)        to authenticated;
grant execute on function public.seed_demo()                    to authenticated;
grant execute on function public.open_session(uuid)             to authenticated;
grant execute on function public.add_item(uuid,uuid,integer)    to authenticated;
grant execute on function public.close_session(uuid,text,numeric) to authenticated;
grant execute on function public.add_cash(text,numeric,text)    to authenticated;
grant execute on function public.current_shop_id() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.is_owner() to authenticated;
