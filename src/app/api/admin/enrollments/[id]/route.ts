import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { notifyCourseEnrollment } from "@/lib/line";
import { CourseEnrollmentRecord } from "@/lib/types";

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
    const { data: updated, error } = await supabase
      .from("course_enrollments")
      .update({
        status,
        ...(status === "confirmed" ? { confirmed_at: new Date().toISOString() } : {}),
      })
      .eq("id", id)
      .select("*, courses(*)")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const lineResult = await notifyCourseEnrollment(
      updated as CourseEnrollmentRecord,
      status === "confirmed" ? "confirmed" : "cancelled"
    );

    return NextResponse.json({
      enrollment: updated,
      lineNotified: lineResult.ok,
      lineNote: lineResult.error || null,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/enrollments/[id]]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
