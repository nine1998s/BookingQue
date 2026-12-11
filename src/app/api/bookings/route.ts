import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  generateBookingCode,
  getBangkokNow,
  getEffectiveSlotStep,
  minutesToTime,
  timeToMinutes,
} from "@/lib/slots";
import { verifyLineCustomer } from "@/lib/line-auth";
import { enforceRateLimit, normalizeAndValidatePhone } from "@/lib/security";

const HOLD_MINUTES = 15;
const MAX_ADVANCE_DAYS = 180;
const MIN_FORM_FILL_MS = 1200;

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    namespace: "customer-bookings-get",
    limit: 30,
    windowMs: 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ bookings: [] });
  }

  // Always derive lineUserId from verified LINE ID Token (never trust query string)
  const auth = await verifyLineCustomer(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: auth.message },
      { status: auth.status }
    );
  }

  try {
    const supabase = getSupabaseAdmin();

    // Auto-expire stale holds
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("status", "pending_payment")
      .lt("hold_expires_at", new Date().toISOString());

    let { data, error } = await supabase
      .from("bookings")
      .select("*, packages(*), course_enrollments(*, courses(*))")
      .eq("line_user_id", auth.user.userId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error && error.message?.includes("course_enrollments")) {
      ({ data, error } = await supabase
        .from("bookings")
        .select("*, packages(*)")
        .eq("line_user_id", auth.user.userId)
        .order("created_at", { ascending: false })
        .limit(30));
    }

    if (error) throw error;
    return NextResponse.json({ bookings: data || [] });
  } catch (err) {
    console.error("[GET /api/bookings]", err);
    return NextResponse.json(
      { error: "FAILED_TO_LOAD_BOOKINGS", message: "ไม่สามารถโหลดรายการจองได้" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  // Strict per-IP rate limit to stop booking spam bots
  const limited = enforceRateLimit(req, {
    namespace: "customer-bookings-create",
    limit: 6,
    windowMs: 10 * 60_000,
    blockDurationMs: 10 * 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  // Verify customer identity via LINE ID Token
  const auth = await verifyLineCustomer(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: auth.message },
      { status: auth.status }
    );
  }

  try {
    const body = await req.json();
    const {
      packageId,
      bookingDate,
      startTime,
      customerName,
      customerPhone,
      customerNote = "",
      lineDisplayName = "",
      linePictureUrl = "",
      // Anti-bot fields
      website = "",
      formStartedAt,
    } = body;

    // 1. Honeypot check (bots auto-fill hidden fields)
    if (typeof website === "string" && website.trim().length > 0) {
      return NextResponse.json(
        { error: "BOT_DETECTED", message: "ไม่สามารถดำเนินการได้" },
        { status: 403 }
      );
    }

    // 2. Minimum form fill duration check
    if (typeof formStartedAt === "number" && Date.now() - formStartedAt < MIN_FORM_FILL_MS) {
      return NextResponse.json(
        { error: "TOO_FAST", message: "กรุณาตรวจสอบข้อมูลให้ครบถ้วนก่อนกดยืนยัน" },
        { status: 429 }
      );
    }

    // 3. Validate required fields and formats
    if (
      typeof packageId !== "string" ||
      typeof bookingDate !== "string" ||
      typeof startTime !== "string" ||
      typeof customerName !== "string" ||
      typeof customerPhone !== "string"
    ) {
      return NextResponse.json(
        { error: "MISSING_FIELDS", message: "กรุณากรอกข้อมูลการจองให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const cleanName = customerName.trim();
    const cleanNote = typeof customerNote === "string" ? customerNote.trim() : "";
    const cleanPhone = normalizeAndValidatePhone(customerPhone);

    if (cleanName.length < 1 || cleanName.length > 100) {
      return NextResponse.json(
        { error: "INVALID_NAME", message: "กรุณากรอกชื่อผู้จอง (ไม่เกิน 100 ตัวอักษร)" },
        { status: 400 }
      );
    }
    if (!cleanPhone) {
      return NextResponse.json(
        { error: "INVALID_PHONE", message: "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (9-10 หลัก ขึ้นต้นด้วย 0)" },
        { status: 400 }
      );
    }
    if (cleanNote.length > 500) {
      return NextResponse.json(
        { error: "NOTE_TOO_LONG", message: "หมายเหตุต้องไม่เกิน 500 ตัวอักษร" },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) || !/^\d{2}:\d{2}$/.test(startTime)) {
      return NextResponse.json(
        { error: "INVALID_DATETIME", message: "รูปแบบวันที่หรือเวลาไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // 4. Auto-expire stale holds first
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("status", "pending_payment")
      .lt("hold_expires_at", new Date().toISOString());

    // 5. Anti slot-hoarding: limit active unpaid holds per LINE user and per phone number
    const { count: activeHoldCount } = await supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_payment")
      .or(`line_user_id.eq.${auth.user.userId},customer_phone.eq.${cleanPhone}`);

    if ((activeHoldCount || 0) >= 1) {
      return NextResponse.json(
        {
          error: "ACTIVE_HOLD_EXISTS",
          message:
            "คุณมีรายการจองที่รอชำระเงินค้างอยู่แล้ว กรุณาชำระเงินรายการเดิมในแท็บ 'คิวของฉัน' หรือรอให้หมดเวลาก่อนจองใหม่",
        },
        { status: 429 }
      );
    }

    // 6. Validate date range & lead time against Bangkok time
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

    // 7. Check blocked_dates server-side
    const { data: blocked } = await supabase
      .from("blocked_dates")
      .select("reason")
      .eq("blocked_date", bookingDate)
      .maybeSingle();

    if (blocked) {
      return NextResponse.json(
        {
          error: "DATE_BLOCKED",
          message: blocked.reason ? `ปิดรับคิว: ${blocked.reason}` : "วันที่เลือกเป็นวันหยุดร้าน",
        },
        { status: 400 }
      );
    }

    // 8. Check business_hours server-side
    const dayOfWeek = targetDate.getDay();
    const { data: hours } = await supabase
      .from("business_hours")
      .select("*")
      .eq("day_of_week", dayOfWeek)
      .maybeSingle();

    if (!hours || !hours.is_open) {
      return NextResponse.json(
        { error: "SHOP_CLOSED", message: "ร้านปิดทำการในวันที่เลือก" },
        { status: 400 }
      );
    }

    // 9. Load package details
    const { data: pkg, error: pkgError } = await supabase
      .from("packages")
      .select("*")
      .eq("id", packageId)
      .eq("is_active", true)
      .single();

    if (pkgError || !pkg) {
      return NextResponse.json(
        { error: "PACKAGE_NOT_FOUND", message: "ไม่พบแพ็กเกจที่เลือก" },
        { status: 404 }
      );
    }

    const openMin = timeToMinutes(hours.open_time);
    const closeMin = timeToMinutes(hours.close_time);
    const intervalMin = hours.slot_interval_minutes || 60;
    const effectiveStep = getEffectiveSlotStep(intervalMin, pkg.duration_minutes);
    const startMin = timeToMinutes(startTime);
    const endMin = startMin + pkg.duration_minutes;
    const endTime = minutesToTime(endMin);

    if (startMin < openMin || endMin > closeMin) {
      return NextResponse.json(
        { error: "INVALID_SLOT", message: "ช่วงเวลาที่เลือกอยู่นอกเวลาทำการของร้าน" },
        { status: 400 }
      );
    }

    if (bookingDate < todayStr || (bookingDate === todayStr && startMin <= minutesNow + 15)) {
      return NextResponse.json(
        { error: "PAST_SLOT", message: "ช่วงเวลานี้เลยเวลาที่เปิดรับจองแล้ว กรุณาเลือกเวลาใหม่" },
        { status: 400 }
      );
    }

    // 9.5 Load blocked_slots & active bookings for this date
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
        { error: "INVALID_SLOT", message: "ช่วงเวลาที่เลือกไม่ตรงกับรอบเวลาที่เปิดรับจอง" },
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

    // 10. Check for overlapping active bookings
    const hasOverlap = (existing || []).some((b) => {
      const bStart = timeToMinutes(b.start_time);
      const bEnd = timeToMinutes(b.end_time);
      return startMin < bEnd && endMin > bStart;
    });

    if (hasOverlap) {
      return NextResponse.json(
        {
          error: "SLOT_TAKEN",
          message: "ขออภัย ช่วงเวลานี้เพิ่งมีผู้จองไปแล้ว กรุณาเลือกช่วงเวลาอื่น",
        },
        { status: 409 }
      );
    }

    // 11. Create booking with 15-minute hold using verified LINE identity
    const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60 * 1000).toISOString();
    const bookingCode = generateBookingCode(bookingDate);

    const { data: created, error: createError } = await supabase
      .from("bookings")
      .insert({
        booking_code: bookingCode,
        package_id: pkg.id,
        booking_date: bookingDate,
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
        customer_name: cleanName,
        customer_phone: cleanPhone,
        customer_note: cleanNote,
        line_user_id: auth.user.userId,
        line_display_name: auth.user.displayName || String(lineDisplayName).slice(0, 100),
        line_picture_url: auth.user.pictureUrl || String(linePictureUrl).slice(0, 500),
        total_price: pkg.price,
        status: "pending_payment",
        payment_method: "promptpay_slip",
        hold_expires_at: holdExpiresAt,
      })
      .select("*, packages(*)")
      .single();

    if (createError) {
      if (createError.code === "23505") {
        const isCodeCollision = createError.message?.includes("booking_code");
        return NextResponse.json(
          {
            error: isCodeCollision ? "RETRY_BOOKING" : "SLOT_TAKEN",
            message: isCodeCollision
              ? "เกิดข้อผิดพลาดชั่วคราว กรุณากดยืนยันใหม่อีกครั้ง"
              : "ขออภัย ช่วงเวลานี้ถูกจองไปแล้ว กรุณาเลือกเวลาใหม่",
          },
          { status: 409 }
        );
      }
      throw createError;
    }

    return NextResponse.json({ booking: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/bookings]", err);
    return NextResponse.json(
      { error: "FAILED_TO_CREATE_BOOKING", message: "ไม่สามารถสร้างรายการจองได้" },
      { status: 500 }
    );
  }
}
