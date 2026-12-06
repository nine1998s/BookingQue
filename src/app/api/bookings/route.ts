import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { generateBookingCode, minutesToTime, timeToMinutes } from "@/lib/slots";

const HOLD_MINUTES = 15;

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ bookings: [] });
  }

  const { searchParams } = new URL(req.url);
  const lineUserId = searchParams.get("lineUserId");

  if (!lineUserId) {
    return NextResponse.json(
      { error: "MISSING_USER_ID", message: "ไม่พบ LINE User ID" },
      { status: 400 }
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

    const { data, error } = await supabase
      .from("bookings")
      .select("*, packages(*)")
      .eq("line_user_id", lineUserId)
      .order("created_at", { ascending: false })
      .limit(20);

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
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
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
      lineUserId,
      lineDisplayName = "",
      linePictureUrl = "",
    } = body;

    if (!packageId || !bookingDate || !startTime || !customerName || !customerPhone || !lineUserId) {
      return NextResponse.json(
        { error: "MISSING_FIELDS", message: "กรุณากรอกข้อมูลการจองให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // 1. Auto-expire stale holds first
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("status", "pending_payment")
      .lt("hold_expires_at", new Date().toISOString());

    // 2. Load package details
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

    const startMin = timeToMinutes(startTime);
    const endMin = startMin + pkg.duration_minutes;
    const endTime = minutesToTime(endMin);

    // 3. Check for overlapping active bookings
    const { data: existing } = await supabase
      .from("bookings")
      .select("id, start_time, end_time")
      .eq("booking_date", bookingDate)
      .in("status", ["pending_payment", "awaiting_verification", "confirmed"]);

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

    // 4. Create booking with 15-minute hold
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
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_note: customerNote.trim(),
        line_user_id: lineUserId,
        line_display_name: lineDisplayName,
        line_picture_url: linePictureUrl,
        total_price: pkg.price,
        status: "pending_payment",
        payment_method: "promptpay_slip",
        hold_expires_at: holdExpiresAt,
      })
      .select("*, packages(*)")
      .single();

    if (createError) {
      if (createError.code === "23505") {
        return NextResponse.json(
          {
            error: "SLOT_TAKEN",
            message: "ขออภัย ช่วงเวลานี้ถูกจองไปแล้ว กรุณาเลือกเวลาใหม่",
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
