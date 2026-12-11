import { BookingRecord } from "./types";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_BASE = "https://www.googleapis.com/calendar/v3";
const GOOGLE_MEET_BASE = "https://meet.googleapis.com/v2";

function extractMeetCode(meetingUrl: string): string | null {
  try {
    const u = new URL(meetingUrl);
    if (!u.hostname.includes("meet.google.com")) return null;
    const code = u.pathname.replace(/^\/+/, "").split("/")[0]?.trim();
    return code || null;
  } catch {
    return null;
  }
}

/**
 * Best-effort: sets Google Meet room accessType to OPEN so customers join directly
 * without needing the host to click "Admit/Accept".
 * Requires Google Meet REST API enabled + scope `meetings.space.settings` (gracefully skips if not enabled yet).
 */
async function setMeetSpaceOpenAccess(accessToken: string, meetingUrl: string): Promise<boolean> {
  const code = extractMeetCode(meetingUrl);
  if (!code) return false;

  try {
    // 1. Resolve canonical space resource name ("spaces/...") from meeting code
    const getRes = await fetch(`${GOOGLE_MEET_BASE}/spaces/${encodeURIComponent(code)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });

    if (!getRes.ok) {
      // Usually 403 if Meet REST API or scope isn't enabled yet — fail gracefully
      return false;
    }

    const space = (await getRes.json()) as { name?: string };
    if (!space.name) return false;

    // 2. Patch space config.accessType = "OPEN" (no knocking / admit required)
    const patchRes = await fetch(
      `${GOOGLE_MEET_BASE}/${space.name}?updateMask=config.accessType`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          config: {
            accessType: "OPEN",
          },
        }),
        cache: "no-store",
      }
    );

    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => "");
      console.warn("[Google Meet] Could not set OPEN access:", patchRes.status, errText);
      return false;
    }

    return true;
  } catch (err) {
    console.warn("[Google Meet] OPEN access setup skipped:", err);
    return false;
  }
}

export function isGoogleCalendarConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_REFRESH_TOKEN?.trim()
  );
}

async function getGoogleAccessToken(): Promise<string> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Google Calendar OAuth credentials are not configured");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const data = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Google OAuth token refresh failed: ${data.error || res.status} ${data.error_description || ""}`
    );
  }

  return data.access_token;
}

/**
 * Creates a Google Calendar event on the astrologer's calendar with an auto-generated Google Meet link.
 */
export async function createGoogleMeetEvent(
  booking: BookingRecord
): Promise<{ ok: true; eventId: string; meetingUrl: string } | { ok: false; error: string }> {
  if (!isGoogleCalendarConfigured()) {
    return { ok: false, error: "GOOGLE_CALENDAR_NOT_CONFIGURED" };
  }

  try {
    const accessToken = await getGoogleAccessToken();
    const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID?.trim() || "primary");
    const shopName = process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา";
    const pkgName =
      booking.packages?.name ||
      (booking.course_enrollments?.courses?.title
        ? `คอร์สเรียน: ${booking.course_enrollments.courses.title}${
            booking.session_number ? ` (ครั้งที่ ${booking.session_number})` : ""
          }`
        : "นัดดูดวงออนไลน์");

    const startDateTime = `${booking.booking_date}T${booking.start_time.slice(0, 5)}:00+07:00`;
    const endDateTime = `${booking.booking_date}T${booking.end_time.slice(0, 5)}:00+07:00`;

    const descriptionLines = [
      `รหัสคิว: ${booking.booking_code}`,
      `แพ็กเกจ: ${pkgName}`,
      `ผู้จอง: ${booking.customer_name}`,
      `เบอร์โทร: ${booking.customer_phone}`,
      `ยอดชำระ: ฿${Number(booking.total_price).toLocaleString("th-TH")}`,
      booking.customer_note ? `หมายเหตุลูกค้า: ${booking.customer_note}` : "",
    ].filter(Boolean);

    const eventBody = {
      summary: `[${shopName}] ${booking.customer_name} — ${pkgName}`,
      description: descriptionLines.join("\n"),
      start: {
        dateTime: startDateTime,
        timeZone: "Asia/Bangkok",
      },
      end: {
        dateTime: endDateTime,
        timeZone: "Asia/Bangkok",
      },
      conferenceData: {
        createRequest: {
          requestId: `bq-${booking.id}`,
          conferenceSolutionKey: {
            type: "hangoutsMeet",
          },
        },
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: "popup", minutes: 30 },
          { method: "popup", minutes: 10 },
        ],
      },
    };

    const res = await fetch(
      `${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events?conferenceDataVersion=1`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(eventBody),
        cache: "no-store",
      }
    );

    const data = (await res.json()) as {
      id?: string;
      hangoutLink?: string;
      conferenceData?: {
        entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
      };
      error?: { message?: string };
    };

    if (!res.ok || !data.id) {
      const msg = data.error?.message || `HTTP ${res.status}`;
      console.error("[Google Calendar] Create event failed:", msg);
      return { ok: false, error: msg };
    }

    const videoEntry = data.conferenceData?.entryPoints?.find(
      (ep) => ep.entryPointType === "video" && ep.uri
    );
    const meetingUrl = data.hangoutLink || videoEntry?.uri || "";

    // Attempt to set room to OPEN access (customers join directly without waiting for Accept/Admit)
    if (meetingUrl) {
      await setMeetSpaceOpenAccess(accessToken, meetingUrl);
    }

    return {
      ok: true,
      eventId: data.id,
      meetingUrl,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown Google Calendar error";
    console.error("[Google Calendar] Error:", msg);
    return { ok: false, error: msg };
  }
}

/**
 * Deletes a previously created Google Calendar event when a booking is cancelled.
 */
export async function deleteGoogleCalendarEvent(eventId: string): Promise<void> {
  if (!eventId || !isGoogleCalendarConfigured()) return;

  try {
    const accessToken = await getGoogleAccessToken();
    const calendarId = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID?.trim() || "primary");
    const res = await fetch(
      `${GOOGLE_CALENDAR_BASE}/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      console.error("[Google Calendar] Delete event failed:", res.status);
    }
  } catch (err) {
    console.error("[Google Calendar] Delete error:", err);
  }
}
