# คู่มือการตั้งค่าระบบและวิธีการใช้งาน — BookingQue (อาร์ม กางโหรา)

เอกสารฉบับนี้รวบรวม **ขั้นตอนการตั้งค่าระบบทั้งหมด** และ **คู่มือการใช้งานจริง** ทั้งฝั่งลูกค้าและฝั่งแอดมิน สำหรับระบบจองคิวดูดวงออนไลน์ `BookingQue`

---

## ภาพรวมการทำงานของระบบ

```text
ลูกค้าเปิดจาก Rich Menu ใน LINE OA (@383dcsur)
  │
  ▼
หน้าจองคิว (LINE LIFF — ธีมเขียว–ดำ)
  ├─ 1. เลือกหมวด (โหราศาสตร์ไทย / Tarot) และแพ็กเกจ
  ├─ 2. เลือกวันและช่วงเวลาที่ว่าง (เช็กเวลาทำการ + วันหยุด + ช่วงเวลาที่ปิดรับคิว)
  ├─ 3. กรอกข้อมูลผู้จอง (ล็อกคิว 15 นาที ป้องกันคิวชน)
  └─ 4. สแกน QR Payment + แนบสลิปโอนเงิน
           │
           ▼
  แจ้งเตือนเข้า LINE ส่วนตัวของแอดมินทุกคนทันที (Flex Message)
           │
           ▼
  แอดมินเข้าหน้า /admin → กด "ดูสลิป" → กด "ยืนยันคิว (แจ้ง LINE)"
           ├─ สร้างนัดหมายลง Google Calendar + สร้างห้อง Google Meet ให้อัตโนมัติ
           └─ ส่ง LINE Flex Message ยืนยันคิวพร้อมปุ่ม "เข้าห้องดูดวง (Google Meet)" ให้ลูกค้า
           │
           ▼
  ก่อนถึงเวลานัด 30 นาที (Cron Job ทุก 5 นาที)
           └─ ส่ง LINE แจ้งเตือนพร้อมปุ่ม "เข้าห้องดูดวง" ให้ทั้งลูกค้าและแอดมินอัตโนมัติ
```

---

# ส่วนที่ 1: คู่มือการตั้งค่าระบบ (System Setup)

