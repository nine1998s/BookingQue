import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { notifyCustomerBooking } from "@/lib/line";
import { BookingRecord } from "@/lib/types";
import { timeToMinutes } from "@/lib/slots";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400 });
  }

  try {
    const { status } = await req.json();
    if (!["confirmed", "cancelled"].includes(status)) {
      return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // Load current booking to guard against confirming expired/overlapping slots
    const { data: current, error: loadErr } = await supabase
      .from("bookings")
      .select("id, booking_date, start_time, end_time, status")
      .eq("id", id)
      .single();

    if (loadErr || !current) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "ไม่พบรายการจองนี้" },
        { status: 404 }
      );
    }

    if (status === "confirmed") {
      if (current.status === "expired" || current.status === "cancelled") {
        return NextResponse.json(
          {
            error: "CANNOT_CONFIRM_CLOSED",
            message: "ไม่สามารถยืนยันคิวที่หมดอายุหรือถูกยกเลิกไปแล้วได้",
          },
          { status: 409 }
        );
      }

      const { data: others } = await supabase
        .from("bookings")
        .select("id, start_time, end_time")
        .eq("booking_date", current.booking_date)
        .neq("id", current.id)
        .in("status", ["pending_payment", "awaiting_verification", "confirmed"]);

      const curStart = timeToMinutes(current.start_time);
      const curEnd = timeToMinutes(current.end_time);
      const hasOverlap = (others || []).some((o) => {
        const oStart = timeToMinutes(o.start_time);
        const oEnd = timeToMinutes(o.end_time);
        return curStart < oEnd && curEnd > oStart;
      });

      if (hasOverlap) {
        return NextResponse.json(
          {
            error: "SLOT_CONFLICT",
            message: "ช่วงเวลานี้มีคิวอื่นจองทับอยู่แล้ว ไม่สามารถยืนยันได้",
          },
          { status: 409 }
        );
      }
    }

    const { data: updated, error } = await supabase
      .from("bookings")
      .update({
        status,
        hold_expires_at: null,
        ...(status === "confirmed" ? { paid_at: new Date().toISOString() } : {}),
      })
      .eq("id", id)
      .select("*, packages(*)")
      .single();

    if (error) throw error;

    const lineResult = await notifyCustomerBooking(
      updated as BookingRecord,
      status === "confirmed" ? "confirmed" : "cancelled"
    );

    return NextResponse.json({
      booking: updated,
      lineNotified: lineResult.ok,
      lineNote: lineResult.error || null,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/bookings/[id]]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
