import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { BookingRecord } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "กรุณาเข้าสู่ระบบแอดมินก่อน" },
      { status: 401 }
    );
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
      .select("*, packages(*), course_enrollments(*, courses(*))")
      .order("booking_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(300);

    if (status && status !== "all") {
      query = query.eq("status", status);
    }

    let { data, error } = await query;
    if (error && error.message?.includes("course_enrollments")) {
      let fallbackQuery = supabase
        .from("bookings")
        .select("*, packages(*)")
        .order("booking_date", { ascending: true })
        .order("start_time", { ascending: true })
        .limit(300);
      if (status && status !== "all") {
        fallbackQuery = fallbackQuery.eq("status", status);
      }
      ({ data, error } = await fallbackQuery);
    }
    if (error) throw error;

    const bookings = (data || []) as BookingRecord[];

    // Point slip_url to our authenticated on-demand slip proxy so it never expires with InvalidJWT
    const resolved = bookings.map((b) => ({
      ...b,
      slip_url: b.slip_url ? `/api/admin/bookings/${b.id}/slip` : "",
    }));

    return NextResponse.json({ bookings: resolved });
  } catch (err) {
    console.error("[GET /api/admin/bookings]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