## 1.1 ตั้งค่าฐานข้อมูล Supabase
1. เข้า [Supabase Dashboard](https://supabase.com/dashboard) → เลือกโปรเจกต์ `BookingQue`
2. ไปที่ **SQL Editor → New query**
3. คัดลอกคำสั่งทั้งหมดจากไฟล์ `supabase/schema.sql` ไปวางแล้วกด **Run**
   - ระบบจะสร้างตาราง 5 ตาราง: `packages`, `business_hours`, `blocked_dates`, `blocked_slots`, `bookings`
   - สร้าง Storage Bucket ชื่อ `payment-slips` แบบ **Private** (ป้องกันบุคคลภายนอกเปิดดูสลิปลูกค้า)
   - เปิด Row Level Security (RLS) และสร้าง Unique Index ป้องกันการจองคิวชนกัน
4. ไปที่ **Project Settings → API** คัดลอก `Project URL`, `anon public key`, และ `service_role secret key`

---

## 1.2 ตั้งค่า LINE OA, LINE Login (LIFF) และแจ้งเตือนแอดมิน
> **ข้อควรระวัง:** ต้องเปิด Messaging API จากบัญชี LINE OA เดิม (`@383dcsur`) เข้าสู่ Provider เดียวกัน (`BookingQue`) กับ LINE Login Channel เพื่อให้ `LINE User ID` ตรงกัน

1. **เปิด Messaging API:**
   - เข้า [LINE Official Account Manager](https://manager.line.biz/) → บัญชีร้าน → **Settings → Messaging API** → กดเปิดใช้งานและเลือก Provider `BookingQue`
   - เข้า [LINE Developers Console](https://developers.line.biz/console/) → Provider `BookingQue` → Messaging API Channel → แท็บ **Messaging API** → กด **Issue** เพื่อสร้าง `Channel access token (long-lived)`
2. **สร้าง LIFF App:**
   - ใน Provider `BookingQue` → สร้าง/เปิด **LINE Login Channel** → แท็บ **LIFF → Add**
   - ตั้งค่า: Size = `Full`, Endpoint URL = `https://<Production-Domain-ของคุณ>` (เช่น `https://booking-que.vercel.app`), Scopes = `profile` + `openid`, Bot link feature = `On (Aggressive)`
   - กดเปลี่ยนสถานะ Channel จาก `Developing` เป็น **`Published`**
   - คัดลอก **LIFF ID** (เช่น `2001234567-AbCdEfGh`)
3. **เชื่อม Rich Menu:**
   - ใน LINE OA Manager → **Rich menus** → ตั้งปุ่มจองคิวเป็นประเภท **Link** ชี้ไปที่ `https://liff.line.me/<LIFF_ID>`
4. **ตั้งค่า LINE ส่วนตัวของแอดมิน (`LINE_ADMIN_USER_ID`):**
   - แอดมินทุกคนที่ต้องการรับแจ้งเตือน **ต้องแอดเพื่อน LINE OA ของร้าน (`@383dcsur`)** ไว้ก่อน
   - ใส่ User ID (`Uxxxxxxxx...`) ลงใน `LINE_ADMIN_USER_ID` (รองรับหลายคน คั่นด้วยลูกน้ำ `,` เช่น `U111...,U222...`)

---

## 1.3 ตั้งค่า Google Calendar + Auto Google Meet (ฟรี 100%)
ดูขั้นตอนละเอียดทีละคลิกในไฟล์ `GOOGLE_MEET_SETUP.md` โดยสรุปคือ:
1. เข้า [Google Cloud Console](https://console.cloud.google.com/) → เปิด **Enable** ตัว **Google Calendar API**
2. ตั้งค่า **Google Auth Platform** (Branding + Authorized domain) → ไปที่ **Audience** กด **`Publish app`** เป็น `In production` (เพื่อให้ Refresh Token ไม่หมดอายุทุก 7 วัน)
3. ไปที่ **Clients → + Create client** (Web application) ใส่ Redirect URI เป็น `https://developers.google.com/oauthplayground` → เก็บ `Client ID` และ `Client Secret`
4. เข้า [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/) → กดเฟือง ⚙️ ติ๊ก `Use your own OAuth credentials` → ขอ Scope `https://www.googleapis.com/auth/calendar.events` → กด Exchange เพื่อรับ **`GOOGLE_REFRESH_TOKEN`**

---

## 1.4 ตั้งค่า Environment Variables บน Vercel
ไปที่ Vercel → โปรเจกต์ `booking-que` → **Settings → Environment Variables** (ตั้งเป็น Environment: `Production` และเลือก Type เป็น **Secret** สำหรับค่าที่เป็นความลับ):

| ตัวแปร | คำอธิบาย |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL ของโปรเจกต์ Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase Anon Key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role Key (**Secret**) |
| `NEXT_PUBLIC_LIFF_ID` | LIFF ID จาก LINE Login Channel |
| `LINE_CHANNEL_ACCESS_TOKEN` | Channel access token (long-lived) (**Secret**) |
| `LINE_ADMIN_USER_ID` | LINE User ID ของแอดมิน (หลายคนคั่นด้วย `,`) |
| `NEXT_PUBLIC_SHOP_NAME` | ชื่อร้าน (เช่น `อาร์ม กางโหรา`) |
| `NEXT_PUBLIC_PROMPTPAY_ID` | เลขบัญชี/พร้อมเพย์ที่แสดงหน้าชำระเงิน |
| `NEXT_PUBLIC_BANK_ACCOUNT_NAME` | ชื่อบัญชีรับโอน |
| `NEXT_PUBLIC_BANK_NAME` | ชื่อธนาคาร |
| `ADMIN_PIN` | รหัส PIN สำหรับเข้าหน้า `/admin` (**Secret — ห้ามใช้ 123456**) |
| `ADMIN_SESSION_SECRET` | คีย์สุ่ม 32+ ตัวอักษรสำหรับเซ็น Admin Cookie (**Secret**) |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID (**Secret**) |
| `GOOGLE_CLIENT_SECRET` | Google OAuth Client Secret (**Secret**) |
| `GOOGLE_REFRESH_TOKEN` | Google OAuth Refresh Token (**Secret**) |
| `GOOGLE_CALENDAR_ID` | `primary` (ปฏิทินหลักของบัญชี Google ที่เชื่อมไว้) |
| `CRON_SECRET` | รหัสลับสุ่มสำหรับ `/api/cron/reminders` (**Secret**) |

> **สำคัญ:** ทุกครั้งที่เพิ่มหรือแก้ไข Environment Variables บน Vercel ต้องกด **Redeploy** 1 ครั้งเพื่อให้ค่าใหม่มีผล

---

## 1.5 ตั้งค่าแจ้งเตือนอัตโนมัติก่อนถึงคิว 30 นาที (`cron-job.org`)
1. สมัครใช้งานฟรีที่ [cron-job.org](https://cron-job.org/)
2. กด **Create Cronjob**:
   - **Title:** `BookingQue 30-min Reminder`
   - **URL:** `https://<Production-Domain-หลักของคุณ>/api/cron/reminders?secret=<CRON_SECRET>` *(ห้ามใช้ลิงก์ที่มี `-git-main-` เพราะจะติด Vercel SSO)*
   - **Execution schedule:** ทุกๆ **5 นาที** (`*/5 * * * *`)
3. กด **Test run** → เมื่อขึ้น `200 OK` ให้กด **Create**

---

# ส่วนที่ 2: คู่มือการใช้งานฝั่งลูกค้า (`/`)

## ขั้นตอนการจองคิว (5 ขั้นตอน)
1. **เลือกหมวดหมู่และแพ็กเกจ (Step 1):**
   - ลูกค้ากดเปิดจาก Rich Menu ใน LINE OA
   - เลือกหมวดศาสตร์ระหว่าง **โหราศาสตร์ไทย** หรือ **Tarot (ไพ่ทาโรต์)** แล้วแตะเลือกแพ็กเกจที่ต้องการ
2. **เลือกวันที่และช่วงเวลา (Step 2):**
   - เลือกวันจากแถบ 14 วันล่วงหน้า หรือเลือกวันไกลกว่านั้นจากปฏิทิน
   - แตะเลือกช่วงเวลาที่ขึ้นสถานะ **ว่าง** (ช่วงเวลาที่เต็ม / กำลังมีคนจอง / ปิดรับคิว / เลยเวลา จะกดไม่ได้)
3. **กรอกข้อมูลผู้จอง (Step 3):**
   - ชื่อจะถูกดึงจากโปรไฟล์ LINE ให้อัตโนมัติ (แก้ไขได้)
   - กรอกเบอร์โทรศัพท์ติดต่อ และหมายเหตุเพิ่มเติม (เช่น วันเดือนปีเกิด เวลาตกฟาก หรือเรื่องที่อยากถาม)
   - กดยืนยัน → ระบบจะ **ล็อกคิวให้ 15 นาที** เพื่อป้องกันคนอื่นแย่งเวลา
4. **ชำระเงินและแนบสลิป (Step 4):**
   - สแกน **QR Payment** บนหน้าจอ (สามารถแตะขยายเต็มจอ หรือกด **"บันทึกรูป QR"** ลงเครื่องได้) หรือกดคัดลอกเลขบัญชี
   - แตะช่องอัปโหลดเพื่อเลือกรูปสลิปโอนเงิน (รองรับ JPG, PNG, WebP ขนาดไม่เกิน 5 MB) แล้วกด **"แจ้งชำระเงิน"**
5. **รับตั๋วคิวและรอการยืนยัน (Step 5):**
   - แสดงรหัสคิวและรายละเอียดการจอง
   - เมื่อแอดมินตรวจสลิปและกดยืนยัน ระบบจะส่ง **LINE Flex Message ยืนยันคิว + ปุ่มเข้าห้อง Google Meet** ให้ลูกค้าทันที

## แท็บ "คิวของฉัน"
- ดูประวัติการจองทั้งหมดและสถานะแบบเรียลไทม์ (`รอชำระเงิน`, `รอตรวจสอบสลิป`, `ยืนยันคิวแล้ว`, `ยกเลิกแล้ว`, `หมดเวลาชำระ`)
- หากลูกค้าเผลอปิดหน้า Step 4 ไปก่อนชำระเงิน สามารถกดปุ่ม **"ชำระเงิน / แนบสลิปต่อ"** ในรายการที่ยังไม่หมดเวลา 15 นาทีได้
- สำหรับคิวที่ยืนยันแล้ว จะมีปุ่ม **"เข้าห้องดูดวง (Google Meet)"** ให้กดเข้าห้องได้ทันทีเมื่อถึงเวลานัด

---

# ส่วนที่ 3: คู่มือการใช้งานฝั่งแอดมิน (`/admin`)

## 3.1 การเข้าสู่ระบบหลังบ้าน
- เปิดลิงก์ `https://<โดเมนของคุณ>/admin` แล้วกรอกรหัส `ADMIN_PIN`
- ระบบใช้ Session Cookie ปลอดภัย อยู่ได้นาน **8 ชั่วโมง** (รีเฟรชหน้าไม่หลุด) และมีปุ่ม **ออก** มุมขวาบน
- หากกรอกรหัสผิดเกิน **5 ครั้ง** ระบบจะล็อก IP นั้นชั่วคราว **15 นาที** เพื่อป้องกันการสุ่มเดารหัส

## 3.2 แท็บ "รายการจอง"
- **กรองสถานะ:** เลือกดูเฉพาะ `รอตรวจสลิป`, `ยืนยันแล้ว`, `รอชำระเงิน`, `ยกเลิก`, `หมดเวลาชำระ` หรือ `ทั้งหมด`
- **ตรวจสลิป:** กดปุ่ม **"ดูสลิป"** เพื่อเปิดดูภาพสลิปของลูกค้า (ดึงผ่าน Proxy ที่ตรวจสิทธิ์แอดมิน ไม่มีวันหมดอายุ)
- **ยืนยันคิว:** กด **"ยืนยันคิว (แจ้ง LINE)"** → กดยืนยันในกล่องแจ้งเตือน
  - ระบบจะสร้างนัดหมายบน **Google Calendar** + สร้างลิงก์ **Google Meet** อัตโนมัติ
  - ส่งการ์ด LINE Flex Message ยืนยันคิวพร้อมปุ่มเข้าห้อง Meet ให้ลูกค้าทันที
- **แก้/วางลิงก์ห้องเอง (กรณีฉุกเฉิน):**
  - กดปุ่ม **"ใส่ลิงก์ Meet"** หรือ **"แก้ลิงก์ห้อง"** บนการ์ดคิวนั้น
  - สามารถกด **"+ สร้างห้อง Meet"** เพื่อเปิด `meet.google.com/new` หรือวางลิงก์ LINE Meeting / Google Meet เองแล้วกด **"บันทึกลิงก์"** ได้ตลอดเวลา
- **ยกเลิกคิว:** กด **"ยกเลิก"** → ระบบจะลบ Event ออกจาก Google Calendar (ถ้ามี), ปล่อยช่วงเวลาคืนให้คนอื่นจองได้, และส่ง LINE แจ้งยกเลิกหาลูกค้า

## 3.3 แท็บ "แพ็กเกจ"
- **เพิ่มแพ็กเกจใหม่:** เลือกหมวดหมู่ (`โหราศาสตร์ไทย` หรือ `Tarot`), กรอกชื่อ, รายละเอียด, ระยะเวลา (นาที), ราคา แล้วกดบันทึก
- **สลับหมวดหมู่แพ็กเกจเดิม:** กดป้าย `โหราศาสตร์ไทย ⇄` หรือ `Tarot ⇄` บนการ์ดแพ็กเกจนั้นเพื่อย้ายหมวดได้ทันที
- **เปิด/ปิดชั่วคราว:** กดปุ่ม `เปิดใช้งาน` / `ปิดชั่วคราว` เพื่อซ่อนแพ็กเกจจากหน้าลูกค้าโดยไม่ลบประวัติการจองเดิม

## 3.4 แท็บ "เวลาเปิด–ปิดร้าน"
- ตั้งค่าเวลาเปิดทำการรายสัปดาห์ได้ครบทั้ง **7 วัน (อาทิตย์–เสาร์)**:
  - สลับปุ่ม **เปิดรับคิว / ปิดทำการ** ของแต่ละวัน
  - กำหนด **เวลาเปิด–เวลาปิด** และ **ระยะห่างรอบคิว** (`15`, `30`, `45`, `60`, `90`, `120` นาที)
  - กดปุ่ม **"บันทึกเวลาทำการทั้งหมด"**

## 3.5 แท็บ "วันหยุด & ปิดช่วงเวลา"
- **ปิดรับคิวเฉพาะช่วงเวลา:** เลือกวันที่ + เวลาเริ่มต้น + เวลาสิ้นสุด + เหตุผล (เช่น ติดธุระ `13:00 - 15:00`) — วันนั้นช่วงเวลาอื่นยังเปิดให้ลูกค้าจองได้ปกติ ส่วนช่วงที่ปิดจะขึ้นป้าย **"ปิดรับคิว"**
- **ปิดรับคิวทั้งวัน (วันหยุดพิเศษ):** เลือกวันที่ + เหตุผล เพื่อปิดรับคิวตลอดทั้งวันนั้น

---

# ส่วนที่ 4: การบำรุงรักษาและแก้ปัญหาเบื้องต้น

| อาการที่พบ | สาเหตุและวิธีแก้ไข |
| :--- | :--- |
| **LINE ไม่แจ้งเตือนแอดมิน** | 1) เช็กว่าบัญชี LINE ส่วนตัวแอดเพื่อน LINE OA `@383dcsur` แล้วและไม่ได้บล็อก<br>2) เช็ก `LINE_ADMIN_USER_ID` และ `LINE_CHANNEL_ACCESS_TOKEN` ใน Vercel → กด Redeploy |
| **กดยืนยันคิวแล้วไม่ได้ลิงก์ Google Meet** | เช็กว่าตั้งค่า `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` ครบและ Redeploy แล้ว รวมถึงเปิด Enable ตัว Google Calendar API แล้ว (ระหว่างแก้ไขสามารถกดปุ่ม **ใส่ลิงก์ Meet** วางลิงก์เองได้ทันที) |
| **Cron แจ้งเตือนขึ้น `302 Found`** | ใช้ URL ที่เป็น Preview Domain (`-git-main-`) ให้เปลี่ยนเป็น Production Domain หลัก (เช่น `https://booking-que.vercel.app/api/cron/reminders?secret=...`) |
| **Cron แจ้งเตือนขึ้น `401 Unauthorized`** | ค่า `secret=` ใน URL ไม่ตรงกับ `CRON_SECRET` บน Vercel หรือยังไม่ได้ Redeploy หลังเพิ่มตัวแปร |
| **ต้องการเปลี่ยนรูป QR Payment** | นำรูป QR ใหม่มาวางทับไฟล์ `public/images/payment-qr.jpg` แล้ว `git commit` + `git push` ขึ้น GitHub (และอัปเดตเลขบัญชี/ชื่อบัญชีใน Vercel Environment Variables) |

## สรุประบบความปลอดภัยที่ทำงานอยู่เบื้องหลัง
- **Middleware Origin Guard & Anti-Bot:** บล็อกการยิง API ข้ามโดเมน, สคริปต์/บอทอัตโนมัติ, Honeypot, Timing Check และ Sliding-Window Rate Limit
- **LINE ID Token Verification:** ยืนยันตัวตนลูกค้าด้วย Token จริงจาก LINE ป้องกันการปลอม `lineUserId` และจำกัดคิวรอชำระเงินค้างไม่เกิน 1 คิวต่อคน/เบอร์โทร
- **Strict Payment & Private Slip:** ตรวจ Magic Bytes ของไฟล์รูปภาพจริง (JPG/PNG/WebP ≤ 5 MB) และเก็บสลิปใน Private Bucket เปิดดูได้เฉพาะแอดมินที่ผ่าน Session Cookie เท่านั้น
