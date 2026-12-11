-- ============================================================
-- Booking Que — Supabase Database Schema
-- สำหรับร้าน "อาร์ม กางโหรา" (@383dcsur)
-- วิธีใช้: คัดลอกทั้งหมดไปวางใน Supabase SQL Editor แล้วกด Run
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- 1. ตารางแพ็กเกจบริการ (Packages)
create table if not exists public.packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  category text not null default 'thai_astrology'
    check (category in ('thai_astrology', 'tarot')),
  duration_minutes integer not null default 60 check (duration_minutes > 0),
  price numeric(10, 2) not null default 0 check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- รองรับการอัปเกรดตารางเดิมที่ยังไม่มีคอลัมน์ category
alter table public.packages
  add column if not exists category text not null default 'thai_astrology'
  check (category in ('thai_astrology', 'tarot'));

-- 2. ตารางเวลาทำการรายสัปดาห์ (Business Hours)
-- day_of_week: 0 = อาทิตย์, 1 = จันทร์, ..., 6 = เสาร์
create table if not exists public.business_hours (
  id serial primary key,
  day_of_week smallint not null unique check (day_of_week between 0 and 6),
  is_open boolean not null default true,
  open_time time not null default '10:00:00',
  close_time time not null default '20:00:00',
  slot_interval_minutes integer not null default 60 check (slot_interval_minutes >= 15)
);

-- 3. ตารางวันหยุดพิเศษ (Blocked Dates)
create table if not exists public.blocked_dates (
  id uuid primary key default gen_random_uuid(),
  blocked_date date not null unique,
  reason text default 'วันหยุดร้าน',
  created_at timestamptz not null default now()
);

-- 3.1 ตารางปิดรับคิวเฉพาะช่วงเวลาในวันนั้น (Blocked Time Slots)
create table if not exists public.blocked_slots (
  id uuid primary key default gen_random_uuid(),
  blocked_date date not null,
  start_time time not null,
  end_time time not null,
  reason text default 'ปิดรับคิวช่วงเวลานี้',
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists idx_blocked_slots_date on public.blocked_slots (blocked_date);

-- 4. ตารางการจองคิว (Bookings)
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_code text not null unique,
  package_id uuid not null references public.packages(id) on delete restrict,
  booking_date date not null,
  start_time time not null,
  end_time time not null,
  customer_name text not null,
  customer_phone text not null,
  customer_note text default '',
  line_user_id text not null,
  line_display_name text default '',
  line_picture_url text default '',
  total_price numeric(10, 2) not null default 0,
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'awaiting_verification', 'confirmed', 'completed', 'cancelled', 'expired')),
  payment_method text not null default 'promptpay_slip',
  slip_url text default '',
  meeting_url text default '',
  google_event_id text default '',
  reminded_at timestamptz,
  hold_expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- รองรับการอัปเกรดตาราง bookings เดิมให้มีคอลัมน์ Google Meet, แจ้งเตือนก่อนถึงคิว และสถานะ completed
alter table public.bookings add column if not exists meeting_url text default '';
alter table public.bookings add column if not exists google_event_id text default '';
alter table public.bookings add column if not exists reminded_at timestamptz;
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending_payment', 'awaiting_verification', 'confirmed', 'completed', 'cancelled', 'expired'));

-- Index เพื่อค้นหาคิวตามวันที่และลูกค้าได้เร็ว
create index if not exists idx_bookings_date_status on public.bookings (booking_date, status);
create index if not exists idx_bookings_line_user on public.bookings (line_user_id, created_at desc);

-- ป้องกันการจองชนกันในวันและเวลาเดียวกัน (เฉพาะคิวที่ยัง Active)
create unique index if not exists uniq_active_booking_slot
  on public.bookings (booking_date, start_time)
  where status in ('pending_payment', 'awaiting_verification', 'confirmed');

-- Trigger อัปเดต updated_at อัตโนมัติ
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_bookings_updated_at on public.bookings;
create trigger trg_bookings_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- 5. ตารางหลักสูตรคอร์สเรียนพยากรณ์ (Courses)
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text default '',
  description text not null default '',
  duration_label text not null default '',
  total_sessions integer not null default 12 check (total_sessions > 0),
  total_hours integer not null default 24 check (total_hours > 0),
  minutes_per_session integer not null default 120 check (minutes_per_session > 0),
  price numeric(10, 2) not null default 0 check (price >= 0),
  price_label text not null default '',
  image_url text default '',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 6. ตารางการลงทะเบียนเรียนคอร์ส (Course Enrollments)
