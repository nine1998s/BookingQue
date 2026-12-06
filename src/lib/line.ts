import { BookingRecord } from "./types";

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
    case "awaiting_verification":
      return { label: "รอตรวจสอบสลิป", color: "#B45309" };
    case "cancelled":
      return { label: "ยกเลิกคิวแล้ว", color: "#B91C1C" };
    default:
      return { label: "รอชำระเงิน", color: "#475569" };
  }
}

function buildBookingFlexMessage(booking: BookingRecord, title: string, footerNote: string) {
  const badge = statusBadge(booking.status);
  const shopName = process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา";
  const packageName = booking.packages?.name || "แพ็กเกจดูดวง";

  return {
    type: "flex",
    altText: `${title} (${booking.booking_code}) - ${formatThaiDate(booking.booking_date)} ${formatTimeRange(booking.start_time, booking.end_time)}`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#1E1B4B",
        paddingAll: "18px",
        contents: [
          {
            type: "text",
            text: shopName,
            color: "#FDE68A",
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
                color: "#E0E7FF",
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
                    color: "#1E1B4B",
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
        contents: [
          {
            type: "text",
            text: footerNote,
            size: "xs",
            color: "#475569",
            wrap: true,
            align: "center",
          },
        ],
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
) {
  const copy = {
    payment_submitted: {
      title: "ได้รับข้อมูลการจองและสลิปแล้ว",
      footer: "ขอบคุณครับ ทางร้านกำลังตรวจสอบยอดชำระและจะยืนยันคิวให้โดยเร็วที่สุด",
    },
    confirmed: {
      title: "ยืนยันการจองคิวสำเร็จ",
      footer: "ถึงเวลานัดหมาย สามารถทักแชทนี้เข้ามาได้เลยครับ ขอบคุณที่ใช้บริการ",
    },
    cancelled: {
      title: "แจ้งยกเลิกการจองคิว",
      footer: "หากมีข้อสงสัยหรือต้องการเลื่อนคิว สามารถพิมพ์สอบถามในแชทนี้ได้เลยครับ",
    },
  }[event];

  const flex = buildBookingFlexMessage(booking, copy.title, copy.footer);
  const customerResult = await pushLineMessage(booking.line_user_id, [flex]);

  // Optionally notify shop owner / admin
  const adminUserId = process.env.LINE_ADMIN_USER_ID;
  if (adminUserId && event !== "cancelled") {
    const adminFlex = buildBookingFlexMessage(
      booking,
      event === "payment_submitted" ? "มีคิวจองใหม่ (รอตรวจสลิป)" : "ยืนยันคิวจองแล้ว",
      `เบอร์โทรลูกค้า: ${booking.customer_phone} | จัดการคิวได้ที่หน้า /admin`
    );
    await pushLineMessage(adminUserId, [adminFlex]);
  }

  return customerResult;
}
