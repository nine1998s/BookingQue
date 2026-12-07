import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { getBangkokNow, timeToMinutes } from "@/lib/slots";
import { notifyUpcomingReminder } from "@/lib/line";
import { BookingRecord } from "@/lib/types";

const REMIND_WINDOW_MINUTES = 35;

function verifyCronSecret(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;

  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const querySecret = new URL(req.url).searchParams.get("secret") || "";
  const provided = bearer || querySecret;

  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Triggered every 5-10 minutes by Vercel Cron or cron-job.org.
 * Sends LINE Flex Message reminders ~30 minutes before confirmed appointments.
 */
export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { dateStr: todayStr, minutesNow } = getBangkokNow();

    const { data, error } = await supabase
      .from("bookings")
      .select("*, packages(*)")
      .eq("booking_date", todayStr)
      .eq("status", "confirmed")
      .is("reminded_at", null);

    if (error) {
      if (error.message?.includes("reminded_at")) {
        return NextResponse.json(
          {
            error: "COLUMN_MISSING",
            message: "ยังไม่ได้เพิ่มคอลัมน์ reminded_at ในตาราง bookings",
          },
          { status: 503 }
        );
      }
      throw error;
    }

    const candidates = (data || []) as BookingRecord[];
    const due = candidates.filter((b) => {
      const startMin = timeToMinutes(b.start_time);
      const diff = startMin - minutesNow;
      return diff >= 0 && diff <= REMIND_WINDOW_MINUTES;
    });

    const remindedCodes: string[] = [];

    for (const booking of due) {
      // Atomic claim: only send if reminded_at is still null
      const { data: claimed } = await supabase
        .from("bookings")
        .update({ reminded_at: new Date().toISOString() })
        .eq("id", booking.id)
        .is("reminded_at", null)
        .select("id")
        .maybeSingle();

      if (!claimed) continue;

      await notifyUpcomingReminder(booking);
      remindedCodes.push(booking.booking_code);
    }

    return NextResponse.json({
      ok: true,
      date: todayStr,
      checked: candidates.length,
      reminded: remindedCodes.length,
      bookingCodes: remindedCodes,
    });
  } catch (err) {
    console.error("[GET /api/cron/reminders]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
