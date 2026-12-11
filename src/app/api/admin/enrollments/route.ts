import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { CourseEnrollmentRecord } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("course_enrollments")
      .select("*, courses(*)")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      if (error.message?.includes("course_enrollments") || error.code === "42P01") {
        return NextResponse.json({ enrollments: [], tableMissing: true });
      }
      throw error;
    }

    const enrollments = ((data || []) as CourseEnrollmentRecord[]).map((e) => ({
      ...e,
      slip_url: e.slip_url ? `/api/admin/enrollments/${e.id}/slip` : "",
    }));

    return NextResponse.json({ enrollments, tableMissing: false });
  } catch (err) {
    console.error("[GET /api/admin/enrollments]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
