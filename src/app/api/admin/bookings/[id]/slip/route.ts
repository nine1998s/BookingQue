import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";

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

function guessMimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "กรุณาเข้าสู่ระบบแอดมินก่อนดูสลิป" },
      { status: 401 }
    );
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: booking, error } = await supabase
      .from("bookings")
      .select("slip_url")
      .eq("id", id)
      .single();

    if (error || !booking?.slip_url) {
      return NextResponse.json({ error: "SLIP_NOT_FOUND", message: "ไม่พบรูปสลิป" }, { status: 404 });
    }

    const objectPath = extractStoragePath(booking.slip_url);
    if (!objectPath) {
      return NextResponse.redirect(booking.slip_url);
    }

    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from("payment-slips")
      .download(objectPath);

    if (downloadError || !fileBlob) {
      console.error("[GET /api/admin/bookings/[id]/slip]", downloadError);
      return NextResponse.json(
        { error: "SLIP_DOWNLOAD_FAILED", message: "ไม่สามารถโหลดรูปสลิปได้" },
        { status: 502 }
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const contentType = fileBlob.type || guessMimeFromPath(objectPath);

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[GET /api/admin/bookings/[id]/slip]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
