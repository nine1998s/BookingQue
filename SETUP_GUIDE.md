# คู่มือการตั้งค่าระบบจองคิว LINE OA — อาร์ม กางโหรา (`@383dcsur`)

คู่มือนี้สรุปขั้นตอนการตั้งค่า **LINE Developers**, **LINE OA Rich Menu**, **Supabase**, และการ **Deploy** ให้ระบบใช้งานได้จริงครบทุกฟีเจอร์

---

## ส่วนที่ 1: ตั้งค่า LINE Developers (สำคัญมาก — ทำตามลำดับ)

> **ข้อควรระวังสำคัญที่สุด:**  
> เนื่องจากคุณมีบัญชี LINE OA เดิมอยู่แล้ว (`อาร์ม กางโหรา` / `@383dcsur`) **ห้ามกดปุ่ม "Create a Messaging API channel" ในหน้า LINE Developers โดยตรง** เพราะจะกลายเป็นการสร้างบัญชี LINE OA ใหม่ขึ้นมาแทน  
> และ **ทั้ง 2 Channel (Messaging API + LINE Login) ต้องอยู่ใต้ Provider เดียวกัน (`BookingQue`)** เพื่อให้ `LINE User ID` ตรงกันและส่งแจ้งเตือนเข้าแชทลูกค้าได้

