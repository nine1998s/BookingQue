import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { notifyCustomerBooking } from "@/lib/line";
import { BookingRecord } from "@/lib/types";
import { verifyLineCustomer } from "@/lib/line-auth";
import { detectImageType, enforceRateLimit } from "@/lib/security";

const MAX_SLIP_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const limited = enforceRateLimit(req, {
    namespace: "customer-pay-submit",
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  // 1. Verify customer identity
  const auth = await verifyLineCustomer(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: auth.message },
      { status: auth.status }
    );
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json(
      { error: "INVALID_BOOKING_ID", message: "รหัสรายการจองไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();

    // 2. Load booking & verify ownership
    const { data: booking, error: fetchError } = await supabase
      .from("bookings")
      .select("*, packages(*)")
      .eq("id", id)
      .single();

    if (fetchError || !booking) {
      return NextResponse.json(
        { error: "BOOKING_NOT_FOUND", message: "ไม่พบรายการจองนี้" },
        { status: 404 }
      );
    }

    if (booking.line_user_id !== auth.user.userId) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "คุณไม่มีสิทธิ์ดำเนินการกับรายการจองนี้" },
        { status: 403 }
      );
    }

    if (booking.status !== "pending_payment") {
      return NextResponse.json(
        { error: "INVALID_STATUS", message: "รายการนี้ไม่ได้อยู่ในสถานะรอชำระเงิน" },
        { status: 400 }
      );
    }

    // 3. Check hold expiration
    if (booking.hold_expires_at && new Date(booking.hold_expires_at) < new Date()) {
      await supabase.from("bookings").update({ status: "expired" }).eq("id", id);
      return NextResponse.json(
        { error: "HOLD_EXPIRED", message: "หมดเวลาชำระเงิน (15 นาที) กรุณาทำรายการจองใหม่" },
        { status: 410 }
      );
    }

    // 4. Strictly require multipart/form-data with a verified image file (no autoConfirm / no JSON bypass)
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "SLIP_REQUIRED", message: "กรุณาอัปโหลดรูปสลิปโอนเงิน" },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("slip");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "SLIP_REQUIRED", message: "กรุณาแนบไฟล์รูปสลิปโอนเงิน" },
        { status: 400 }
      );
    }

    if (file.size > MAX_SLIP_SIZE_BYTES) {
      return NextResponse.json(
        { error: "SLIP_TOO_LARGE", message: "ขนาดไฟล์สลิปต้องไม่เกิน 5 MB" },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const detected = detectImageType(bytes);

    if (!detected) {
      return NextResponse.json(
        {
          error: "INVALID_IMAGE",
          message: "รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP เท่านั้น",
        },
        { status: 400 }
      );
    }

    const fileName = `${booking.booking_code}-${Date.now()}.${detected.ext}`;
    const { error: uploadError } = await supabase.storage
      .from("payment-slips")
      .upload(fileName, Buffer.from(bytes), {
        contentType: detected.mime,
        upsert: false,
      });

    if (uploadError) {
      console.error("[Slip Upload Error]", uploadError);
      return NextResponse.json(
        {
          error: "SLIP_UPLOAD_FAILED",
          message: "ไม่สามารถอัปโหลดสลิปได้ กรุณาลองใหม่อีกครั้ง",
        },
        { status: 500 }
      );
    }

    // Store object path (Admin API generates short-lived signed URLs for viewing)
    const { data: updated, error: updateError } = await supabase
      .from("bookings")
      .update({
        status: "awaiting_verification",
        slip_url: fileName,
        paid_at: new Date().toISOString(),
        hold_expires_at: null,
      })
      .eq("id", id)
      .eq("status", "pending_payment")
      .select("*, packages(*)")
      .single();

    if (updateError) throw updateError;

    // 5. Send LINE OA push notification back to customer (and admin if configured)
    const lineResult = await notifyCustomerBooking(
      updated as BookingRecord,
      "payment_submitted"
    );

    return NextResponse.json({
      booking: updated,
      lineNotified: lineResult.ok,
      lineNote: lineResult.error || null,
    });
  } catch (err) {
    console.error("[POST /api/bookings/[id]/pay]", err);
    return NextResponse.json(
      { error: "PAYMENT_SUBMIT_FAILED", message: "ไม่สามารถบันทึกการชำระเงินได้" },
      { status: 500 }
    );
  }
}
