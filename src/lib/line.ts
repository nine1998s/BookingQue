import { BookingRecord, CourseEnrollmentRecord } from "./types";

const LINE_PUSH_ENDPOINT = "https://api.line.me/v2/bot/message/push";

function formatThaiDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatTimeRange(start: string, end: string): string {
  return `${start.slice(0, 5)} - ${end.slice(0, 5)} น.`;
}

function statusBadge(status: BookingRecord["status"]): { label: string; color: string } {
  switch (status) {
    case "confirmed":
      return { label: "ยืนยันคิวแล้ว", color: "#15803D" };
    case "completed":
      return { label: "ดูดวงเสร็จสิ้น", color: "#0369A1" };
    case "awaiting_verification":
      return { label: "รอตรวจสอบสลิป", color: "#B45309" };
    case "cancelled":
      return { label: "ยกเลิกคิวแล้ว", color: "#B91C1C" };
    default:
      return { label: "รอชำระเงิน", color: "#475569" };
  }
}

function buildBookingFlexMessage(
  booking: BookingRecord,
  title: string,
  footerNote: string,
  actionButton?: { label: string; uri: string }
) {
  const badge = statusBadge(booking.status);
  const shopName = process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา";
  const packageName =
    booking.packages?.name ||
    (booking.course_enrollments?.courses?.title
      ? `คอร์สเรียน: ${booking.course_enrollments.courses.title}${
          booking.session_number
            ? ` (ครั้งที่ ${booking.session_number}/${booking.course_enrollments.sessions_total})`
            : ""
        }`
      : "แพ็กเกจดูดวง");

  const footerContents: unknown[] = [
    {
      type: "text",
      text: footerNote,
      size: "xs",
      color: "#475569",
      wrap: true,
      align: "center",
    },
  ];

  const cleanButtonUri = actionButton?.uri?.trim() || "";
  if (cleanButtonUri && /^https?:\/\//i.test(cleanButtonUri)) {
    footerContents.push({
      type: "button",
      style: "primary",
      color: "#2E523B",
      height: "sm",
      margin: "md",
      action: {
        type: "uri",
        label: actionButton!.label.slice(0, 40),
        uri: cleanButtonUri,
      },
    });
  }

  return {
    type: "flex",
    altText: `${title} (${booking.booking_code}) - ${formatThaiDate(booking.booking_date)} ${formatTimeRange(booking.start_time, booking.end_time)}`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#122118",
        paddingAll: "18px",
        contents: [
          {
            type: "text",
            text: shopName,
            color: "#D9C28C",
            size: "xs",
            weight: "bold",
          },
          {
            type: "text",
            text: title,
            color: "#FFFFFF",
            size: "lg",
            weight: "bold",
            margin: "xs",
          },
          {
            type: "box",
            layout: "baseline",
            margin: "sm",
            contents: [
              {
                type: "text",
                text: `รหัสคิว: ${booking.booking_code}`,
                color: "#B8D0BF",
                size: "xs",
                flex: 1,
              },
              {
                type: "text",
                text: badge.label,
                color: "#FFFFFF",
                size: "xs",
                weight: "bold",
                align: "end",
              },
            ],
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "18px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: [
              { type: "text", text: "แพ็กเกจ", size: "xs", color: "#64748B" },
              {
                type: "text",
                text: packageName,
                size: "sm",
                weight: "bold",
                color: "#0F172A",
                wrap: true,
              },
            ],
          },
          { type: "separator", color: "#E2E8F0" },
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                contents: [
                  { type: "text", text: "วันที่", size: "xs", color: "#64748B" },
                  {
                    type: "text",
                    text: formatThaiDate(booking.booking_date),
                    size: "sm",
                    weight: "bold",
                    color: "#0F172A",
                    wrap: true,
                  },
                ],
              },
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                contents: [
                  { type: "text", text: "เวลา", size: "xs", color: "#64748B" },
                  {
                    type: "text",
                    text: formatTimeRange(booking.start_time, booking.end_time),
                    size: "sm",
                    weight: "bold",
                    color: "#1B3B28",
                  },
                ],
              },
            ],
          },
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                contents: [
                  { type: "text", text: "ผู้จอง", size: "xs", color: "#64748B" },
                  {
                    type: "text",
                    text: booking.customer_name,
                    size: "sm",
                    color: "#0F172A",
                    wrap: true,
                  },
                ],
              },
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                contents: [
                  { type: "text", text: "ยอดชำระ", size: "xs", color: "#64748B" },
                  {
                    type: "text",
                    text: `฿${Number(booking.total_price).toLocaleString("th-TH")}`,
                    size: "sm",
                    weight: "bold",
                    color: badge.color,
                  },
                ],
              },
            ],
          },
          ...(cleanButtonUri && /^https?:\/\//i.test(cleanButtonUri)
            ? [
                { type: "separator", color: "#E2E8F0" },
                {
                  type: "box",
                  layout: "vertical",
                  spacing: "xs",
                  contents: [
                    { type: "text", text: "ลิงก์ห้องดูดวง (Google Meet)", size: "xs", color: "#64748B" },
                    {
                      type: "text",
                      text: cleanButtonUri,
                      size: "xs",
                      color: "#15803D",
                      weight: "bold",
                      wrap: true,
                      action: {
                        type: "uri",
                        label: "เปิดลิงก์ห้องดูดวง",
                        uri: cleanButtonUri,
                      },
                    },
                  ],
                },
              ]
            : []),
          ...(booking.customer_note
            ? [
                { type: "separator", color: "#E2E8F0" },
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    { type: "text", text: "หมายเหตุ", size: "xs", color: "#64748B" },
                    {
                      type: "text",
                      text: booking.customer_note,
                      size: "xs",
                      color: "#334155",
                      wrap: true,
                    },
                  ],
                },
              ]
            : []),
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#F8FAFC",
        paddingAll: "14px",
        contents: footerContents,
      },
    },
  };
}

