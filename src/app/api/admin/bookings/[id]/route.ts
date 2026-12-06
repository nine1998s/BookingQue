import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminPin } from "@/lib/admin-auth";
import { notifyCustomerBooking } from "@/lib/line";
import { BookingRecord } from "@/lib/types";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminPin(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const { id } = await context.params;

  try {
    const { status } = await req.json();
    if (!["confirmed", "cancelled"].includes(status)) {
      return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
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
