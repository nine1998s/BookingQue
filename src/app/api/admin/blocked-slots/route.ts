import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { timeToMinutes } from "@/lib/slots";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}(:\d{2})?$/;

function normalizeTime(t: string): string {
  return t.length === 5 ? `${t}:00` : t;
}

export async function GET(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("blocked_slots")
    .select("*")
    .order("blocked_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (error) {
    // Graceful fallback if user hasn't run SQL to create blocked_slots yet
    if (error.message?.includes("blocked_slots") || error.code === "42P01") {
      return NextResponse.json({ blockedSlots: [], tableMissing: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ blockedSlots: data || [], tableMissing: false });
}

export async function POST(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const { blocked_date, start_time, end_time, reason } = await req.json();

    if (typeof blocked_date !== "string" || !DATE_REGEX.test(blocked_date)) {
      return NextResponse.json({ error: "INVALID_DATE", message: "รูปแบบวันที่ไม่ถูกต้อง" }, { status: 400 });
    }
    if (
      typeof start_time !== "string" ||
      typeof end_time !== "string" ||
      !TIME_REGEX.test(start_time) ||
      !TIME_REGEX.test(end_time)
    ) {
      return NextResponse.json({ error: "INVALID_TIME", message: "กรุณาระบุเวลาเริ่มต้นและเวลาสิ้นสุดให้ถูกต้อง" }, { status: 400 });
    }
    if (timeToMinutes(end_time) <= timeToMinutes(start_time)) {
      return NextResponse.json(
        { error: "INVALID_TIME_RANGE", message: "เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น" },
        { status: 400 }
      );
    }

    const cleanReason =
      typeof reason === "string" && reason.trim()
        ? reason.trim().slice(0, 200)
        : "ปิดรับคิวช่วงเวลานี้";

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("blocked_slots")
      .insert({
        blocked_date,
        start_time: normalizeTime(start_time),
        end_time: normalizeTime(end_time),
        reason: cleanReason,
      })
      .select("*")
      .single();

    if (error) {
      if (error.message?.includes("blocked_slots") || error.code === "42P01") {
        return NextResponse.json(
          {
            error: "TABLE_MISSING",
            message: "ยังไม่ได้สร้างตาราง blocked_slots ใน Supabase กรุณารันคำสั่ง SQL ก่อน",
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ blockedSlot: data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/admin/blocked-slots]", err);
    return NextResponse.json({ error: "FAILED", message: "ไม่สามารถบันทึกช่วงเวลาที่ปิดรับคิวได้" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!verifyAdminRequest(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("blocked_slots").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