create table if not exists public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  enrollment_code text not null unique,
  course_id uuid not null references public.courses(id) on delete restrict,
  customer_name text not null,
  customer_phone text not null,
  customer_note text default '',
  line_user_id text not null,
  line_display_name text default '',
  line_picture_url text default '',
  total_price numeric(10, 2) not null default 0,
  sessions_total integer not null default 12,
  sessions_used integer not null default 0,
  minutes_per_session integer not null default 120,
  status text not null default 'awaiting_verification'
    check (status in ('awaiting_verification', 'confirmed', 'completed', 'cancelled')),
  slip_url text default '',
  paid_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_enrollments_line_user on public.course_enrollments (line_user_id, created_at desc);
create index if not exists idx_enrollments_status on public.course_enrollments (status, created_at desc);

-- อัปเกรดตาราง bookings ให้รองรับการลงเวลาเรียนของคอร์สด้วย
alter table public.bookings alter column package_id drop not null;
alter table public.bookings add column if not exists course_enrollment_id uuid references public.course_enrollments(id) on delete set null;
alter table public.bookings add column if not exists session_number integer;

drop trigger if exists trg_enrollments_updated_at on public.course_enrollments;
create trigger trg_enrollments_updated_at
  before update on public.course_enrollments
  for each row execute function public.set_updated_at();

-- ============================================================
-- Row Level Security (RLS)
-- Backend API จะใช้ Service Role Key (bypass RLS)
-- แต่เปิด RLS ไว้เพื่อความปลอดภัยสูงสุดไม่ให้ฝั่ง Client แก้ข้อมูลตรงๆ
-- ============================================================
alter table public.packages enable row level security;
alter table public.business_hours enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.blocked_slots enable row level security;
alter table public.bookings enable row level security;
alter table public.courses enable row level security;
alter table public.course_enrollments enable row level security;

-- อนุญาตให้อ่าน packages / business_hours / blocked_dates ได้แบบ public
drop policy if exists "Public can read active packages" on public.packages;
create policy "Public can read active packages"
  on public.packages for select
  using (is_active = true);

drop policy if exists "Public can read business hours" on public.business_hours;
create policy "Public can read business hours"
  on public.business_hours for select
  using (true);

drop policy if exists "Public can read blocked dates" on public.blocked_dates;
create policy "Public can read blocked dates"
  on public.blocked_dates for select
  using (true);

drop policy if exists "Public can read blocked slots" on public.blocked_slots;
create policy "Public can read blocked slots"
  on public.blocked_slots for select
  using (true);

drop policy if exists "Public can read active courses" on public.courses;
create policy "Public can read active courses"
  on public.courses for select
  using (is_active = true);

-- ============================================================
-- Storage Bucket สำหรับเก็บสลิปโอนเงิน (Private Bucket — ดูผ่าน Signed URL เท่านั้น)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('payment-slips', 'payment-slips', false)
on conflict (id) do update set public = false;

drop policy if exists "Public can view payment slips" on storage.objects;

-- ============================================================
-- Seed Data เริ่มต้น (สามารถแก้ไข/ลบได้ในหน้า /admin)
-- ============================================================
insert into public.packages (name, description, category, duration_minutes, price, is_active, sort_order)
select * from (values
  ('ดูดวงพื้นดวง + จรรายปี (โหราศาสตร์ไทย)', 'วิเคราะห์พื้นดวงชะตา การงาน การเงิน ความรัก สุขภาพ และแนวโน้มตลอด 1 ปีเต็ม พร้อมถาม-ตอบได้ไม่จำกัดในเวลา', 'thai_astrology', 60, 999.00, true, 1),
  ('ดูดวงเจาะลึกเฉพาะเรื่อง (โหราศาสตร์ไทย)', 'เจาะลึก 1-2 ประเด็นสำคัญ เช่น การงาน ย้ายงาน ความรัก หรือการลงทุน ตามหลักดาวจร', 'thai_astrology', 30, 599.00, true, 2),
  ('วางฤกษ์มงคล (เปิดกิจการ / ขึ้นบ้านใหม่ / ออกรถ)', 'คำนวณฤกษ์มงคลเฉพาะบุคคลตามหลักโหราศาสตร์ไทย พร้อมคำแนะนำการเตรียมตัว', 'thai_astrology', 45, 1490.00, true, 3),
  ('เปิดไพ่ทาโรต์ 10 ใบ (Celtic Cross — ภาพรวมชีวิต)', 'เปิดไพ่ทาโรต์เจาะลึกภาพรวมปัจจุบัน อุปสรรค ความรัก การงาน และแนวทางตัดสินใจใน 3-6 เดือน', 'tarot', 45, 699.00, true, 4),
  ('เปิดไพ่ทาโรต์ ถาม-ตอบเฉพาะเรื่อง (30 นาที)', 'เลือกเปิดไพ่เจาะประเด็นเร่งด่วน ความรัก ความสัมพันธ์ การงาน หรือทางเลือกที่กำลังลังเล', 'tarot', 30, 399.00, true, 5)
) as seed(name, description, category, duration_minutes, price, is_active, sort_order)
where not exists (select 1 from public.packages);