async function pushLineMessage(to: string, messages: unknown[]): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) {
    console.warn("[LINE] LINE_CHANNEL_ACCESS_TOKEN is not set. Skipping push notification.");
    return { ok: false, error: "LINE_CHANNEL_ACCESS_TOKEN not configured" };
  }

  // Skip mock preview users so we don't call LINE API with fake IDs
  if (!to || to.startsWith("U_DEMO_")) {
    return { ok: false, error: "Demo LINE user ID — skipped real LINE push" };
  }

  const res = await fetch(LINE_PUSH_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ to, messages }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error("[LINE] Push failed:", res.status, body);
    return { ok: false, error: `LINE API ${res.status}: ${body}` };
  }

  return { ok: true };
}

export async function notifyCustomerBooking(
  booking: BookingRecord,
  event: "payment_submitted" | "confirmed" | "cancelled"
): Promise<{ ok: boolean; error?: string; adminNotified?: boolean }> {
  const adminUserIds = (process.env.LINE_ADMIN_USER_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  // 1. เมื่อลูกค้าจองและแนบสลิปเข้ามา:
  //    - ไม่ส่งข้อความซ้ำหาลูกค้า (ลดการส่งซ้ำซ้อน รอส่งทีเดียวตอนยืนยันคิวสำเร็จ)
  //    - ส่งแจ้งเตือนเข้า LINE ส่วนตัวของแอดมินทุกคน (รองรับหลายคน คั่นด้วย ,)
  if (event === "payment_submitted") {
    if (adminUserIds.length === 0) {
      return {
        ok: false,
        adminNotified: false,
        error: "LINE_ADMIN_USER_ID not configured",
      };
    }

    const adminFlex = buildBookingFlexMessage(
      booking,
      "มีลูกค้าจองคิวและชำระเงินเข้ามาใหม่",
      `ผู้จอง: ${booking.customer_name} (${booking.customer_phone}) | ตรวจสอบสลิปและยืนยันคิวได้ที่ /admin`
    );
    const results = await Promise.all(
      adminUserIds.map((uid) => pushLineMessage(uid, [adminFlex]))
    );
    const anyOk = results.some((r) => r.ok);
    const firstErr = results.find((r) => !r.ok)?.error;
    return {
      ok: false, // customer intentionally not messaged yet
      adminNotified: anyOk,
      error: anyOk ? undefined : firstErr,
    };
  }

  // 2. ส่งหาลูกค้าเฉพาะตอน "ยืนยันคิวและชำระเงินสำเร็จ" หรือ "คิวถูกยกเลิก" เท่านั้น
  const copy =
    event === "confirmed"
      ? {
          title: "ยืนยันการจองคิวและชำระเงินสำเร็จ",
          footer: booking.meeting_url
            ? "ถึงเวลานัดหมาย สามารถกดปุ่มด้านล่างเพื่อเข้าห้องดูดวงได้เลยครับ"
            : "ถึงเวลานัดหมาย สามารถทักแชทนี้เข้ามาได้เลยครับ ขอบคุณที่ใช้บริการ",
        }
      : {
          title: "แจ้งยกเลิกการจองคิว",
          footer: "หากมีข้อสงสัยหรือต้องการเลื่อนคิว สามารถพิมพ์สอบถามในแชทนี้ได้เลยครับ",
        };

  const meetButton =
    event === "confirmed" && booking.meeting_url
      ? { label: "เข้าห้องดูดวง (Google Meet)", uri: booking.meeting_url }
      : undefined;

  const flex = buildBookingFlexMessage(booking, copy.title, copy.footer, meetButton);
  const customerResult = await pushLineMessage(booking.line_user_id, [flex]);

  return {
    ...customerResult,
    adminNotified: false,
  };
}

/**
 * Send pre-appointment reminder (~30 mins before session) to BOTH customer and admin(s).
 */
export async function notifyUpcomingReminder(
  booking: BookingRecord
): Promise<{ customerOk: boolean; adminOk: boolean }> {
  const meetUrl = booking.meeting_url?.trim() || "";
  const meetButton = meetUrl
    ? { label: "เข้าห้องดูดวง (Google Meet)", uri: meetUrl }
    : undefined;

  const customerFlex = buildBookingFlexMessage(
    booking,
    "ใกล้ถึงเวลานัดดูดวงแล้ว (อีก ~30 นาที)",
    "กรุณาเตรียมวัน-เดือน-ปีเกิด เวลาตกฟาก (หากทราบ) และคำถามที่อยากเน้น เพื่อให้ได้คำตอบครบถ้วนครับ",
    meetButton
  );
  const customerRes = await pushLineMessage(booking.line_user_id, [customerFlex]);

  const adminUserIds = (process.env.LINE_ADMIN_USER_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  let adminOk = false;
  if (adminUserIds.length > 0) {
    const adminFlex = buildBookingFlexMessage(
      booking,
      "แจ้งเตือนคิวดูดวงกำลังจะเริ่ม (อีก ~30 นาที)",
      `ผู้จอง: ${booking.customer_name} (${booking.customer_phone})`,
      meetButton
    );
    const adminResults = await Promise.all(
      adminUserIds.map((uid) => pushLineMessage(uid, [adminFlex]))
    );
    adminOk = adminResults.some((r) => r.ok);
  }

  return {
    customerOk: customerRes.ok,
    adminOk,
  };
}

function getCourseBookingAppUrl(): string {
  const liffId = process.env.NEXT_PUBLIC_LIFF_ID?.trim();
  if (liffId) {
    return `https://liff.line.me/${liffId}`;
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  return appUrl || "https://booking-que.vercel.app";
}

/**
 * Notify admin when a student enrolls & submits slip, and notify student when confirmed
 * with a button to go schedule their class dates & times.
 */
export async function notifyCourseEnrollment(
  enrollment: CourseEnrollmentRecord,
  event: "payment_submitted" | "confirmed" | "cancelled"
): Promise<{ ok: boolean; error?: string; adminNotified?: boolean }> {
  const shopName = process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา";
  const courseTitle = enrollment.courses?.title || "คอร์สเรียนพยากรณ์";
  const hoursPerSession = +(enrollment.minutes_per_session / 60).toFixed(1);

  const adminUserIds = (process.env.LINE_ADMIN_USER_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (event === "payment_submitted") {
    if (adminUserIds.length === 0) {
      return { ok: false, adminNotified: false, error: "LINE_ADMIN_USER_ID not configured" };
    }

    const adminFlex = {
      type: "flex",
      altText: `มีผู้สมัครเรียนคอร์สใหม่ (${enrollment.enrollment_code}) - ${courseTitle}`,
      contents: {
        type: "bubble",
        size: "mega",
        header: {
          type: "box",
          layout: "vertical",
          backgroundColor: "#122118",
          paddingAll: "18px",
          contents: [
            { type: "text", text: `${shopName} ACADEMY`, color: "#D9C28C", size: "xs", weight: "bold" },
            { type: "text", text: "มีผู้สมัครคอร์สเรียนใหม่ (รอตรวจสลิป)", color: "#FFFFFF", size: "md", weight: "bold", margin: "xs", wrap: true },
            { type: "text", text: `รหัส: ${enrollment.enrollment_code}`, color: "#B8D0BF", size: "xs", margin: "sm" },
          ],
        },
        body: {
          type: "box",
          layout: "vertical",
          spacing: "sm",
          paddingAll: "18px",
          contents: [
            { type: "text", text: courseTitle, weight: "bold", size: "sm", color: "#0F172A", wrap: true },
            { type: "text", text: `ผู้สมัคร: ${enrollment.customer_name} (${enrollment.customer_phone})`, size: "xs", color: "#334155", wrap: true },
            { type: "text", text: `จำนวนเรียน: ${enrollment.sessions_total} ครั้ง (ครั้งละ ${hoursPerSession} ชม.)`, size: "xs", color: "#15803D", weight: "bold" },
            { type: "text", text: `ยอดชำระ: ฿${Number(enrollment.total_price).toLocaleString("th-TH")}`, size: "sm", color: "#B45309", weight: "bold" },
          ],
        },
        footer: {
          type: "box",
          layout: "vertical",
          backgroundColor: "#F8FAFC",
          paddingAll: "14px",
          contents: [
            { type: "text", text: "ตรวจสอบสลิปและยืนยันสิทธิ์ได้ที่หน้า /admin", size: "xs", color: "#475569", align: "center", wrap: true },
          ],
        },
      },
    };

    const results = await Promise.all(adminUserIds.map((uid) => pushLineMessage(uid, [adminFlex])));
    const anyOk = results.some((r) => r.ok);
    return { ok: false, adminNotified: anyOk, error: anyOk ? undefined : results[0]?.error };
  }

  const isConfirmed = event === "confirmed";
  const scheduleUrl = getCourseBookingAppUrl();
  const studentFlex = {
    type: "flex",
    altText: isConfirmed
      ? `ยืนยันการลงทะเบียนเรียน (${enrollment.enrollment_code}) — เข้าลงเวลาเรียนได้เลย`
      : `แจ้งยกเลิกการสมัครเรียน (${enrollment.enrollment_code})`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#122118",
        paddingAll: "18px",
        contents: [
          { type: "text", text: `${shopName} ACADEMY`, color: "#D9C28C", size: "xs", weight: "bold" },
          {
            type: "text",
            text: isConfirmed ? "ยืนยันการลงทะเบียนเรียนสำเร็จ" : "แจ้งยกเลิกการสมัครเรียน",
            color: "#FFFFFF",
            size: "lg",
            weight: "bold",
            margin: "xs",
          },
          { type: "text", text: `รหัส: ${enrollment.enrollment_code}`, color: "#B8D0BF", size: "xs", margin: "sm" },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "18px",
        contents: [
          { type: "text", text: "หลักสูตรที่ลงทะเบียน", size: "xs", color: "#64748B" },
          { type: "text", text: courseTitle, size: "sm", weight: "bold", color: "#0F172A", wrap: true },
          { type: "separator", color: "#E2E8F0", margin: "sm" },
          {
            type: "text",
            text: isConfirmed
              ? `สิทธิ์ลงเวลาเรียน: ${enrollment.sessions_total} ครั้ง (ครั้งละ ${hoursPerSession} ชั่วโมง)`
              : "หากมีข้อสงสัยสามารถทักแชทสอบถามแอดมินได้ทันทีครับ",
            size: "xs",
            color: isConfirmed ? "#15803D" : "#B91C1C",
            weight: "bold",
            wrap: true,
          },
          {
            type: "text",
            text: isConfirmed
              ? "ได้รับการยืนยันเรียบร้อยแล้ว! กดปุ่มด้านล่างเพื่อเข้าไปลงทะเบียนเลือกวันและเวลาเรียนได้เลยครับ"
              : "รายการสมัครเรียนนี้ถูกยกเลิกแล้ว",
            size: "xs",
            color: "#334155",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#F8FAFC",
        paddingAll: "14px",
        contents: isConfirmed
          ? [
              {
                type: "button",
                style: "primary",
                color: "#2E523B",
                height: "sm",
                action: {
                  type: "uri",
                  label: "ลงทะเบียนเลือกวันและเวลาเรียน",
                  uri: scheduleUrl,
                },
              },
            ]
          : [
              {
                type: "text",
                text: "สามารถทักแชทนี้เพื่อติดต่อร้านได้ตลอดครับ",
                size: "xs",
                color: "#475569",
                align: "center",
              },
            ],
      },
    },
  };

  const res = await pushLineMessage(enrollment.line_user_id, [studentFlex]);
  return { ...res, adminNotified: false };
}
