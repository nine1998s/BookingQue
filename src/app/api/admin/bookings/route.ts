import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminPin } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  if (!verifyAdminPin(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED", message: "รหัสผ่านแอดมินไม่ถูกต้อง" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const supabase = getSupabaseAdmin();

    // Expire stale holds
    await supabase
      .from("bookings")
      .update({ status: "expired" })
      .eq("status", "pending_payment")
      .lt("hold_expires_at", new Date().toISOString());

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");

    let query = supabase
      .from("bookings")
      .select("*, packages(*)")
      .order("booking_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(200);

    if (status && status !== "all") {
      query = query.eq("status", status);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ bookings: data || [] });
  } catch (err) {
    console.error("[GET /api/admin/bookings]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
