import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { enforceRateLimit } from "@/lib/security";

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    namespace: "public-courses",
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("courses")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      if (error.message?.includes("courses") || error.code === "42P01") {
        return NextResponse.json({ courses: [], tableMissing: true });
      }
      throw error;
    }

    return NextResponse.json({ courses: data || [] });
  } catch (err) {
    console.error("[GET /api/courses]", err);
    return NextResponse.json(
      { error: "FAILED_TO_LOAD_COURSES", message: "ไม่สามารถโหลดหลักสูตรคอร์สเรียนได้" },
      { status: 500 }
    );
  }
}
