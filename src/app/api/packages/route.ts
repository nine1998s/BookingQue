import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { enforceRateLimit } from "@/lib/security";

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    namespace: "public-packages",
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        error: "SUPABASE_NOT_CONFIGURED",
        message: "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน .env.local",
      },
      { status: 503 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("packages")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ packages: data || [] });
  } catch (err) {
    console.error("[GET /api/packages]", err);
    return NextResponse.json(
      { error: "FAILED_TO_LOAD_PACKAGES", message: "ไม่สามารถโหลดแพ็กเกจได้" },
      { status: 500 }
    );
  }
}
