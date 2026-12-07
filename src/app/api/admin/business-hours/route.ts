import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { timeToMinutes } from "@/lib/slots";

const TIME_REGEX = /^\d{2}:\d{2}(:\d{2})?$/;

function normalizeTime(t: string): string {
  return t.length === 5 ? `${t}:00` : t;
}

export async function GET(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("business_hours")
    .select("*")
    .order("day_of_week", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ businessHours: data || [] });
}

export async function PATCH(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const body = await req.json();
    const items = Array.isArray(body.hours) ? body.hours : [body];

    const rowsToUpsert = [];
    for (const item of items) {
      const dayOfWeek = Number(item.day_of_week);
      const isOpen = Boolean(item.is_open);
      const openTime = String(item.open_time || "");
      const closeTime = String(item.close_time || "");
      const interval = Number(item.slot_interval_minutes);

      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
        return NextResponse.json(
          { error: "INVALID_DAY", message: "วันในสัปดาห์ไม่ถูกต้อง (0-6)" },
          { status: 400 }
        );
      }
      if (!TIME_REGEX.test(openTime) || !TIME_REGEX.test(closeTime)) {
        return NextResponse.json(
          { error: "INVALID_TIME", message: "รูปแบบเวลาเปิด-ปิดไม่ถูกต้อง" },
          { status: 400 }
        );
      }
      if (isOpen && timeToMinutes(closeTime) <= timeToMinutes(openTime)) {
        return NextResponse.json(
          { error: "INVALID_TIME_RANGE", message: "เวลาปิดร้านต้องมากกว่าเวลาเปิดร้าน" },
          { status: 400 }
        );
      }
      if (!Number.isFinite(interval) || interval < 15 || interval > 180) {
        return NextResponse.json(
          { error: "INVALID_INTERVAL", message: "ระยะห่างรอบคิวต้องอยู่ระหว่าง 15-180 นาที" },
          { status: 400 }
        );
      }

      rowsToUpsert.push({
        day_of_week: dayOfWeek,
        is_open: isOpen,
        open_time: normalizeTime(openTime),
        close_time: normalizeTime(closeTime),
        slot_interval_minutes: Math.round(interval),
      });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("business_hours")
      .upsert(rowsToUpsert, { onConflict: "day_of_week" })
      .select("*")
      .order("day_of_week", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ businessHours: data || [] });
  } catch (err) {
    console.error("[PATCH /api/admin/business-hours]", err);
    return NextResponse.json({ error: "FAILED", message: "ไม่สามารถบันทึกเวลาทำการได้" }, { status: 500 });
  }
}
