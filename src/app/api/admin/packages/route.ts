import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("packages")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ packages: data || [] });
}

export async function POST(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const body = await req.json();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const category = body.category === "tarot" ? "tarot" : "thai_astrology";
  const duration = Number(body.duration_minutes);
  const price = Number(body.price);

  if (!name || name.length > 150) {
    return NextResponse.json({ error: "INVALID_NAME", message: "ชื่อแพ็กเกจไม่ถูกต้อง" }, { status: 400 });
  }
  if (!Number.isFinite(duration) || duration < 15 || duration > 480) {
    return NextResponse.json({ error: "INVALID_DURATION", message: "ระยะเวลาต้องอยู่ระหว่าง 15-480 นาที" }, { status: 400 });
  }
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000) {
    return NextResponse.json({ error: "INVALID_PRICE", message: "ราคาไม่ถูกต้อง" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const payload = {
    name,
    description: description.slice(0, 500),
    category,
    duration_minutes: Math.round(duration),
    price,
    is_active: true,
    sort_order: Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 10,
  };

  let { data, error } = await supabase
    .from("packages")
    .insert(payload)
    .select("*")
    .single();

  // Backward compatibility if DB table hasn't added the `category` column yet
  if (error && error.message?.includes("category")) {
    const { category: _ignored, ...legacyPayload } = payload;
    void _ignored;
    ({ data, error } = await supabase
      .from("packages")
      .insert(legacyPayload)
      .select("*")
      .single());
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ package: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const body = await req.json();
  if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const clean = String(body.name).trim();
    if (!clean || clean.length > 150) {
      return NextResponse.json({ error: "INVALID_NAME" }, { status: 400 });
    }
    patch.name = clean;
  }
  if (body.description !== undefined) {
    patch.description = String(body.description).trim().slice(0, 500);
  }
  if (body.duration_minutes !== undefined) {
    const duration = Number(body.duration_minutes);
    if (!Number.isFinite(duration) || duration < 15 || duration > 480) {
      return NextResponse.json({ error: "INVALID_DURATION" }, { status: 400 });
    }
    patch.duration_minutes = Math.round(duration);
  }
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 1_000_000) {
      return NextResponse.json({ error: "INVALID_PRICE" }, { status: 400 });
    }
    patch.price = price;
  }
  if (body.is_active !== undefined) {
    patch.is_active = Boolean(body.is_active);
  }
  if (body.category === "thai_astrology" || body.category === "tarot") {
    patch.category = body.category;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("packages")
    .update(patch)
    .eq("id", body.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ package: data });
}
