import crypto from "crypto";
import { TimeSlot } from "./types";

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function generateBookingCode(dateStr: string): string {
  const compact = dateStr.replace(/-/g, "").slice(2); // YYMMDD
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase(); // 6 hex chars (16.7M combinations)
  return `AKH-${compact}-${rand}`;
}

export function getBangkokNow(): { dateStr: string; minutesNow: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const dateStr = `${get("year")}-${get("month")}-${get("day")}`;
  const minutesNow = Number(get("hour")) * 60 + Number(get("minute"));

  return { dateStr, minutesNow };
}

export function buildAvailableSlots(params: {
  dateStr: string;
  openTime: string;
  closeTime: string;
  intervalMinutes: number;
  durationMinutes: number;
  existingBookings: Array<{ start_time: string; end_time: string; status: string }>;
  blockedSlots?: Array<{ start_time: string; end_time: string; reason?: string }>;
}): TimeSlot[] {
  const {
    dateStr,
    openTime,
    closeTime,
    intervalMinutes,
    durationMinutes,
    existingBookings,
    blockedSlots = [],
  } = params;

  const openMin = timeToMinutes(openTime);
  const closeMin = timeToMinutes(closeTime);
  const { dateStr: todayStr, minutesNow } = getBangkokNow();

  const slots: TimeSlot[] = [];

  for (let start = openMin; start + durationMinutes <= closeMin; start += intervalMinutes) {
    const end = start + durationMinutes;
    const startTime = minutesToTime(start);
    const endTime = minutesToTime(end);

    // Check if in the past (for today, require at least 15 mins lead time)
    if (dateStr < todayStr || (dateStr === todayStr && start <= minutesNow + 15)) {
      slots.push({ startTime, endTime, available: false, reason: "past" });
      continue;
    }

    // Check if blocked by admin for a specific time range
    const isBlockedSlot = blockedSlots.some((bs) => {
      const bsStart = timeToMinutes(bs.start_time);
      const bsEnd = timeToMinutes(bs.end_time);
      return start < bsEnd && end > bsStart;
    });

    if (isBlockedSlot) {
      slots.push({ startTime, endTime, available: false, reason: "blocked" });
      continue;
    }

    // Check overlap with existing active bookings
    const overlapping = existingBookings.find((b) => {
      const bStart = timeToMinutes(b.start_time);
      const bEnd = timeToMinutes(b.end_time);
      return start < bEnd && end > bStart;
    });

    if (overlapping) {
      slots.push({
        startTime,
        endTime,
        available: false,
        reason: overlapping.status === "pending_payment" ? "holding" : "booked",
      });
      continue;
    }

    slots.push({ startTime, endTime, available: true });
  }

  return slots;
}
