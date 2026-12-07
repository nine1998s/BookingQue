import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { BookingRecord } from "@/lib/types";

const SIGNED_URL_EXPIRES_SECONDS = 15 * 60; // 15 minutes

function extractStoragePath(slipUrl: string): string | null {
  if (!slipUrl) return null;
  if (!slipUrl.startsWith("http://") && !slipUrl.startsWith("https://")) {
    return slipUrl;
  }
  const marker = "/payment-slips/";
  const idx = slipUrl.indexOf(marker);
  if (idx !== -1) {
    return decodeURIComponent(slipUrl.slice(idx + marker.length).split("?")[0]);
  }
  return null;
}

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
      .select("*, packages(*)")
      .order("booking_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(200);

    if (status && status !== "all") {
      query = query.eq("status", status);
    }

    const { data, error } = await query;
    if (error) throw error;

    const bookings = (data || []) as BookingRecord[];

    // Resolve private slip paths into short-lived signed URLs for admin viewing
    const resolved = await Promise.all(
      bookings.map(async (b) => {
        if (!b.slip_url) return b;
        const objectPath = extractStoragePath(b.slip_url);
        if (!objectPath) return b;
        const { data: signed } = await supabase.storage
          .from("payment-slips")
          .createSignedUrl(objectPath, SIGNED_URL_EXPIRES_SECONDS);
        return {
          ...b,
          slip_url: signed?.signedUrl || b.slip_url,
        };
      })
    );

    return NextResponse.json({ bookings: resolved });
  } catch (err) {
    console.error("[GET /api/admin/bookings]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
