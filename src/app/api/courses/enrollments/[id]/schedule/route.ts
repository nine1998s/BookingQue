import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyLineCustomer } from "@/lib/line-auth";
import { enforceRateLimit } from "@/lib/security";
import {
  generateBookingCode,
  getBangkokNow,
  getEffectiveSlotStep,
  minutesToTime,
  timeToMinutes,
} from "@/lib/slots";
import { createGoogleMeetEvent, isGoogleCalendarConfigured } from "@/lib/google-calendar";
import { BookingRecord } from "@/lib/types";

const MAX_ADVANCE_DAYS = 180;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const limited = enforceRateLimit(req, {
    namespace: "course-session-schedule",
    limit: 12,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  const auth = await verifyLineCustomer(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: auth.message },
      { status: auth.status }
    );
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400 });
  }

  try {
    const { bookingDate, startTime } = await req.json();

    if (
      typeof bookingDate !== "string" ||
      typeof startTime !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) ||
      !/^\d{2}:\d{2}$/.test(startTime)
    ) {
      return NextResponse.json(
        { error: "INVALID_DATETIME", message: "รูปแบบวันที่หรือเวลาไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // 1. Load & verify enrollment ownership & remaining sessions
    const { data: enrollment, error: enrollErr } = await supabase
      .from("course_enrollments")
      .select("*, courses(*)")
      .eq("id", id)
      .single();

    if (enrollErr || !enrollment) {
      return NextResponse.json(
        { error: "ENROLLMENT_NOT_FOUND", message: "ไม่พบข้อมูลการลงทะเบียนเรียน" },
        { status: 404 }
      );
    }

    if (enrollment.line_user_id !== auth.user.userId) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "คุณไม่มีสิทธิ์ลงทะเบียนเวลาเรียนในคอร์สนี้" },
        { status: 403 }
      );
    }

    if (enrollment.status !== "confirmed") {
      return NextResponse.json(
        { error: "NOT_CONFIRMED", message: "คอร์สนี้ยังไม่ได้รับการยืนยันจากแอดมิน" },
        { status: 400 }
      );
    }

    if (enrollment.sessions_used >= enrollment.sessions_total) {
      return NextResponse.json(
        { error: "NO_SESSIONS_LEFT", message: "คุณใช้สิทธิ์ลงเวลาเรียนครบตามจำนวนครั้งของคอร์สนี้แล้ว" },
        { status: 400 }
      );
    }

    // 2. Validate date range & lead time
    const { dateStr: todayStr, minutesNow } = getBangkokNow();
    const [y, m, d] = bookingDate.split("-").map(Number);
    const targetDate = new Date(y, m - 1, d);
    const [ty, tm, td] = todayStr.split("-").map(Number);
    const todayDate = new Date(ty, tm - 1, td);
    const diffDays = Math.round((targetDate.getTime() - todayDate.getTime()) / (24 * 60 * 60 * 1000));

    if (Number.isNaN(targetDate.getTime()) || diffDays < 0 || diffDays > MAX_ADVANCE_DAYS) {
      return NextResponse.json(
        { error: "INVALID_DATE_RANGE", message: "วันที่เลือกไม่อยู่ในช่วงที่เปิดรับจอง" },
        { status: 400 }
      );
    }

    // 3. Check blocked_dates & business_hours
    const [{ data: blocked }, { data: hours }] = await Promise.all([
      supabase
        .from("blocked_dates")
        .select("reason")
        .eq("blocked_date", bookingDate)
        .maybeSingle(),
      supabase
        .from("business_hours")
        .select("*")
        .eq("day_of_week", targetDate.getDay())
        .maybeSingle(),
    ]);

    if (blocked) {
      return NextResponse.json(
        {
          error: "DATE_BLOCKED",
          message: blocked.reason ? `ปิดรับคิว: ${blocked.reason}` : "วันที่เลือกเป็นวันหยุดร้าน",
        },
        { status: 400 }
      );
    }

    if (!hours || !hours.is_open) {
      return NextResponse.json(
        { error: "SHOP_CLOSED", message: "ร้านปิดทำการในวันที่เลือก" },
        { status: 400 }
      );
    }

    const durationMinutes = Number(enrollment.minutes_per_session) || 120;
    const openMin = timeToMinutes(hours.open_time);
    const closeMin = timeToMinutes(hours.close_time);
    const intervalMin = hours.slot_interval_minutes || 60;
    const effectiveStep = getEffectiveSlotStep(intervalMin, durationMinutes);
    const startMin = timeToMinutes(startTime);
    const endMin = startMin + durationMinutes;
    const endTime = minutesToTime(endMin);

    if (startMin < openMin || endMin > closeMin) {
      return NextResponse.json(
        { error: "INVALID_SLOT", message: "ช่วงเวลาที่เลือกอยู่นอกเวลาทำการ" },
        { status: 400 }
      );
    }

    if (bookingDate < todayStr || (bookingDate === todayStr && startMin <= minutesNow + 15)) {
      return NextResponse.json(
        { error: "PAST_SLOT", message: "ช่วงเวลานี้เลยเวลาที่เปิดรับลงทะเบียนแล้ว" },
        { status: 400 }
      );
    }

    // 4. Expire stale holds & check blocked_slots + overlapping bookings
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("status", "pending_payment")
      .lt("hold_expires_at", new Date().toISOString());

    const [{ data: blockedSlots }, { data: existing }] = await Promise.all([
      supabase
        .from("blocked_slots")
        .select("start_time, end_time, reason")
        .eq("blocked_date", bookingDate),
      supabase
        .from("bookings")
        .select("id, start_time, end_time")
        .eq("booking_date", bookingDate)
        .in("status", ["pending_payment", "awaiting_verification", "confirmed"]),
    ]);

    const isOnEffectiveGrid = (startMin - openMin) % effectiveStep === 0;
    const isDynamicAnchor =
      (existing || []).some((b) => timeToMinutes(b.end_time) === startMin) ||
      (blockedSlots || []).some((bs) => timeToMinutes(bs.end_time) === startMin);

    if (!isOnEffectiveGrid && !isDynamicAnchor) {
      return NextResponse.json(
        { error: "INVALID_SLOT", message: "ช่วงเวลาที่เลือกไม่ตรงกับรอบเวลาที่เปิดรับลงทะเบียน" },
        { status: 400 }
      );
    }

    const blockedOverlap = (blockedSlots || []).find((bs) => {
      const bsStart = timeToMinutes(bs.start_time);
      const bsEnd = timeToMinutes(bs.end_time);
      return startMin < bsEnd && endMin > bsStart;
    });

    if (blockedOverlap) {
      return NextResponse.json(
        {
          error: "SLOT_BLOCKED",
          message: blockedOverlap.reason
            ? `ช่วงเวลานี้ปิดรับคิว: ${blockedOverlap.reason}`
            : "ช่วงเวลานี้ปิดรับคิว กรุณาเลือกเวลาอื่น",
        },
        { status: 400 }
      );
    }

    const hasOverlap = (existing || []).some((b) => {
      const bStart = timeToMinutes(b.start_time);
      const bEnd = timeToMinutes(b.end_time);
      return startMin < bEnd && endMin > bStart;
    });

    if (hasOverlap) {
      return NextResponse.json(
        { error: "SLOT_TAKEN", message: "ขออภัย ช่วงเวลานี้ถูกจองไปแล้ว กรุณาเลือกเวลาอื่น" },
        { status: 409 }
      );
    }

    // 5. Increment sessions_used atomically (optimistic guard)
    const nextUsed = enrollment.sessions_used + 1;
    const nextEnrollStatus = nextUsed >= enrollment.sessions_total ? "completed" : "confirmed";

    const { data: claimedEnroll, error: claimErr } = await supabase
      .from("course_enrollments")
      .update({
        sessions_used: nextUsed,
        status: nextEnrollStatus,
      })
      .eq("id", enrollment.id)
      .eq("sessions_used", enrollment.sessions_used)
      .select("*, courses(*)")
      .single();

    if (claimErr || !claimedEnroll) {
      return NextResponse.json(
        { error: "CONFLICT", message: "กรุณากดยืนยันใหม่อีกครั้ง" },
        { status: 409 }
      );
    }

    // 6. Create confirmed booking row for this class session
    const bookingCode = generateBookingCode(bookingDate);
    const courseTitle = enrollment.courses?.title || "คอร์สเรียนพยากรณ์";
    const sessionNote = `[คอร์สเรียน: ${courseTitle} • ครั้งที่ ${nextUsed}/${enrollment.sessions_total}]${
      enrollment.customer_note ? ` | ${enrollment.customer_note}` : ""
    }`;

    const { data: created, error: createError } = await supabase
      .from("bookings")
      .insert({
        booking_code: bookingCode,
        package_id: null,
        course_enrollment_id: enrollment.id,
        session_number: nextUsed,
        booking_date: bookingDate,
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
        customer_name: enrollment.customer_name,
        customer_phone: enrollment.customer_phone,
        customer_note: sessionNote,
        line_user_id: enrollment.line_user_id,
        line_display_name: enrollment.line_display_name,
        line_picture_url: enrollment.line_picture_url,
        total_price: 0,
        status: "confirmed",
        payment_method: "course_enrollment",
        slip_url: enrollment.slip_url || "",
        paid_at: enrollment.paid_at || new Date().toISOString(),
        hold_expires_at: null,
      })
      .select("*, packages(*), course_enrollments(*, courses(*))")
      .single();

    if (createError || !created) {
      // Roll back sessions_used if booking insert failed
      await supabase
        .from("course_enrollments")
        .update({ sessions_used: enrollment.sessions_used, status: "confirmed" })
        .eq("id", enrollment.id);

      if (createError?.code === "23505") {
        return NextResponse.json(
          { error: "SLOT_TAKEN", message: "ขออภัย ช่วงเวลานี้เพิ่งถูกจองไปแล้ว" },
          { status: 409 }
        );
      }
      throw createError;
    }

    let finalBooking = created as BookingRecord;

    // 7. Auto-create Google Calendar event + Meet link if configured
    if (isGoogleCalendarConfigured()) {
      const meetRes = await createGoogleMeetEvent(finalBooking);
      if (meetRes.ok && meetRes.meetingUrl) {
        const { data: withMeet } = await supabase
          .from("bookings")
          .update({
            meeting_url: meetRes.meetingUrl,
            google_event_id: meetRes.eventId,
          })
          .eq("id", finalBooking.id)
          .select("*, packages(*), course_enrollments(*, courses(*))")
          .single();
        if (withMeet) finalBooking = withMeet as BookingRecord;
      }
    }

    return NextResponse.json(
      {
        booking: finalBooking,
        enrollment: claimedEnroll,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/courses/enrollments/[id]/schedule]", err);
    return NextResponse.json(
      { error: "FAILED", message: "ไม่สามารถลงเวลาเรียนได้" },
      { status: 500 }
    );
  }
}
