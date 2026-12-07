# คู่มือตั้งค่า Google Meet อัตโนมัติ + แจ้งเตือนก่อนถึงคิว 30 นาที (ฟรี 100%)

คู่มือนี้ช่วยให้ระบบ `BookingQue`:
1. **สร้างลิงก์ Google Meet + ลงนัดบน Google Calendar (`9teenvis@gmail.com`) อัตโนมัติ** ทันทีที่แอดมินกด **ยืนยันคิว**
2. **ลบตารางนัดออกจาก Google Calendar อัตโนมัติ** หากแอดมินกดยกเลิกคิว
3. **ส่ง LINE แจ้งเตือนพร้อมปุ่ม "เข้าห้องดูดวง (Google Meet)"** ให้ทั้งลูกค้าและแอดมินก่อนถึงคิว 30 นาที

---

## ส่วนที่ 1: เพิ่มคอลัมน์ใน Supabase (รันครั้งเดียว)

ไปที่ **Supabase → SQL Editor** แล้วรันคำสั่งนี้:
```sql
alter table public.bookings add column if not exists meeting_url text default '';
alter table public.bookings add column if not exists google_event_id text default '';
alter table public.bookings add column if not exists reminded_at timestamptz;
```

---

## ส่วนที่ 2: สร้าง Google OAuth Credentials (ฟรี ไม่ต้องผูกบัตร)

1. เข้า [Google Cloud Console](https://console.cloud.google.com/) ด้วยบัญชี `9teenvis@gmail.com`
2. สร้างโปรเจกต์ใหม่ชื่อ `BookingQue` (หรือเลือกโปรเจกต์ที่มีอยู่)
3. ไปที่ **APIs & Services → Library** → เปิดใช้งาน (**Enable**) ทั้ง 2 ตัวนี้:
   - **`Google Calendar API`** (สร้างนัดหมายและห้อง Meet)
   - **`Google Meet REST API`** (ตั้งค่าห้องเป็น `OPEN` ให้ลูกค้าเข้าห้องได้เลยไม่ต้องรอ Host กด Accept)
4. ไปที่ **APIs & Services → OAuth consent screen**:
   - เลือก **External** → กรอกชื่อแอป `BookingQue` และอีเมล `9teenvis@gmail.com` → กด Save ผ่านทุกหน้าจนเสร็จ
   - **สำคัญมาก:** กดปุ่ม **Publish App** (เปลี่ยนจาก `Testing` เป็น **`In production`**) เพื่อให้ `Refresh Token` ไม่หมดอายุใน 7 วัน *(ไม่ต้องกด Verify App)*
5. ไปที่ **APIs & Services → Credentials → + Create Credentials → OAuth client ID**:
   - Application type: เลือก **Web application**
   - Name: `BookingQue Calendar`
   - Authorized redirect URIs: กด Add URI แล้วใส่ **`https://developers.google.com/oauthplayground`**
   - กด **Create** → คัดลอก **`Client ID`** และ **`Client Secret`** เก็บไว้

---

## ส่วนที่ 3: ขอ `GOOGLE_REFRESH_TOKEN` (ทำครั้งเดียวใช้ได้ตลอด)

1. เปิดเว็บ [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/)
2. กดไอคอนรูปเฟือง ⚙️ มุมขวาบน → ติ๊กถูก **`Use your own OAuth credentials`**
3. วาง **`OAuth Client ID`** และ **`OAuth Client secret`** ที่ได้จากส่วนที่ 2 แล้วปิดหน้าต่างเฟือง
4. ในช่องฝั่งซ้าย **Step 1 Select & authorize APIs**:
   - วาง Scope ทั้ง 2 ตัวนี้คั่นด้วยเว้นวรรค (เพื่อให้สร้างห้องและเปิดเข้าห้องอัตโนมัติไม่ต้องกด Accept):
     ```
     https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/meetings.space.settings
     ```
   - กด **Authorize APIs** → ล็อกอินด้วย `9teenvis@gmail.com`
   - ถ้าขึ้นหน้าเตือน *"Google hasn't verified this app"* → กด **Advanced** → กด **Go to BookingQue (unsafe)** → กด **Allow**
5. ใน **Step 2 Exchange authorization code for tokens**:
   - กดปุ่ม **Exchange authorization code for tokens**
   - คัดลอกค่า **`Refresh token`** เก็บไว้

---

## ส่วนที่ 4: ใส่ค่าใน Vercel Environment Variables

ไปที่ Vercel → โปรเจกต์ `booking-que` → **Settings → Environment Variables** แล้วเพิ่ม 5 ตัวนี้ (เลือก Type เป็น **Secret**):

| Key | Value |
| :--- | :--- |
| `GOOGLE_CLIENT_ID` | ค่า Client ID จากส่วนที่ 2 |
| `GOOGLE_CLIENT_SECRET` | ค่า Client Secret จากส่วนที่ 2 |
| `GOOGLE_REFRESH_TOKEN` | ค่า Refresh token จากส่วนที่ 3 |
| `GOOGLE_CALENDAR_ID` | `primary` |
| `CRON_SECRET` | รหัสลับสุ่มยาวๆ (เช่น 32+ ตัวอักษร) |

จากนั้นกด **Redeploy** บน Vercel 1 ครั้ง

---

## ส่วนที่ 5: ตั้งเวลาแจ้งเตือนก่อนถึงคิว 30 นาที (ฟรีบน cron-job.org)

1. สมัครฟรีที่ [cron-job.org](https://cron-job.org/)
2. กด **Create Cronjob**:
   - **Title:** `BookingQue 30-min Reminder`
   - **URL:** `https://<โดเมนหลัก-vercel-ของคุณ>/api/cron/reminders?secret=<ค่า-CRON_SECRET-ของคุณ>`
   - **Execution schedule:** ทุกๆ **5 นาที** (`Every 5 minutes`)
3. กด **Create** — เสร็จเรียบร้อย! ระบบจะเช็กทุก 5 นาทีและส่ง LINE Flex Message พร้อมปุ่มเข้าห้อง Google Meet ให้ทั้งลูกค้าและแอดมินก่อนถึงคิว ~30 นาทีอัตโนมัติ (ส่งแค่ครั้งเดียวต่อคิวไม่ส่งซ้ำ)
