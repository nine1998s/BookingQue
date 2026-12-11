import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { buildAvailableSlots, getBangkokNow } from "@/lib/slots";
import { enforceRateLimit } from "@/lib/security";

const MAX_ADVANCE_DAYS = 180;

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    namespace: "public-slots",
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const dateStr = searchParams.get("date");
  const packageId = searchParams.get("packageId");
  const rawDuration = Number(searchParams.get("durationMinutes") || "0");

  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return NextResponse.json(
      { error: "INVALID_DATE", message: "กรุณาระบุวันที่ในรูปแบบ YYYY-MM-DD" },
      { status: 400 }
    );
  }

  const { dateStr: todayStr } = getBangkokNow();
  const [y, m, d] = dateStr.split("-").map(Number);
  const targetDate = new Date(y, m - 1, d);
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const todayDate = new Date(ty, tm - 1, td);
  const diffDays = Math.round((targetDate.getTime() - todayDate.getTime()) / (24 * 60 * 60 * 1000));

  if (Number.isNaN(targetDate.getTime()) || diffDays < 0 || diffDays > MAX_ADVANCE_DAYS) {
    return NextResponse.json({
      date: dateStr,
      closed: true,
      reason: diffDays < 0 ? "ไม่สามารถจองย้อนหลังได้" : `เปิดรับจองล่วงหน้าไม่เกิน ${MAX_ADVANCE_DAYS} วัน`,
      slots: [],
    });
  }

  try {
    const supabase = getSupabaseAdmin();

    // 1. Auto-expire stale pending_payment holds
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("status", "pending_payment")
      .lt("hold_expires_at", new Date().toISOString());

    // 2. Check if the date is blocked
    const { data: blocked } = await supabase
      .from("blocked_dates")
      .select("reason")
      .eq("blocked_date", dateStr)
      .maybeSingle();

    if (blocked) {
      return NextResponse.json({
        date: dateStr,
        closed: true,
        reason: blocked.reason || "วันหยุดร้าน",
        slots: [],
      });
    }

    // 3. Check business hours for this day of week
    const dayOfWeek = targetDate.getDay();

    const { data: hours } = await supabase
      .from("business_hours")
      .select("*")
      .eq("day_of_week", dayOfWeek)
      .maybeSingle();

    if (!hours || !hours.is_open) {
      return NextResponse.json({
        date: dateStr,
        closed: true,
        reason: "ปิดทำการในวันนี้",
        slots: [],
      });
    }

    // 4. Determine package or course session duration
    let durationMinutes = hours.slot_interval_minutes || 60;
    if (Number.isFinite(rawDuration) && rawDuration >= 15 && rawDuration <= 480) {
      durationMinutes = Math.round(rawDuration);
    } else if (packageId) {
      const { data: pkg } = await supabase
        .from("packages")
        .select("duration_minutes")
        .eq("id", packageId)
        .eq("is_active", true)
        .maybeSingle();
      if (pkg?.duration_minutes) {
        durationMinutes = pkg.duration_minutes;
      }
    }

    // 5. Fetch active bookings & blocked time slots for this date
    const [{ data: bookings, error: bookingsError }, { data: blockedSlots }] =
      await Promise.all([
        supabase
          .from("bookings")
          .select("start_time, end_time, status")
          .eq("booking_date", dateStr)
          .in("status", ["pending_payment", "awaiting_verification", "confirmed"]),
        supabase
          .from("blocked_slots")
          .select("start_time, end_time, reason")
          .eq("blocked_date", dateStr),
      ]);

    if (bookingsError) throw bookingsError;

    const slots = buildAvailableSlots({
      dateStr,
      openTime: hours.open_time,
      closeTime: hours.close_time,
      intervalMinutes: hours.slot_interval_minutes,
      durationMinutes,
      existingBookings: bookings || [],
      blockedSlots: blockedSlots || [],
    });

    return NextResponse.json({
      date: dateStr,
      closed: false,
      slots,
    });
  } catch (err) {
    console.error("[GET /api/slots]", err);
    return NextResponse.json(
      { error: "FAILED_TO_LOAD_SLOTS", message: "ไม่สามารถโหลดช่วงเวลาว่างได้" },
      { status: 500 }
    );
  }
}
