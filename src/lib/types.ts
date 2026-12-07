export type BookingStatus =
  | "pending_payment"
  | "awaiting_verification"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "expired";

export type PackageCategory = "thai_astrology" | "tarot";

export interface PackageItem {
  id: string;
  name: string;
  description: string;
  category?: PackageCategory;
  duration_minutes: number;
  price: number;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export interface BusinessHour {
  id: number;
  day_of_week: number;
  is_open: boolean;
  open_time: string;
  close_time: string;
  slot_interval_minutes: number;
}

export interface BlockedDate {
  id: string;
  blocked_date: string;
  reason: string;
}

export interface BlockedSlot {
  id: string;
  blocked_date: string;
  start_time: string;
  end_time: string;
  reason: string;
}

export interface BookingRecord {
  id: string;
  booking_code: string;
  package_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  customer_name: string;
  customer_phone: string;
  customer_note: string;
  line_user_id: string;
  line_display_name: string;
  line_picture_url: string;
  total_price: number;
  status: BookingStatus;
  payment_method: string;
  slip_url: string;
  meeting_url?: string;
  google_event_id?: string;
  reminded_at?: string | null;
  hold_expires_at: string | null;
  paid_at: string | null;
  created_at: string;
  packages?: PackageItem;
}

export interface TimeSlot {
  startTime: string; // "10:00"
  endTime: string;   // "11:00"
  available: boolean;
  reason?: "booked" | "past" | "holding" | "blocked";
}

export interface LineProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  isMock?: boolean;
}