### ขั้นตอนที่ 1.1: เชื่อม LINE OA เดิมเข้ากับ Provider `BookingQue` (เพื่อเปิด Messaging API)
1. เข้าเว็บ [LINE Official Account Manager](https://manager.line.biz/) (หรือทำในแอป LINE OA บนมือถือก็ได้)
2. เลือกบัญชี **อาร์ม กางโหรา (`@383dcsur`)**
3. ไปที่เมนู **ตั้งค่า (Settings)** → **Messaging API**
4. กดปุ่ม **เปิดใช้งาน Messaging API (Enable Messaging API)**
5. ระบบจะให้เลือก **Provider** → เลือก **`BookingQue`** (ชื่อ Provider ที่คุณสร้างไว้แล้วในรูป) แล้วกดยอมรับ
6. จากนั้นไปที่ [LINE Developers Console](https://developers.line.biz/console/) → กดเข้า Provider **`BookingQue`** จะเห็น **Messaging API Channel** ของ **อาร์ม กางโหรา** โผล่ขึ้นมาแล้ว
7. กดเข้าไปใน Messaging API Channel → แท็บ **Messaging API** → เลื่อนลงล่างสุดที่หัวข้อ **Channel access token (long-lived)** → กด **Issue**
8. คัดลอก Token นั้นไปใส่ในไฟล์ `.env.local` ช่อง `LINE_CHANNEL_ACCESS_TOKEN`

### ขั้นตอนที่ 1.2: สร้าง LINE Login Channel และ LIFF App (สำหรับเปิดหน้าจองคิวใน LINE)
1. กลับมาที่ Provider **`BookingQue`** ใน LINE Developers Console
2. กด **Create a LINE Login channel**
3. กรอกข้อมูลพื้นฐาน (Channel name: `BookingQue`, App types: ติ๊ก **Web app**) แล้วกด Create
4. เข้าไปใน LINE Login Channel ที่เพิ่งสร้าง → ไปที่แท็บ **LIFF** → กด **Add**
5. ตั้งค่า LIFF ดังนี้:
   - **LIFF app name:** `จองคิว อาร์ม กางโหรา`
   - **Size:** `Full` (เต็มหน้าจอมือถือ ใช้งานง่ายสุด)
   - **Endpoint URL:** ใส่ URL ของเว็บที่ Deploy แล้ว (เช่น `https://booking-que.vercel.app`) — *หากยังไม่ได้ Deploy ให้ใส่ `https://example.com` ไว้ก่อน แล้วค่อยกลับมาแก้หลัง Deploy*
   - **Scopes:** ติ๊ก `profile` และ `openid`
   - **Bot link feature:** เลือก `On (Aggressive)` (ช่วยให้ลูกค้าที่ยังไม่ได้แอดเพื่อน กดแอด LINE OA ได้ทันที)
6. กด **Add** → คัดลอก **LIFF ID** (เช่น `2001234567-AbCdEfGh`) ไปใส่ใน `.env.local` ช่อง `NEXT_PUBLIC_LIFF_ID`
7. **อย่าลืมกด Publish!** ที่มุมบนซ้ายของหน้า LINE Login Channel (ใกล้ชื่อ Channel) ให้กดเปลี่ยนสถานะจาก `Developing` เป็น **`Published`** เพื่อให้ลูกค้าทุกคนเปิดใช้งานได้

### ขั้นตอนที่ 1.3: เชื่อม Banner (Rich Menu) ในแชท LINE OA
1. กลับไปที่ [LINE Official Account Manager](https://manager.line.biz/) → เมนู **ริชเมนู (Rich menus)**
2. กด **สร้างใหม่ (Create)** → อัปโหลดรูป Banner การจองคิวของคุณ
3. ที่ส่วน **แอคชัน (Action)** ของพื้นที่ปุ่มจองคิว:
   - ประเภท (Type): เลือก **ลิงก์ (Link)**
   - URL: ใส่ลิงก์ LIFF ของคุณในรูปแบบ `https://liff.line.me/<LIFF_ID>` (เช่น `https://liff.line.me/2001234567-AbCdEfGh`)
4. กด **บันทึก (Save)** — เมื่อลูกค้าเข้าแชท LINE OA จะเห็น Banner และกดเปิดหน้าจองคิวขึ้นมาในแอป LINE ได้ทันที

---

## ส่วนที่ 2: ตั้งค่า Supabase (`jbvsfvhrmsbyhnfqlbfr`)

1. เข้าไปที่ Supabase Dashboard ของโปรเจกต์ `https://jbvsfvhrmsbyhnfqlbfr.supabase.co`
2. ไปที่เมนู **SQL Editor** → กด **New query**
3. เปิดไฟล์ `supabase/schema.sql` ในโปรเจกต์นี้ คัดลอก SQL ทั้งหมดไปวาง แล้วกด **Run**
   - ระบบจะสร้างตาราง `packages`, `business_hours`, `blocked_dates`, `bookings`, Index ป้องกันคิวชน, Storage bucket `payment-slips`, และข้อมูลแพ็กเกจตัวอย่างให้ทันที
4. ไปที่ **Project Settings** → **API** แล้วคัดลอกค่าต่อไปนี้ไปใส่ใน `.env.local`:
   - `anon` `public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` `secret` key → `SUPABASE_SERVICE_ROLE_KEY`

---

## ส่วนที่ 3: ทดสอบบนเครื่องและ Deploy ขึ้น Vercel

### รันทดสอบบนเครื่อง (Local)
```bash
npm run dev
```
- หน้าจองคิวลูกค้า: `http://localhost:3000` (รองรับ Preview Mode ทดสอบได้ทันทีแม้ยังไม่ได้เปิดผ่าน LINE)
- หน้าแอดมินจัดการคิว: `http://localhost:3000/admin` (PIN เริ่มต้น: `123456` แก้ได้ใน `.env.local`)

### Deploy ขึ้น Vercel (ฟรี + ได้ HTTPS สำหรับ LINE LIFF ทันที)
1. Push โค้ดนี้ขึ้น GitHub
2. Import โปรเจกต์เข้า [Vercel](https://vercel.com/)
3. นำตัวแปรทั้งหมดจาก `.env.local` ไปใส่ใน **Environment Variables** ของ Vercel แล้วกด Deploy
4. นำ URL ที่ได้จาก Vercel (เช่น `https://booking-que.vercel.app`) กลับไปใส่ในช่อง **Endpoint URL** ของ LIFF App ใน LINE Developers Console
