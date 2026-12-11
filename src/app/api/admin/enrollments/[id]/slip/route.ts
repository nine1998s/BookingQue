import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";

export async function GET(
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
    const supabase = getSupabaseAdmin();
    const { data: enrollment, error } = await supabase
      .from("course_enrollments")
      .select("slip_url")
      .eq("id", id)
      .single();

    if (error || !enrollment?.slip_url) {
      return NextResponse.json({ error: "SLIP_NOT_FOUND" }, { status: 404 });
    }

    const objectPath = enrollment.slip_url;
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from("payment-slips")
      .download(objectPath);

    if (downloadError || !fileBlob) {
      return NextResponse.json({ error: "SLIP_DOWNLOAD_FAILED" }, { status: 502 });
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const lower = objectPath.toLowerCase();
    const contentType =
      fileBlob.type ||
      (lower.endsWith(".png") ? "image/png" : lower.endsWith(".webp") ? "image/webp" : "image/jpeg");

    return new NextResponse(Buffer.from(arrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[GET /api/admin/enrollments/[id]/slip]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
