import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { notifyCustomerBooking } from "@/lib/line";
import { BookingRecord } from "@/lib/types";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  const { id } = await context.params;

  try {
    const supabase = getSupabaseAdmin();

    // Load booking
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

    if (booking.status !== "pending_payment") {
      return NextResponse.json(
        { error: "INVALID_STATUS", message: "รายการนี้ไม่ได้อยู่ในสถานะรอชำระเงิน" },
        { status: 400 }
      );
    }

    // Check hold expiration
    if (booking.hold_expires_at && new Date(booking.hold_expires_at) < new Date()) {
      await supabase.from("bookings").update({ status: "expired" }).eq("id", id);
      return NextResponse.json(
        { error: "HOLD_EXPIRED", message: "หมดเวลาชำระเงิน (15 นาที) กรุณาทำรายการจองใหม่" },
        { status: 410 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let slipUrl = "";
    let autoConfirm = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("slip") as File | null;
      autoConfirm = formData.get("autoConfirm") === "true";

      if (file && file.size > 0) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const fileName = `${booking.booking_code}-${Date.now()}.${ext}`;
        const arrayBuffer = await file.arrayBuffer();

        const { error: uploadError } = await supabase.storage
          .from("payment-slips")
          .upload(fileName, Buffer.from(arrayBuffer), {
            contentType: file.type || "image/jpeg",
            upsert: true,
          });

        if (uploadError) {
          console.error("[Slip Upload Error]", uploadError);
        } else {
          const { data: publicUrlData } = supabase.storage
            .from("payment-slips")
            .getPublicUrl(fileName);
          slipUrl = publicUrlData.publicUrl;
        }
      }
    } else {
      const json = await req.json().catch(() => ({}));
      slipUrl = json.slipUrl || "";
      autoConfirm = Boolean(json.autoConfirm);
    }

    const nextStatus = autoConfirm ? "confirmed" : "awaiting_verification";

    const { data: updated, error: updateError } = await supabase
      .from("bookings")
      .update({
        status: nextStatus,
        slip_url: slipUrl,
        paid_at: new Date().toISOString(),
        hold_expires_at: null,
      })
      .eq("id", id)
      .select("*, packages(*)")
      .single();

    if (updateError) throw updateError;

    // Send LINE OA push notification back to customer (and admin if configured)
    const lineResult = await notifyCustomerBooking(
      updated as BookingRecord,
      nextStatus === "confirmed" ? "confirmed" : "payment_submitted"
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