insert into public.courses (title, subtitle, description, duration_label, total_sessions, total_hours, minutes_per_session, price, price_label, image_url, is_active, sort_order)
select * from (values
  (
    'โหราศาสตร์ไทยพื้นฐานสู่การพยากรณ์ (6 เดือน)',
    'Thai Astrology Foundation',
    'เรียนรู้โหราศาสตร์ไทยอย่างเป็นระบบ ตั้งแต่จักรราศี ทศเคราะห์ มาตรฐานดาว เรือนภพ ตรียางค์ นวางค์ และกฎเกณฑ์ทางโหราศาสตร์ สู่การวิเคราะห์และออกคำพยากรณ์ด้วยตนเอง',
    '6 เดือน • 24 ครั้ง • 48 ชั่วโมง • เรียนตัวต่อตัว',
    24,
    48,
    120,
    5000.00,
    'เริ่มต้น 5,000 บาท/เดือน',
    '/images/thai-astro-2.png',
    true,
    1
  ),
  (
    'โหราศาสตร์ไทยศึกษาอิสระ',
    'Personalized Thai Astrology Mentorship',
    'ออกแบบเส้นทางการเรียนโหราศาสตร์ตามความสนใจและเป้าหมายของคุณ เลือกศึกษาเฉพาะวิชา เจาะลึกศาสตร์ขั้นสูง หรือต่อยอดทักษะการพยากรณ์โดยไม่จำกัดระยะเวลา',
    'ไม่จำกัดระยะเวลา • 4 ครั้ง/เดือน • 8 ชั่วโมง/เดือน • เรียนตัวต่อตัว',
    4,
    8,
    120,
    4000.00,
    '4,000 บาท/เดือน',
    '/images/thai-astro-3.png',
    true,
    2
  ),
  (
    'ไพ่ทาโรต์จากสัญลักษณ์สู่การพยากรณ์ (3 เดือน)',
    'Tarot Reading and Symbolism',
    'เรียนรู้ความหมายของไพ่ทั้ง 78 ใบ ผ่านภาษาของสัญลักษณ์ ธาตุ ตัวเลข และโหราศาสตร์ พร้อมฝึกเทคนิคการวางไพ่ การตีความ และการสร้างคำพยากรณ์ในสไตล์ของตนเอง',
    '3 เดือน • 12 ครั้ง • 24 ชั่วโมง • เรียนตัวต่อตัว',
    12,
    24,
    120,
    4000.00,
    'เริ่มต้น 4,000 บาท/เดือน',
    '/images/tarot-2.jpg',
    true,
    3
  )
) as seed(title, subtitle, description, duration_label, total_sessions, total_hours, minutes_per_session, price, price_label, image_url, is_active, sort_order)
where not exists (select 1 from public.courses);

insert into public.business_hours (day_of_week, is_open, open_time, close_time, slot_interval_minutes)
values
  (0, true, '10:00:00', '20:00:00', 60),
  (1, true, '10:00:00', '20:00:00', 60),
  (2, true, '10:00:00', '20:00:00', 60),
  (3, true, '10:00:00', '20:00:00', 60),
  (4, true, '10:00:00', '20:00:00', 60),
  (5, true, '10:00:00', '20:00:00', 60),
  (6, true, '10:00:00', '20:00:00', 60)
on conflict (day_of_week) do nothing;
