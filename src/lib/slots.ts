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

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Determine the base grid step for a package duration relative to shop slot_interval_minutes.
 * Examples (when shop interval = 60):
 * - 15 min package -> 15 min step (09:00, 09:15, 09:30, 09:45, ...)
 * - 30 min package -> 30 min step (09:00, 09:30, 10:00, 10:30, ...)
 * - 45 min package -> 15 min step (09:00, 09:15, 09:30, 09:45, ...)
 * - 60+ min package -> 60 min step (09:00, 10:00, 11:00, ...)
 */
export function getEffectiveSlotStep(intervalMinutes: number, durationMinutes: number): number {
  const safeInterval = Math.max(15, Math.round(intervalMinutes) || 60);
  const safeDuration = Math.max(15, Math.round(durationMinutes) || safeInterval);

  if (safeDuration < safeInterval) {
    if (safeInterval % safeDuration === 0) {
      return safeDuration;
    }
    return Math.max(15, gcd(safeInterval, safeDuration));
  }

  return safeInterval;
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

  const effectiveStep = getEffectiveSlotStep(intervalMinutes, durationMinutes);

  // 1. Standard grid start times based on package duration
  const gridStarts = new Set<number>();
  for (let start = openMin; start + durationMinutes <= closeMin; start += effectiveStep) {
    gridStarts.add(start);
  }

  // 2. Dynamic anchor start times right after existing bookings & blocked slots end
  //    e.g., if 09:00-09:15 is booked, 09:15 becomes available for 15/30/45/60-min packages!
  const dynamicAnchors = new Set<number>();
  for (const b of existingBookings) {
    const bEnd = timeToMinutes(b.end_time);
    if (bEnd >= openMin && bEnd + durationMinutes <= closeMin && !gridStarts.has(bEnd)) {
      dynamicAnchors.add(bEnd);
    }
  }
  for (const bs of blockedSlots) {
    const bsEnd = timeToMinutes(bs.end_time);
    if (bsEnd >= openMin && bsEnd + durationMinutes <= closeMin && !gridStarts.has(bsEnd)) {
      dynamicAnchors.add(bsEnd);
    }
  }

  const allStarts = Array.from(new Set([...gridStarts, ...dynamicAnchors])).sort((a, b) => a - b);
  const slots: TimeSlot[] = [];

  for (const start of allStarts) {
    const end = start + durationMinutes;
    const startTime = minutesToTime(start);
    const endTime = minutesToTime(end);
    const isDynamicOnly = dynamicAnchors.has(start) && !gridStarts.has(start);

    // Check if in the past (for today, require at least 15 mins lead time)
    if (dateStr < todayStr || (dateStr === todayStr && start <= minutesNow + 15)) {
      if (!isDynamicOnly) {
        slots.push({ startTime, endTime, available: false, reason: "past" });
      }
      continue;
    }

    // Check if blocked by admin for a specific time range
    const isBlockedSlot = blockedSlots.some((bs) => {
      const bsStart = timeToMinutes(bs.start_time);
      const bsEnd = timeToMinutes(bs.end_time);
      return start < bsEnd && end > bsStart;
    });

    if (isBlockedSlot) {
      if (!isDynamicOnly) {
        slots.push({ startTime, endTime, available: false, reason: "blocked" });
      }
      continue;
    }

    // Check overlap with existing active bookings
    const overlapping = existingBookings.find((b) => {
      const bStart = timeToMinutes(b.start_time);
      const bEnd = timeToMinutes(b.end_time);
      return start < bEnd && end > bStart;
    });

    if (overlapping) {
      if (!isDynamicOnly) {
        slots.push({
          startTime,
          endTime,
          available: false,
          reason: overlapping.status === "pending_payment" ? "holding" : "booked",
        });
      }
      continue;
    }

    slots.push({ startTime, endTime, available: true });
  }

  return slots;
}
