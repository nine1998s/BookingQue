import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyAdminRequest } from "@/lib/admin-auth";
import { notifyCustomerBooking } from "@/lib/line";
import { BookingRecord } from "@/lib/types";
import { timeToMinutes } from "@/lib/slots";
import {
  createGoogleMeetEvent,
  deleteGoogleCalendarEvent,
  isGoogleCalendarConfigured,
} from "@/lib/google-calendar";

function validateMeetingUrl(raw: unknown): { ok: true; value: string } | { ok: false } {
  if (typeof raw !== "string") return { ok: false };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false };
  }
}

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
    const body = await req.json();
    const { status, meeting_url: rawMeetingUrl } = body;

    const hasStatus = status !== undefined;
    const hasMeetingUrl = rawMeetingUrl !== undefined;

    if (!hasStatus && !hasMeetingUrl) {
      return NextResponse.json(
        { error: "NOTHING_TO_UPDATE", message: "ไม่มีข้อมูลที่ต้องการอัปเดต" },
        { status: 400 }
      );
    }

    if (hasStatus && !["confirmed", "completed", "cancelled"].includes(status)) {
      return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400 });
    }

    let validatedManualUrl: string | undefined;
    if (hasMeetingUrl) {
      const check = validateMeetingUrl(rawMeetingUrl);
      if (!check.ok) {
        return NextResponse.json(
          {
            error: "INVALID_MEETING_URL",
            message: "กรุณาระบุลิงก์ห้องประชุมที่ถูกต้อง (ขึ้นต้นด้วย https://)",
          },
          { status: 400 }
        );
      }
      validatedManualUrl = check.value;
    }

    const supabase = getSupabaseAdmin();

    // Load full booking record (needed for overlap check & Google Calendar event details)
    const { data: current, error: loadErr } = await supabase
      .from("bookings")
      .select("*, packages(*)")
      .eq("id", id)
      .single();

    if (loadErr || !current) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "ไม่พบรายการจองนี้" },
        { status: 404 }
      );
    }

    const currentBooking = current as BookingRecord;

    // Case A: Manual meeting_url edit only (no status change)
    if (!hasStatus && hasMeetingUrl) {
      const { data: updated, error } = await supabase
        .from("bookings")
        .update({ meeting_url: validatedManualUrl })
        .eq("id", id)
        .select("*, packages(*)")
        .single();

      if (error) {
        if (error.message?.includes("meeting_url")) {
          return NextResponse.json(
            {
              error: "COLUMN_MISSING",
              message: "ยังไม่ได้เพิ่มคอลัมน์ meeting_url ใน Supabase กรุณารันคำสั่ง SQL ก่อน",
            },
            { status: 503 }
          );
        }
        throw error;
      }

      return NextResponse.json({ booking: updated });
    }

    // Case B: Status transition (confirmed / cancelled)
    let nextMeetingUrl = validatedManualUrl ?? currentBooking.meeting_url ?? "";
    let nextGoogleEventId = currentBooking.google_event_id ?? "";
    let meetCreated = false;
    let meetNote: string | null = null;

    if (status === "confirmed") {
      if (currentBooking.status === "expired" || currentBooking.status === "cancelled") {
        return NextResponse.json(
          {
            error: "CANNOT_CONFIRM_CLOSED",
            message: "ไม่สามารถยืนยันคิวที่หมดอายุหรือถูกยกเลิกไปแล้วได้",
          },
          { status: 409 }
        );
      }

      const { data: others } = await supabase
        .from("bookings")
        .select("id, start_time, end_time")
        .eq("booking_date", currentBooking.booking_date)
        .neq("id", currentBooking.id)
        .in("status", ["pending_payment", "awaiting_verification", "confirmed"]);

      const curStart = timeToMinutes(currentBooking.start_time);
      const curEnd = timeToMinutes(currentBooking.end_time);
      const hasOverlap = (others || []).some((o) => {
        const oStart = timeToMinutes(o.start_time);
        const oEnd = timeToMinutes(o.end_time);
        return curStart < oEnd && curEnd > oStart;
      });

      if (hasOverlap) {
        return NextResponse.json(
          {
            error: "SLOT_CONFLICT",
            message: "ช่วงเวลานี้มีคิวอื่นจองทับอยู่แล้ว ไม่สามารถยืนยันได้",
          },
          { status: 409 }
        );
      }

      // Auto-create Google Calendar event + Google Meet link if none provided yet
      if (!nextMeetingUrl && isGoogleCalendarConfigured()) {
        const meetRes = await createGoogleMeetEvent(currentBooking);
        if (meetRes.ok) {
          nextMeetingUrl = meetRes.meetingUrl;
          nextGoogleEventId = meetRes.eventId;
          meetCreated = true;
        } else {
          meetNote = meetRes.error;
        }
      }
    }

    if (status === "completed") {
      if (currentBooking.status !== "confirmed") {
        return NextResponse.json(
          {
            error: "INVALID_TRANSITION",
            message: "สามารถปิดคิว (Completed) ได้เฉพาะคิวที่ยืนยันแล้วเท่านั้น",
          },
          { status: 400 }
        );
      }
    }

    if (status === "cancelled" && currentBooking.google_event_id) {
      await deleteGoogleCalendarEvent(currentBooking.google_event_id);
      nextGoogleEventId = "";
    }

    const updatePayload: Record<string, unknown> = {
      status,
      hold_expires_at: null,
      ...(status === "confirmed" ? { paid_at: new Date().toISOString() } : {}),
      ...(nextMeetingUrl !== undefined ? { meeting_url: nextMeetingUrl } : {}),
      ...(nextGoogleEventId !== undefined ? { google_event_id: nextGoogleEventId } : {}),
    };

    let { data: updated, error } = await supabase
      .from("bookings")
      .update(updatePayload)
      .eq("id", id)
      .select("*, packages(*)")
      .single();

    // Backward compatibility if DB hasn't added meeting_url / google_event_id columns yet
    if (
      error &&
      (error.message?.includes("meeting_url") || error.message?.includes("google_event_id"))
    ) {
      const { meeting_url: _m, google_event_id: _g, ...legacyPayload } = updatePayload;
      void _m;
      void _g;
      ({ data: updated, error } = await supabase
        .from("bookings")
        .update(legacyPayload)
        .eq("id", id)
        .select("*, packages(*)")
        .single());
    }

    if (error) throw error;

    const recordForLine: BookingRecord = {
      ...(updated as BookingRecord),
      meeting_url: nextMeetingUrl || (updated as BookingRecord).meeting_url || "",
    };

    // Only send LINE push on confirmed or cancelled (not on completed, to avoid extra spam)
    const lineResult =
      status === "confirmed" || status === "cancelled"
        ? await notifyCustomerBooking(
            recordForLine,
            status === "confirmed" ? "confirmed" : "cancelled"
          )
        : { ok: false, error: undefined };

    return NextResponse.json({
      booking: recordForLine,
      lineNotified: lineResult.ok,
      lineNote: lineResult.error || null,
      meetCreated,
      meetNote,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/bookings/[id]]", err);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
