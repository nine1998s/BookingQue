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
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `AKH-${compact}-${rand}`;
}

export function getBangkokNow(): { dateStr: string; minutesNow: number } {
  const now = new Date();
  const bangkok = new Date(
    now.toLocaleString("en-US", { timeZone: "Asia/Bangkok" })
  );
  const y = bangkok.getFullYear();
  const m = String(bangkok.getMonth() + 1).padStart(2, "0");
  const d = String(bangkok.getDate()).padStart(2, "0");
  return {
    dateStr: `${y}-${m}-${d}`,
    minutesNow: bangkok.getHours() * 60 + bangkok.getMinutes(),
  };
}

export function buildAvailableSlots(params: {
  dateStr: string;
  openTime: string;
  closeTime: string;
  intervalMinutes: number;
  durationMinutes: number;
  existingBookings: Array<{ start_time: string; end_time: string; status: string }>;
}): TimeSlot[] {
  const {
    dateStr,
    openTime,
    closeTime,
    intervalMinutes,
    durationMinutes,
    existingBookings,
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
