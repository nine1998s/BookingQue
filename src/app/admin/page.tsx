"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  ExternalLink,
  GraduationCap,
  History,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Video,
  X,
} from "lucide-react";
import {
  BlockedDate,
  BlockedSlot,
  BookingRecord,
  BusinessHour,
  CourseEnrollmentRecord,
  PackageCategory,
  PackageItem,
} from "@/lib/types";
import { minutesToTime, timeToMinutes } from "@/lib/slots";

type AdminTab = "schedule" | "calendar" | "enrollments" | "history" | "packages" | "hours" | "blocked";
type ActiveFilter = "all" | "awaiting_verification" | "confirmed" | "pending_payment";
type HistoryFilter = "all" | "completed" | "cancelled" | "expired";
type DateQuickFilter = "all" | "today" | "tomorrow" | "custom";

const THAI_DAYS = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์",
];

function getLocalDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatThaiDateHeading(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const formatted = new Date(y, m - 1, d).toLocaleDateString("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const today = getLocalDateStr(0);
  const tomorrow = getLocalDateStr(1);
  if (dateStr === today) return `วันนี้ • ${formatted}`;
  if (dateStr === tomorrow) return `พรุ่งนี้ • ${formatted}`;
  return formatted;
}

function AdminStatusBadge({ status }: { status: BookingRecord["status"] }) {
  const styles: Record<BookingRecord["status"], { cls: string; label: string }> = {
    pending_payment: {
      cls: "bg-zinc-800 text-zinc-200 border-zinc-700",
      label: "รอชำระเงิน",
    },
    awaiting_verification: {
      cls: "bg-amber-950/70 text-amber-300 border-amber-700/60",
      label: "รอตรวจสลิป",
    },
    confirmed: {
      cls: "bg-emerald-950/80 text-emerald-300 border-emerald-700/60",
      label: "ยืนยันคิวแล้ว",
    },
    completed: {
      cls: "bg-sky-950/80 text-sky-300 border-sky-700/60",
      label: "ดูดวงเสร็จสิ้น",
    },
    cancelled: {
      cls: "bg-rose-950/70 text-rose-300 border-rose-800/60",
      label: "ยกเลิกแล้ว",
    },
    expired: {
      cls: "bg-zinc-900 text-zinc-500 border-zinc-800",
      label: "หมดเวลาชำระ",
    },
  };
  const s = styles[status] || styles.pending_payment;
  return (
    <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${s.cls}`}>
      {s.label}
    </span>
  );
}

function getCategoryLabel(pkg: PackageItem): string {
  if (pkg.category === "tarot") return "Tarot";
  if (pkg.category === "thai_astrology") return "โหราศาสตร์ไทย";
  const text = `${pkg.name} ${pkg.description}`.toLowerCase();
  if (text.includes("tarot") || text.includes("ทาโรต์") || text.includes("ไพ่")) {
    return "Tarot";
  }
  return "โหราศาสตร์ไทย";
}

export default function AdminPage() {
  const [pin, setPin] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>("schedule");

  const [allBookings, setAllBookings] = useState<BookingRecord[]>([]);
  const [enrollments, setEnrollments] = useState<CourseEnrollmentRecord[]>([]);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [dateQuickFilter, setDateQuickFilter] = useState<DateQuickFilter>("all");
  const [customDate, setCustomDate] = useState<string>(getLocalDateStr(0));
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");

  // Monthly Calendar states
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [calendarPopupDate, setCalendarPopupDate] = useState<string | null>(null);

  // Quick Daily Break Picker states
  const [breakPickerDate, setBreakPickerDate] = useState<string>(getLocalDateStr(0));
  const [breakDurationMins, setBreakDurationMins] = useState<number>(60);
  const [togglingBreakTime, setTogglingBreakTime] = useState<string | null>(null);

  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [businessHours, setBusinessHours] = useState<BusinessHour[]>([]);
  const [savingHours, setSavingHours] = useState(false);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
  const [blockedSlotsTableMissing, setBlockedSlotsTableMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [editingMeetId, setEditingMeetId] = useState<string | null>(null);
  const [meetUrlDraft, setMeetUrlDraft] = useState<string>("");

  // New package form
  const [pkgName, setPkgName] = useState("");
  const [pkgDesc, setPkgDesc] = useState("");
  const [pkgCategory, setPkgCategory] = useState<PackageCategory>("thai_astrology");
  const [pkgDuration, setPkgDuration] = useState("60");
  const [pkgPrice, setPkgPrice] = useState("999");

  // New blocked date (full day)
  const [blockDate, setBlockDate] = useState("");
  const [blockReason, setBlockReason] = useState("วันหยุดร้าน");

  // New blocked time slot (specific hours on a date)
  const [slotBlockDate, setSlotBlockDate] = useState("");
  const [slotStartTime, setSlotStartTime] = useState("13:00");
  const [slotEndTime, setSlotEndTime] = useState("15:00");
  const [slotReason, setSlotReason] = useState("ปิดรับคิวช่วงเวลานี้");

  const showSuccess = (msg: string) => {
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 4000);
  };

  // Split bookings into Active Schedule vs Closed History
  const activeBookings = useMemo(
    () =>
      allBookings
        .filter((b) =>
          ["awaiting_verification", "confirmed", "pending_payment"].includes(b.status)
        )
        .sort((a, b) =>
          `${a.booking_date} ${a.start_time}`.localeCompare(
            `${b.booking_date} ${b.start_time}`
          )
        ),
    [allBookings]
  );

  const historyBookings = useMemo(
    () =>
      allBookings
        .filter((b) => ["completed", "cancelled", "expired"].includes(b.status))
        .sort((a, b) =>
          `${b.booking_date} ${b.start_time}`.localeCompare(
            `${a.booking_date} ${a.start_time}`
          )
        ),
    [allBookings]
  );

  const filteredActiveBookings = useMemo(() => {
    const today = getLocalDateStr(0);
    const tomorrow = getLocalDateStr(1);

    return activeBookings.filter((b) => {
      if (activeFilter !== "all" && b.status !== activeFilter) return false;
      if (dateQuickFilter === "today" && b.booking_date !== today) return false;
      if (dateQuickFilter === "tomorrow" && b.booking_date !== tomorrow) return false;
      if (dateQuickFilter === "custom" && customDate && b.booking_date !== customDate) {
        return false;
      }
      return true;
    });
  }, [activeBookings, activeFilter, dateQuickFilter, customDate]);

  // Group filtered active bookings by date (chronological order)
  const groupedSchedule = useMemo(() => {
    const map = new Map<string, BookingRecord[]>();
    for (const b of filteredActiveBookings) {
      const list = map.get(b.booking_date) || [];
      list.push(b);
      map.set(b.booking_date, list);
    }
    return Array.from(map.entries()).sort(([d1], [d2]) => d1.localeCompare(d2));
  }, [filteredActiveBookings]);

  const filteredHistoryBookings = useMemo(() => {
    if (historyFilter === "all") return historyBookings;
    return historyBookings.filter((b) => b.status === historyFilter);
  }, [historyBookings, historyFilter]);

  const historyStats = useMemo(() => {
    const completed = historyBookings.filter((b) => b.status === "completed");
    const cancelled = historyBookings.filter((b) => b.status === "cancelled");
    const expired = historyBookings.filter((b) => b.status === "expired");
    const completedRevenue = completed.reduce((sum, b) => sum + Number(b.total_price || 0), 0);
    return {
      completedCount: completed.length,
      cancelledCount: cancelled.length,
      expiredCount: expired.length,
      completedRevenue,
    };
  }, [historyBookings]);

  // Calendar grid cells for selected month
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ dateStr: string; dayNum: number } | null> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const mStr = String(month + 1).padStart(2, "0");
      const dStr = String(day).padStart(2, "0");
      cells.push({ dateStr: `${year}-${mStr}-${dStr}`, dayNum: day });
    }
    return cells;
  }, [calendarMonth]);

  // Bookings indexed by date for calendar & popup
  const bookingsByDate = useMemo(() => {
    const map = new Map<string, BookingRecord[]>();
    for (const b of allBookings) {
      const list = map.get(b.booking_date) || [];
      list.push(b);
      map.set(b.booking_date, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        list.sort((a, b) => a.start_time.localeCompare(b.start_time))
      );
    }
    return map;
  }, [allBookings]);

  // Hourly/30-min slot list for Quick Daily Break Picker
  const breakPickerSlots = useMemo(() => {
    if (!breakPickerDate) return [];
    const [y, m, d] = breakPickerDate.split("-").map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    const hours = businessHours.find((h) => h.day_of_week === dow);
    if (hours && !hours.is_open) return [];

    const openMin = hours ? timeToMinutes(hours.open_time) : 10 * 60;
    const closeMin = hours ? timeToMinutes(hours.close_time) : 21 * 60;
    const step = breakDurationMins === 30 ? 30 : 60;

    const dayBlocks = blockedSlots.filter((s) => s.blocked_date === breakPickerDate);
    const result: Array<{
      startTime: string;
      endTime: string;
      blockedRecord: BlockedSlot | undefined;
    }> = [];

    for (let start = openMin; start + breakDurationMins <= closeMin; start += step) {
      const end = start + breakDurationMins;
      const startTime = minutesToTime(start);
      const endTime = minutesToTime(end);
      const blockedRecord = dayBlocks.find((bs) => {
        const bsStart = timeToMinutes(bs.start_time);
        const bsEnd = timeToMinutes(bs.end_time);
        return start < bsEnd && end > bsStart;
      });
      result.push({ startTime, endTime, blockedRecord });
    }
    return result;
  }, [breakPickerDate, breakDurationMins, businessHours, blockedSlots]);

  // Check existing HttpOnly session cookie on mount
  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch("/api/admin/auth");
        const data = await res.json();
        if (active && data.authenticated) {
          setAuthenticated(true);
        }
      } catch {
        // ignore
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    checkSession();
    return () => {
      active = false;
    };
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setActionError(null);
    try {
      const [bRes, eRes, pRes, hRes, dRes, sRes] = await Promise.all([
        fetch("/api/admin/bookings?status=all"),
        fetch("/api/admin/enrollments"),
        fetch("/api/admin/packages"),
        fetch("/api/admin/business-hours"),
        fetch("/api/admin/blocked-dates"),
        fetch("/api/admin/blocked-slots"),
      ]);

      if (
        bRes.status === 401 ||
        eRes.status === 401 ||
        pRes.status === 401 ||
        hRes.status === 401 ||
        dRes.status === 401 ||
        sRes.status === 401
      ) {
        setAuthenticated(false);
        setAuthError("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return false;
      }

      const [bData, eData, pData, hData, dData, sData] = await Promise.all([
        bRes.json(),
        eRes.json(),
        pRes.json(),
        hRes.json(),
        dRes.json(),
        sRes.json(),
      ]);
      setAllBookings(bData.bookings || []);
      setEnrollments(eData.enrollments || []);
      setPackages(pData.packages || []);
      setBusinessHours(hData.businessHours || []);
      setBlockedDates(dData.blockedDates || []);
      setBlockedSlots(sData.blockedSlots || []);
      setBlockedSlotsTableMissing(Boolean(sData.tableMissing));
      return true;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated) {
      fetchAll();
    }
  }, [authenticated, fetchAll]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.message || "รหัส PIN ไม่ถูกต้อง");
        return;
      }
      setPin("");
      setAuthenticated(true);
    } catch {
      setAuthError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setAllBookings([]);
    setEnrollments([]);
    setPackages([]);
    setBusinessHours([]);
    setBlockedDates([]);
    setBlockedSlots([]);
  };

  const handleUpdateEnrollment = async (
    e: CourseEnrollmentRecord,
    status: "confirmed" | "cancelled"
  ) => {
    const label =
      status === "confirmed"
        ? `ยืนยันสิทธิ์สมัครเรียน + แจ้ง LINE ให้ ${e.customer_name} เข้าไปลงเวลาเรียน`
        : `ยกเลิกการสมัครเรียนของ ${e.customer_name}`;
    if (!window.confirm(`ต้องการ${label} (${e.enrollment_code}) ใช่หรือไม่?`)) return;

    setActionId(e.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/enrollments/${e.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        setActionError("ไม่สามารถอัปเดตสถานะการสมัครเรียนได้");
        return;
      }
      showSuccess(
        status === "confirmed"
          ? `ยืนยันสิทธิ์ ${e.enrollment_code} และส่ง LINE แจ้งผู้เรียนแล้ว`
          : `ยกเลิก ${e.enrollment_code} เรียบร้อยแล้ว`
      );
      await fetchAll();
    } finally {
      setActionId(null);
    }
  };

  const handleToggleQuickBreak = async (
    startTime: string,
    endTime: string,
    existingBlock?: BlockedSlot
  ) => {
    setTogglingBreakTime(startTime);
    setActionError(null);
    try {
      if (existingBlock) {
        const res = await fetch(`/api/admin/blocked-slots?id=${existingBlock.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          setActionError("ไม่สามารถยกเลิกเวลาพักคิวได้");
          return;
        }
        showSuccess(`เปิดรับคิวเวลา ${startTime} น. กลับมาแล้ว`);
      } else {
        const res = await fetch("/api/admin/blocked-slots", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            blocked_date: breakPickerDate,
            start_time: startTime,
            end_time: endTime,
            reason: "พักคิว",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setActionError(data.message || "ไม่สามารถตั้งเวลาพักคิวได้");
          return;
        }
        showSuccess(`ตั้งพักคิววันที่ ${breakPickerDate} เวลา ${startTime}-${endTime} น. แล้ว`);
      }
      await fetchAll();
    } finally {
      setTogglingBreakTime(null);
    }
  };

  const handleUpdateBooking = async (
    b: BookingRecord,
    status: "confirmed" | "completed" | "cancelled"
  ) => {
    const confirmCopy =
      status === "confirmed"
        ? `ต้องการยืนยันคิว + สร้างห้อง Google Meet และแจ้ง LINE ลูกค้าสำหรับ ${b.booking_code} (${b.customer_name}) ใช่หรือไม่?`
        : status === "completed"
        ? `ยืนยันปิดคิว (ดูดวงเสร็จสิ้น) สำหรับ ${b.booking_code} (${b.customer_name}) และย้ายไปหน้าประวัติใช่หรือไม่?`
        : `ต้องการยกเลิกคิวและแจ้งลูกค้าสำหรับ ${b.booking_code} (${b.customer_name}) ใช่หรือไม่?`;

    if (!window.confirm(confirmCopy)) {
      return;
    }

    setActionId(b.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/bookings/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "ไม่สามารถอัปเดตสถานะคิวได้");
        return;
      }
      showSuccess(
        status === "confirmed"
          ? data.meetCreated
            ? `ยืนยันคิว ${b.booking_code} + สร้างห้อง Google Meet อัตโนมัติเรียบร้อยแล้ว`
            : `ยืนยันคิว ${b.booking_code} เรียบร้อยแล้ว`
          : status === "completed"
          ? `ปิดคิว ${b.booking_code} (ดูดวงเสร็จสิ้น) และย้ายไปแท็บประวัติแล้ว`
          : `ยกเลิกคิว ${b.booking_code} และย้ายไปแท็บประวัติแล้ว`
      );
      await fetchAll();
    } finally {
      setActionId(null);
    }
  };

  const handleSaveMeetingUrl = async (bookingId: string) => {
    setActionId(bookingId);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meeting_url: meetUrlDraft }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "ไม่สามารถบันทึกลิงก์ห้องประชุมได้");
        return;
      }
      setEditingMeetId(null);
      setMeetUrlDraft("");
      showSuccess("บันทึกลิงก์ห้องดูดวงเรียบร้อยแล้ว");
      await fetchAll();
    } finally {
      setActionId(null);
    }
  };

  const handleAddPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgName) return;
    setActionError(null);
    const res = await fetch("/api/admin/packages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: pkgName,
        description: pkgDesc,
        category: pkgCategory,
        duration_minutes: Number(pkgDuration),
        price: Number(pkgPrice),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setActionError(data.message || "ไม่สามารถเพิ่มแพ็กเกจได้");
      return;
    }
    setPkgName("");
    setPkgDesc("");
    showSuccess("เพิ่มแพ็กเกจใหม่เรียบร้อยแล้ว");
    await fetchAll();
  };

  const handleTogglePackage = async (pkg: PackageItem) => {
    setActionError(null);
    const res = await fetch("/api/admin/packages", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: pkg.id, is_active: !pkg.is_active }),
    });
    if (!res.ok) {
      setActionError("ไม่สามารถอัปเดตสถานะแพ็กเกจได้");
      return;
    }
    await fetchAll();
  };

  const handleSwitchPackageCategory = async (pkg: PackageItem) => {
    setActionError(null);
    const current: PackageCategory =
      getCategoryLabel(pkg) === "Tarot" ? "tarot" : "thai_astrology";
    const next: PackageCategory = current === "tarot" ? "thai_astrology" : "tarot";
    const res = await fetch("/api/admin/packages", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: pkg.id, category: next }),
    });
    if (!res.ok) {
      setActionError("ไม่สามารถเปลี่ยนหมวดหมู่ได้ (กรุณารันคำสั่งเพิ่มคอลัมน์ category ใน Supabase ก่อน)");
      return;
    }
    showSuccess(`ย้าย "${pkg.name}" ไปหมวด ${next === "tarot" ? "Tarot" : "โหราศาสตร์ไทย"} แล้ว`);
    await fetchAll();
  };

  const updateHourRow = (dayOfWeek: number, patch: Partial<BusinessHour>) => {
    setBusinessHours((prev) =>
      prev.map((h) => (h.day_of_week === dayOfWeek ? { ...h, ...patch } : h))
    );
  };

  const handleSaveBusinessHours = async () => {
    setSavingHours(true);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/business-hours", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hours: businessHours }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "ไม่สามารถบันทึกเวลาเปิด–ปิดร้านได้");
        return;
      }
      setBusinessHours(data.businessHours || businessHours);
      showSuccess("บันทึกเวลาเปิด–ปิดร้านเรียบร้อยแล้ว");
    } finally {
      setSavingHours(false);
    }
  };

  const handleAddBlockedDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockDate) return;
    setActionError(null);
    const res = await fetch("/api/admin/blocked-dates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blocked_date: blockDate, reason: blockReason }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setActionError(data.message || "ไม่สามารถเพิ่มวันหยุดได้");
      return;
    }
    setBlockDate("");
    showSuccess("เพิ่มวันหยุดร้านเรียบร้อยแล้ว");
    await fetchAll();
  };

  const handleDeleteBlockedDate = async (id: string) => {
    setActionError(null);
    const res = await fetch(`/api/admin/blocked-dates?id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setActionError("ไม่สามารถลบวันหยุดได้");
      return;
    }
    await fetchAll();
  };

  const handleAddBlockedSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotBlockDate) return;
    setActionError(null);
    const res = await fetch("/api/admin/blocked-slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        blocked_date: slotBlockDate,
        start_time: slotStartTime,
        end_time: slotEndTime,
        reason: slotReason,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setActionError(data.message || "ไม่สามารถปิดช่วงเวลานี้ได้");
      return;
    }
    setSlotBlockDate("");
    showSuccess("ปิดรับคิวช่วงเวลาที่เลือกเรียบร้อยแล้ว");
    await fetchAll();
  };

  const handleDeleteBlockedSlot = async (id: string) => {
    setActionError(null);
    const res = await fetch(`/api/admin/blocked-slots?id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setActionError("ไม่สามารถลบช่วงเวลาที่ปิดไว้ได้");
      return;
    }
    await fetchAll();
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#080B09]">
        <Loader2 className="w-7 h-7 animate-spin text-[#6F9E7B]" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#080B09] p-4">
        <form
          onSubmit={handleLogin}
          className="ornate-frame w-full max-w-sm bg-[#121714] rounded-3xl p-6 shadow-2xl space-y-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#1A2F22] border border-[#4A6F55] text-[#D9C28C] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="text-center">
            <h1 className="text-lg font-bold text-[#F3F6F4]">ระบบจัดการคิว (Admin)</h1>
            <p className="text-xs text-[#8CA394] mt-1">
              {process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา"}
            </p>
          </div>

          {authError && (
            <p className="text-xs text-rose-200 bg-rose-950/70 border border-rose-800/70 rounded-xl p-2.5 text-center">
              {authError}
            </p>
          )}

          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="กรอกรหัส PIN แอดมิน"
            autoComplete="current-password"
            className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-4 py-3 text-sm text-white text-center tracking-widest placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
          />

          <button
            type="submit"
            disabled={loading || !pin}
            className="w-full py-3 rounded-xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#24332A] text-white font-bold text-sm transition-colors"
          >
            {loading ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบหลังบ้าน"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080B09] text-[#F3F6F4]">
      <header className="bg-gradient-to-r from-[#0C130F] via-[#132219] to-[#203628] border-b border-[#2D4636] text-white px-6 py-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#F3F6F4]">
            หลังบ้านจัดการคิว — {process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา"}
          </h1>
          <p className="text-xs text-[#9BB4A3]">
            ตารางคิวเรียงตามวันเวลา • สร้าง Google Meet อัตโนมัติ • แยกประวัติคิวที่ปิดแล้ว
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchAll()}
            className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-2 rounded-xl text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            รีเฟรช
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/50 text-rose-200 px-3 py-2 rounded-xl text-xs font-semibold"
          >
            <LogOut className="w-3.5 h-3.5" />
            ออก
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        {actionError && (
          <div className="bg-rose-950/70 border border-rose-800/70 text-rose-200 rounded-2xl p-3.5 text-xs font-medium">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div className="bg-emerald-950/80 border border-emerald-700/60 text-emerald-200 rounded-2xl p-3.5 text-xs font-medium">
            {actionSuccess}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#1E2B23] pb-3">
          {[
            {
              id: "schedule",
              label: `ตารางคิวตามวัน (${activeBookings.length})`,
              icon: Calendar,
            },
            {
              id: "calendar",
              label: "ปฏิทินรายเดือน",
              icon: CalendarDays,
            },
            {
              id: "enrollments",
              label: `สมัครคอร์สเรียน (${enrollments.filter((e) => e.status === "awaiting_verification").length}/${enrollments.length})`,
              icon: GraduationCap,
            },
            {
              id: "history",
              label: `ประวัติคิว (${historyBookings.length})`,
              icon: History,
            },
            { id: "packages", label: `แพ็กเกจ (${packages.length})`, icon: Package },
            { id: "hours", label: "เวลาเปิด–ปิดร้าน", icon: Clock },
            {
              id: "blocked",
              label: `วันหยุด & พักคิว (${blockedDates.length + blockedSlots.length})`,
              icon: CalendarOff,
            },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as AdminTab)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                  tab === t.id
                    ? "bg-[#4A6F55] text-white border border-[#78A685]/60"
                    : "bg-[#121714] border border-[#24332A] text-[#9BB2A3] hover:bg-[#18221C]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: DAILY SCHEDULE (ACTIVE BOOKINGS GROUPED BY DATE & SORTED BY TIME) */}
        {tab === "schedule" && (
          <div className="space-y-5">
            {/* Filter Controls */}
            <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 space-y-3">
              {/* Date Quick Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#8CA394] mr-1">เลือกวัน:</span>
                {[
                  { v: "all", l: "ทุกวันที่มีคิว" },
                  { v: "today", l: "วันนี้" },
                  { v: "tomorrow", l: "พรุ่งนี้" },
                  { v: "custom", l: "เลือกวันที่เอง" },
                ].map((df) => (
                  <button
                    key={df.v}
                    type="button"
                    onClick={() => setDateQuickFilter(df.v as DateQuickFilter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      dateQuickFilter === df.v
                        ? "bg-[#4A6F55] text-white"
                        : "bg-[#0B0F0D] border border-[#24332A] text-[#9BB2A3] hover:border-[#4A6F55]"
                    }`}
                  >
                    {df.l}
                  </button>
                ))}
                {dateQuickFilter === "custom" && (
                  <input
                    type="date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className="rounded-lg bg-[#0B0F0D] border border-[#3B5B46] px-2.5 py-1 text-xs text-white outline-none"
                  />
                )}
              </div>

              {/* Active Status Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#8CA394] mr-1">สถานะ:</span>
                {[
                  { v: "all", l: `ทั้งหมด (${activeBookings.length})` },
                  {
                    v: "awaiting_verification",
                    l: `รอตรวจสลิป (${activeBookings.filter((b) => b.status === "awaiting_verification").length})`,
                  },
                  {
                    v: "confirmed",
                    l: `ยืนยันแล้ว (${activeBookings.filter((b) => b.status === "confirmed").length})`,
                  },
                  {
                    v: "pending_payment",
                    l: `รอชำระเงิน (${activeBookings.filter((b) => b.status === "pending_payment").length})`,
                  },
                ].map((f) => (
                  <button
                    key={f.v}
                    type="button"
                    onClick={() => setActiveFilter(f.v as ActiveFilter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      activeFilter === f.v
                        ? "bg-[#D9C28C] text-[#0B0E0C]"
                        : "bg-[#0B0F0D] border border-[#24332A] text-[#9BB2A3] hover:border-[#4A6F55]"
                    }`}
                  >
                    {f.l}
                  </button>
                ))}
              </div>
            </div>

            {/* Schedule Grouped by Date */}
            {groupedSchedule.length === 0 ? (
              <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-12 text-center space-y-1">
                <Calendar className="w-8 h-8 text-[#3A5344] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#D6E3DA]">ไม่มีคิวค้างในเงื่อนไขนี้</p>
                <p className="text-xs text-[#8CA394]">
                  คิวที่ดูดวงเสร็จสิ้นหรือยกเลิกแล้วจะถูกย้ายไปเก็บในแท็บ &ldquo;ประวัติคิว&rdquo;
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {groupedSchedule.map(([dateStr, dayBookings]) => (
                  <section key={dateStr} className="space-y-3">
                    {/* Date Section Header */}
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-sm font-bold text-[#D9C28C] flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#8BB896]" />
                        <span>{formatThaiDateHeading(dateStr)}</span>
                      </h2>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#16241B] border border-[#2D4837] text-[#A8C9B2]">
                        {dayBookings.length} คิว
                      </span>
                    </div>

                    {/* Chronological Timeline Cards */}
                    <div className="space-y-2.5">
                      {dayBookings.map((b) => (
                        <div
                          key={b.id}
                          className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 space-y-3"
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                              {/* Time Column */}
                              <div className="shrink-0 w-24 rounded-xl bg-[#0B120E] border border-[#2A4033] px-2.5 py-2 text-center">
                                <div className="font-mono text-sm font-bold text-[#9DD1AB]">
                                  {b.start_time.slice(0, 5)}
                                </div>
                                <div className="text-[10px] text-[#7D9586]">
                                  ถึง {b.end_time.slice(0, 5)} น.
                                </div>
                              </div>

                              {/* Booking Info */}
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-xs font-bold text-[#D9C28C]">
                                    {b.booking_code}
                                  </span>
                                  <AdminStatusBadge status={b.status} />
                                  {b.meeting_url && (
                                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#192D21] border border-[#3B5E49] text-[#9DD1AB] font-semibold">
                                      <Video className="w-3 h-3" /> มีห้อง Meet
                                    </span>
                                  )}
                                </div>
                                <p className="font-bold text-sm text-[#F3F6F4]">
                                  {b.packages?.name ||
                                    (b.course_enrollments?.courses?.title
                                      ? `คอร์สเรียน: ${b.course_enrollments.courses.title}${
                                          b.session_number
                                            ? ` (ครั้งที่ ${b.session_number}/${b.course_enrollments.sessions_total})`
                                            : ""
                                        }`
                                      : "แพ็กเกจดูดวง")}{" "}
                                  —{" "}
                                  <span className="text-[#D9C28C]">
                                    {b.payment_method === "course_enrollment"
                                      ? "ชำระผ่านคอร์สแล้ว"
                                      : `฿${Number(b.total_price).toLocaleString("th-TH")}`}
                                  </span>
                                </p>
                                <p className="text-xs text-[#9BB2A3]">
                                  ผู้จอง: <strong className="text-white">{b.customer_name}</strong> ({b.customer_phone})
                                </p>
                                {b.customer_note && (
                                  <p className="text-xs text-[#8FA697] bg-[#0B0F0D] border border-[#1E2C23] rounded-lg px-2.5 py-1.5 mt-1">
                                    หมายเหตุ: {b.customer_note}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {b.slip_url && (
                                <a
                                  href={b.slip_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1A261E] border border-[#314A3A] text-[#CFE4D5] text-xs font-semibold hover:bg-[#233429]"
                                >
                                  ดูสลิป <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {b.meeting_url && (
                                <a
                                  href={b.meeting_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#203829] border border-[#4A7559] text-[#D9F0E0] text-xs font-semibold hover:bg-[#2A4936]"
                                >
                                  <Video className="w-3.5 h-3.5 text-[#D9C28C]" />
                                  เข้าห้อง Meet
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (editingMeetId === b.id) {
                                    setEditingMeetId(null);
                                  } else {
                                    setEditingMeetId(b.id);
                                    setMeetUrlDraft(b.meeting_url || "");
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#141D18] border border-[#2C4034] text-[#B8CBBF] text-xs font-semibold hover:bg-[#1C2922]"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                                {b.meeting_url ? "แก้ลิงก์" : "ใส่ลิงก์ Meet"}
                              </button>

                              {b.status !== "confirmed" && (
                                <button
                                  type="button"
                                  disabled={actionId === b.id}
                                  onClick={() => handleUpdateBooking(b, "confirmed")}
                                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold"
                                >
                                  {actionId === b.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  ยืนยันคิว (แจ้ง LINE)
                                </button>
                              )}

                              {b.status === "confirmed" && (
                                <button
                                  type="button"
                                  disabled={actionId === b.id}
                                  onClick={() => handleUpdateBooking(b, "completed")}
                                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold"
                                >
                                  {actionId === b.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                  จบคิว (Completed)
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={actionId === b.id}
                                onClick={() => handleUpdateBooking(b, "cancelled")}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/50 text-rose-200 text-xs font-semibold"
                              >
                                <X className="w-3.5 h-3.5" />
                                ยกเลิก
                              </button>
                            </div>
                          </div>

                          {/* Emergency Manual Meeting URL Editor */}
                          {editingMeetId === b.id && (
                            <div className="pt-3 border-t border-[#1E2C23] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <input
                                type="url"
                                value={meetUrlDraft}
                                onChange={(e) => setMeetUrlDraft(e.target.value)}
                                placeholder="วางลิงก์ https://meet.google.com/xxx-xxxx-xxx หรือลิงก์ LINE Meeting"
                                className="flex-1 rounded-xl bg-[#0B0F0D] border border-[#2F4638] px-3 py-2 text-xs text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
                              />
                              <div className="flex items-center gap-2 shrink-0">
                                <a
                                  href="https://meet.google.com/new"
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-3 py-2 rounded-xl bg-[#1A261E] border border-[#314A3A] text-[#D9C28C] text-xs font-semibold hover:bg-[#233429]"
                                >
                                  + สร้างห้อง Meet
                                </a>
                                <button
                                  type="button"
                                  disabled={actionId === b.id}
                                  onClick={() => handleSaveMeetingUrl(b.id)}
                                  className="px-3.5 py-2 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold"
                                >
                                  บันทึกลิงก์
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: MONTHLY DASHBOARD CALENDAR */}
        {tab === "calendar" && (
          <div className="space-y-4">
            <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#F3F6F4] flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-[#D9C28C]" />
                  <span>
                    {calendarMonth.toLocaleDateString("th-TH", {
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                </h2>
                <p className="text-xs text-[#8CA394] mt-0.5">
                  กดที่วันที่ในปฏิทินเพื่อดูรายละเอียดช่วงเวลาและคิวทั้งหมดของวันนั้น
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                    )
                  }
                  className="p-2 rounded-xl bg-[#0B0F0D] border border-[#2A3D31] text-[#CFE0D4] hover:border-[#6F9E7B]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#1A2D21] border border-[#3B5B46] text-xs font-bold text-[#D9C28C]"
                >
                  เดือนนี้
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                    )
                  }
                  className="p-2 rounded-xl bg-[#0B0F0D] border border-[#2A3D31] text-[#CFE0D4] hover:border-[#6F9E7B]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 7-Column Calendar Grid */}
            <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-3 sm:p-4">
              <div className="grid grid-cols-7 gap-1.5 mb-2 text-center">
                {["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."].map((d) => (
                  <div key={d} className="text-[11px] font-bold text-[#8CA394] py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty-${idx}`} className="min-h-[76px] sm:min-h-[92px]" />;
                  }
                  const dayBookings = (bookingsByDate.get(cell.dateStr) || []).filter(
                    (b) => b.status !== "expired" && b.status !== "cancelled"
                  );
                  const pendingCount = dayBookings.filter(
                    (b) => b.status === "awaiting_verification" || b.status === "pending_payment"
                  ).length;
                  const confirmedCount = dayBookings.filter((b) => b.status === "confirmed").length;
                  const completedCount = dayBookings.filter((b) => b.status === "completed").length;
                  const isBlockedDay = blockedDates.some((d) => d.blocked_date === cell.dateStr);
                  const dayBreaksCount = blockedSlots.filter(
                    (s) => s.blocked_date === cell.dateStr
                  ).length;
                  const isToday = cell.dateStr === getLocalDateStr(0);

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => setCalendarPopupDate(cell.dateStr)}
                      className={`min-h-[76px] sm:min-h-[92px] rounded-xl border p-1.5 sm:p-2 text-left flex flex-col justify-between transition-all hover:border-[#6F9E7B] ${
                        isToday
                          ? "bg-[#17281E] border-[#6F9E7B] ring-1 ring-[#6F9E7B]/50"
                          : isBlockedDay
                          ? "bg-rose-950/25 border-rose-900/50"
                          : "bg-[#0B0F0D] border-[#213026]"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs font-bold ${
                            isToday ? "text-[#D9C28C]" : "text-[#E3ECE6]"
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayBookings.length > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#284231] text-[#D9C28C]">
                            {dayBookings.length}
                          </span>
                        )}
                      </div>

                      <div className="space-y-0.5 w-full mt-1">
                        {confirmedCount > 0 && (
                          <div className="text-[9px] sm:text-[10px] truncate px-1 rounded bg-emerald-950/90 text-emerald-300 font-medium">
                            ยืนยัน {confirmedCount}
                          </div>
                        )}
                        {pendingCount > 0 && (
                          <div className="text-[9px] sm:text-[10px] truncate px-1 rounded bg-amber-950/90 text-amber-300 font-medium">
                            รอตรวจ {pendingCount}
                          </div>
                        )}
                        {completedCount > 0 && (
                          <div className="text-[9px] sm:text-[10px] truncate px-1 rounded bg-sky-950/90 text-sky-300 font-medium">
                            เสร็จ {completedCount}
                          </div>
                        )}
                        {isBlockedDay && (
                          <div className="text-[9px] truncate px-1 rounded bg-rose-950 text-rose-300 font-medium">
                            วันหยุด
                          </div>
                        )}
                        {!isBlockedDay && dayBreaksCount > 0 && (
                          <div className="text-[9px] truncate px-1 rounded bg-zinc-800 text-zinc-300">
                            พัก {dayBreaksCount} ช่วง
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB: COURSE ENROLLMENTS */}
        {tab === "enrollments" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#F3F6F4] flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-[#D9C28C]" /> รายการสมัครคอร์สเรียนพยากรณ์
              </h2>
              <p className="text-xs text-[#8CA394] mt-0.5">
                ตรวจสอบสลิปและกดยืนยันสิทธิ์ ระบบจะส่ง LINE แจ้งผู้เรียนให้เข้ามาเลือกวันและเวลาเรียนตามจำนวนครั้งของหลักสูตร
              </p>
            </div>

            {enrollments.length === 0 ? (
              <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-10 text-center text-sm text-[#8CA394]">
                ยังไม่มีรายการสมัครคอร์สเรียน
              </div>
            ) : (
              <div className="grid gap-3">
                {enrollments.map((enr) => {
                  const remaining = Math.max(0, enr.sessions_total - enr.sessions_used);
                  return (
                    <div
                      key={enr.id}
                      className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-[#D9C28C]">
                            {enr.enrollment_code}
                          </span>
                          <span
                            className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${
                              enr.status === "confirmed"
                                ? "bg-emerald-950/80 text-emerald-300 border-emerald-700/60"
                                : enr.status === "completed"
                                ? "bg-sky-950/80 text-sky-300 border-sky-700/60"
                                : enr.status === "cancelled"
                                ? "bg-rose-950/70 text-rose-300 border-rose-800/60"
                                : "bg-amber-950/70 text-amber-300 border-amber-700/60"
                            }`}
                          >
                            {enr.status === "confirmed"
                              ? "ยืนยันสิทธิ์แล้ว"
                              : enr.status === "completed"
                              ? "เรียนครบแล้ว"
                              : enr.status === "cancelled"
                              ? "ยกเลิกแล้ว"
                              : "รอตรวจสลิป"}
                          </span>
                        </div>
                        <p className="font-bold text-sm text-[#F3F6F4]">
                          {enr.courses?.title || "คอร์สเรียนพยากรณ์"} —{" "}
                          <span className="text-[#D9C28C]">
                            ฿{Number(enr.total_price).toLocaleString("th-TH")}
                          </span>
                        </p>
                        <p className="text-xs text-[#9BB2A3]">
                          ผู้เรียน: <strong className="text-white">{enr.customer_name}</strong> ({enr.customer_phone})
                          {" • "}สิทธิ์เรียน: <strong className="text-[#9DD1AB]">เหลือ {remaining}/{enr.sessions_total} ครั้ง</strong> ({enr.minutes_per_session} นาที/ครั้ง)
                        </p>
                        {enr.customer_note && (
                          <p className="text-xs text-[#8FA697]">หมายเหตุ: {enr.customer_note}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {enr.slip_url && (
                          <a
                            href={enr.slip_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1A261E] border border-[#314A3A] text-[#CFE4D5] text-xs font-semibold hover:bg-[#233429]"
                          >
                            ดูสลิป <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {enr.status === "awaiting_verification" && (
                          <button
                            type="button"
                            disabled={actionId === enr.id}
                            onClick={() => handleUpdateEnrollment(enr, "confirmed")}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold"
                          >
                            {actionId === enr.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            ยืนยันสิทธิ์เรียน (แจ้ง LINE)
                          </button>
                        )}
                        {enr.status !== "cancelled" && enr.status !== "completed" && (
                          <button
                            type="button"
                            disabled={actionId === enr.id}
                            onClick={() => handleUpdateEnrollment(enr, "cancelled")}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/50 text-rose-200 text-xs font-semibold"
                          >
                            <X className="w-3.5 h-3.5" />
                            ยกเลิก
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: HISTORY (COMPLETED / CANCELLED / EXPIRED SEPARATED BY CATEGORY) */}
        {tab === "history" && (
          <div className="space-y-4">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-[#121714] rounded-2xl border border-sky-900/60 p-4">
                <div className="text-xs text-sky-300 font-semibold">ดูดวงเสร็จสิ้น (Completed)</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-2xl font-bold text-white">{historyStats.completedCount} คิว</span>
                  <span className="text-sm font-bold text-[#D9C28C]">
                    ฿{historyStats.completedRevenue.toLocaleString("th-TH")}
                  </span>
                </div>
              </div>
              <div className="bg-[#121714] rounded-2xl border border-rose-900/60 p-4">
                <div className="text-xs text-rose-300 font-semibold">ยกเลิกแล้ว (Cancelled)</div>
                <div className="mt-1 text-2xl font-bold text-white">
                  {historyStats.cancelledCount} คิว
                </div>
              </div>
              <div className="bg-[#121714] rounded-2xl border border-zinc-800 p-4">
                <div className="text-xs text-zinc-400 font-semibold">หมดเวลาชำระ (Expired)</div>
                <div className="mt-1 text-2xl font-bold text-zinc-300">
                  {historyStats.expiredCount} คิว
                </div>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {[
                { v: "all", l: `ทั้งหมด (${historyBookings.length})` },
                { v: "completed", l: `ดูดวงเสร็จสิ้น (${historyStats.completedCount})` },
                { v: "cancelled", l: `ยกเลิกแล้ว (${historyStats.cancelledCount})` },
                { v: "expired", l: `หมดเวลาชำระ (${historyStats.expiredCount})` },
              ].map((f) => (
                <button
                  key={f.v}
                  type="button"
                  onClick={() => setHistoryFilter(f.v as HistoryFilter)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    historyFilter === f.v
                      ? "bg-[#D9C28C] text-[#0B0E0C]"
                      : "bg-[#121714] border border-[#24332A] text-[#9BB2A3] hover:border-[#4A6F55]"
                  }`}
                >
                  {f.l}
                </button>
              ))}
            </div>

            {/* History List */}
            {filteredHistoryBookings.length === 0 ? (
              <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-10 text-center text-sm text-[#8CA394]">
                ยังไม่มีประวัติในหมวดนี้
              </div>
            ) : (
              <div className="grid gap-3">
                {filteredHistoryBookings.map((b) => (
                  <div
                    key={b.id}
                    className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[#D9C28C]">
                          {b.booking_code}
                        </span>
                        <AdminStatusBadge status={b.status} />
                      </div>
                      <p className="font-bold text-sm text-[#F3F6F4]">
                        {b.packages?.name ||
                          (b.course_enrollments?.courses?.title
                            ? `คอร์สเรียน: ${b.course_enrollments.courses.title}${
                                b.session_number
                                  ? ` (ครั้งที่ ${b.session_number}/${b.course_enrollments.sessions_total})`
                                  : ""
                              }`
                            : "แพ็กเกจดูดวง")}{" "}
                        —{" "}
                        <span className="text-[#D9C28C]">
                          {b.payment_method === "course_enrollment"
                            ? "ชำระผ่านคอร์สแล้ว"
                            : `฿${Number(b.total_price).toLocaleString("th-TH")}`}
                        </span>
                      </p>
                      <p className="text-xs text-[#A7BDB0]">
                        {formatThaiDateHeading(b.booking_date)} • เวลา{" "}
                        <strong className="text-[#9DC5A7]">
                          {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)} น.
                        </strong>
                      </p>
                      <p className="text-xs text-[#8FA697]">
                        ผู้จอง: {b.customer_name} ({b.customer_phone})
                        {b.customer_note ? ` • หมายเหตุ: ${b.customer_note}` : ""}
                      </p>
                    </div>

                    {b.slip_url && (
                      <a
                        href={b.slip_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1A261E] border border-[#314A3A] text-[#CFE4D5] text-xs font-semibold hover:bg-[#233429] shrink-0 w-fit"
                      >
                        ดูสลิป <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PACKAGES */}
        {tab === "packages" && (
          <div className="grid md:grid-cols-2 gap-6">
            <form
              onSubmit={handleAddPackage}
              className="bg-[#121714] rounded-2xl border border-[#24332A] p-5 space-y-3 h-fit"
            >
              <h2 className="font-bold text-sm text-[#F3F6F4] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#8BB896]" /> เพิ่มแพ็กเกจใหม่
              </h2>
              <div>
                <label className="text-xs text-[#8CA394] block mb-1">หมวดหมู่ศาสตร์</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPkgCategory("thai_astrology")}
                    className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                      pkgCategory === "thai_astrology"
                        ? "bg-[#3C5E46] border-[#78A685] text-white"
                        : "bg-[#0B0F0D] border-[#26382D] text-[#8CA394]"
                    }`}
                  >
                    โหราศาสตร์ไทย
                  </button>
                  <button
                    type="button"
                    onClick={() => setPkgCategory("tarot")}
                    className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                      pkgCategory === "tarot"
                        ? "bg-[#3C5E46] border-[#78A685] text-white"
                        : "bg-[#0B0F0D] border-[#26382D] text-[#8CA394]"
                    }`}
                  >
                    Tarot (ไพ่ทาโรต์)
                  </button>
                </div>
              </div>
              <input
                type="text"
                required
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                placeholder="ชื่อแพ็กเกจ"
                className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
              />
              <textarea
                rows={2}
                value={pkgDesc}
                onChange={(e) => setPkgDesc(e.target.value)}
                placeholder="รายละเอียดแพ็กเกจ"
                className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#8CA394]">ระยะเวลา (นาที)</label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    value={pkgDuration}
                    onChange={(e) => setPkgDuration(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white outline-none focus:border-[#6F9E7B]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#8CA394]">ราคา (บาท)</label>
                  <input
                    type="number"
                    min={0}
                    value={pkgPrice}
                    onChange={(e) => setPkgPrice(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white outline-none focus:border-[#6F9E7B]"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold transition-colors"
              >
                บันทึกแพ็กเกจ
              </button>
            </form>

            <div className="space-y-3">
              {packages.map((p) => (
                <div
                  key={p.id}
                  className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-[#F3F6F4] flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-[#8BB896]" />
                        {p.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSwitchPackageCategory(p)}
                        title="คลิกเพื่อสลับหมวดหมู่ โหราศาสตร์ไทย / Tarot"
                        className="text-[10px] px-2 py-0.5 rounded-md bg-[#1B2B21] hover:bg-[#284231] border border-[#34523E] text-[#D9C28C] font-semibold transition-colors"
                      >
                        {getCategoryLabel(p)} ⇄
                      </button>
                    </div>
                    <p className="text-xs text-[#8FA697] mt-1">
                      {p.duration_minutes} นาที • ฿{Number(p.price).toLocaleString("th-TH")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTogglePackage(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 border ${
                      p.is_active
                        ? "bg-emerald-950/80 border-emerald-700/60 text-emerald-300"
                        : "bg-zinc-900 border-zinc-700 text-zinc-400"
                    }`}
                  >
                    {p.is_active ? "เปิดใช้งาน" : "ปิดชั่วคราว"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BUSINESS HOURS */}
        {tab === "hours" && (
          <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm text-[#F3F6F4] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#D9C28C]" /> ตั้งค่าเวลาเปิด–ปิดร้านรายสัปดาห์
                </h2>
                <p className="text-xs text-[#8CA394] mt-0.5">
                  กำหนดเวลาเปิดรับคิวและระยะห่างแต่ละรอบในแต่ละวัน
                </p>
              </div>
              <button
                type="button"
                disabled={savingHours}
                onClick={handleSaveBusinessHours}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#24332A] text-white text-xs font-bold shrink-0"
              >
                {savingHours ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                บันทึกเวลาทำการทั้งหมด
              </button>
            </div>

            <div className="divide-y divide-[#1E2B23]">
              {businessHours.map((h) => (
                <div
                  key={h.day_of_week}
                  className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-[160px]">
                    <button
                      type="button"
                      onClick={() => updateHourRow(h.day_of_week, { is_open: !h.is_open })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                        h.is_open
                          ? "bg-emerald-950/80 border-emerald-700/60 text-emerald-300"
                          : "bg-zinc-900 border-zinc-700 text-zinc-400"
                      }`}
                    >
                      {h.is_open ? "เปิดรับคิว" : "ปิดทำการ"}
                    </button>
                    <span className="font-bold text-sm text-[#F3F6F4]">
                      {THAI_DAYS[h.day_of_week]}
                    </span>
                  </div>

                  <div
                    className={`flex flex-wrap items-center gap-2.5 ${
                      !h.is_open ? "opacity-40 pointer-events-none" : ""
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[#8CA394]">เปิด</span>
                      <input
                        type="time"
                        value={h.open_time.slice(0, 5)}
                        onChange={(e) =>
                          updateHourRow(h.day_of_week, { open_time: e.target.value })
                        }
                        className="rounded-lg bg-[#0B0F0D] border border-[#2A3D31] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#6F9E7B]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[#8CA394]">ปิด</span>
                      <input
                        type="time"
                        value={h.close_time.slice(0, 5)}
                        onChange={(e) =>
                          updateHourRow(h.day_of_week, { close_time: e.target.value })
                        }
                        className="rounded-lg bg-[#0B0F0D] border border-[#2A3D31] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#6F9E7B]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[#8CA394]">รอบคิวทุกๆ</span>
                      <select
                        value={h.slot_interval_minutes}
                        onChange={(e) =>
                          updateHourRow(h.day_of_week, {
                            slot_interval_minutes: Number(e.target.value),
                          })
                        }
                        className="rounded-lg bg-[#0B0F0D] border border-[#2A3D31] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#6F9E7B]"
                      >
                        {[15, 30, 45, 60, 90, 120].map((m) => (
                          <option key={m} value={m}>
                            {m} นาที
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: BLOCKED DATES, QUICK DAILY BREAKS & BLOCKED TIME SLOTS */}
        {tab === "blocked" && (
          <div className="space-y-8">
            {/* Section 0: เลือกเวลาพักคิวของวันนั้น (Quick 1-click Break Picker) */}
            <div className="ornate-frame bg-[#121714] rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-base text-[#F3F6F4] flex items-center gap-2">
                    <Coffee className="w-4 h-4 text-[#D9C28C]" /> เลือกเวลาพักคิวของแต่ละวัน (คลิกเพื่อพัก/เปิดรับ)
                  </h2>
                  <p className="text-xs text-[#8CA394] mt-0.5">
                    เช่น วันนี้พัก 12:00, 15:00, 18:00 แต่พรุ่งนี้พัก 14:00, 17:00 — แตะเลือกเวลาที่ต้องการพักได้ทันที
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#8CA394]">พักรอบละ:</span>
                  {[30, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setBreakDurationMins(mins)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        breakDurationMins === mins
                          ? "bg-[#D9C28C] border-[#D9C28C] text-[#0B0E0C]"
                          : "bg-[#0B0F0D] border-[#26382D] text-[#9BB2A3]"
                      }`}
                    >
                      {mins} นาที
                    </button>
                  ))}
                </div>
              </div>

              {/* Date Selector for Break Picker */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBreakPickerDate(getLocalDateStr(0))}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                    breakPickerDate === getLocalDateStr(0)
                      ? "bg-[#4A6F55] border-[#78A685] text-white"
                      : "bg-[#0B0F0D] border-[#26382D] text-[#9BB2A3]"
                  }`}
                >
                  วันนี้ ({getLocalDateStr(0)})
                </button>
                <button
                  type="button"
                  onClick={() => setBreakPickerDate(getLocalDateStr(1))}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                    breakPickerDate === getLocalDateStr(1)
                      ? "bg-[#4A6F55] border-[#78A685] text-white"
                      : "bg-[#0B0F0D] border-[#26382D] text-[#9BB2A3]"
                  }`}
                >
                  พรุ่งนี้ ({getLocalDateStr(1)})
                </button>
                <input
                  type="date"
                  value={breakPickerDate}
                  onChange={(e) => e.target.value && setBreakPickerDate(e.target.value)}
                  className="rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-1.5 text-xs text-white outline-none focus:border-[#6F9E7B]"
                />
              </div>

              {blockedSlotsTableMissing ? (
                <div className="bg-amber-950/60 border border-amber-700/60 text-amber-200 rounded-2xl p-3.5 text-xs">
                  ยังไม่ได้สร้างตาราง <code className="font-mono">blocked_slots</code> ใน Supabase กรุณารันคำสั่ง SQL สร้างตารางก่อน
                </div>
              ) : breakPickerSlots.length === 0 ? (
                <div className="bg-[#0B0F0D] rounded-xl border border-[#223128] p-6 text-center text-xs text-[#8CA394]">
                  วันนี้ปิดทำการตามเวลาเปิด–ปิดร้านรายสัปดาห์
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {breakPickerSlots.map((slot) => {
                    const isBreak = Boolean(slot.blockedRecord);
                    const isBusy = togglingBreakTime === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleToggleQuickBreak(
                            slot.startTime,
                            slot.endTime,
                            slot.blockedRecord
                          )
                        }
                        className={`py-2.5 px-2 rounded-xl border text-center transition-all ${
                          isBreak
                            ? "bg-amber-950/70 border-amber-600/80 text-amber-200 shadow-sm"
                            : "bg-[#0B0F0D] border-[#26382D] text-[#DCE7DF] hover:border-[#6F9E7B]"
                        }`}
                      >
                        <div className="text-xs font-bold font-mono">{slot.startTime} น.</div>
                        <div className="text-[10px] mt-0.5">
                          {isBusy ? "..." : isBreak ? "พักคิว (คลิกเปิด)" : `ถึง ${slot.endTime}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <hr className="border-[#1E2B23]" />

            {/* Section 1: ปิดรับคิวเฉพาะช่วงเวลา (กำหนดช่วงเอง) */}
            <div className="space-y-4">
              <div>
                <h2 className="font-bold text-base text-[#F3F6F4] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#D9C28C]" /> ปิดรับคิวเฉพาะช่วงเวลา (วันนั้นยังเปิดช่วงอื่นปกติ)
                </h2>
                <p className="text-xs text-[#8CA394] mt-0.5">
                  เช่น วันที่ 10 ธ.ค. ปิดรับเฉพาะเวลา 13:00 - 15:00 น. ช่วงเวลาอื่นในวันนั้นลูกค้ายังจองได้ตามปกติ
                </p>
              </div>

              {blockedSlotsTableMissing && (
                <div className="bg-amber-950/60 border border-amber-700/60 text-amber-200 rounded-2xl p-3.5 text-xs">
                  ยังไม่ได้สร้างตาราง <code className="font-mono">blocked_slots</code> ใน Supabase กรุณารันคำสั่ง SQL สร้างตารางก่อนจึงจะบันทึกช่วงเวลาที่ปิดได้
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleAddBlockedSlot}
                  className="bg-[#121714] rounded-2xl border border-[#24332A] p-5 space-y-3 h-fit"
                >
                  <h3 className="font-bold text-sm text-[#D9C28C]">เพิ่มช่วงเวลาที่ปิดรับคิว</h3>
                  <div>
                    <label className="text-xs text-[#8CA394] block mb-1">วันที่</label>
                    <input
                      type="date"
                      required
                      value={slotBlockDate}
                      onChange={(e) => setSlotBlockDate(e.target.value)}
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-[#8CA394] block mb-1">ตั้งแต่เวลา</label>
                      <input
                        type="time"
                        required
                        value={slotStartTime}
                        onChange={(e) => setSlotStartTime(e.target.value)}
                        className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white outline-none focus:border-[#6F9E7B]"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-[#8CA394] block mb-1">ถึงเวลา</label>
                      <input
                        type="time"
                        required
                        value={slotEndTime}
                        onChange={(e) => setSlotEndTime(e.target.value)}
                        className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white outline-none focus:border-[#6F9E7B]"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={slotReason}
                    onChange={(e) => setSlotReason(e.target.value)}
                    placeholder="เหตุผล เช่น ติดธุระส่วนตัว / พักเบรก"
                    className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold transition-colors"
                  >
                    ปิดรับคิวช่วงเวลานี้
                  </button>
                </form>

                <div className="space-y-2.5">
                  {blockedSlots.length === 0 ? (
                    <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-6 text-center text-xs text-[#8CA394]">
                      ยังไม่มีช่วงเวลาที่ปิดรับคิว
                    </div>
                  ) : (
                    blockedSlots.map((s) => (
                      <div
                        key={s.id}
                        className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-sm text-[#F3F6F4]">
                            {s.blocked_date}{" "}
                            <span className="text-[#D9C28C] font-mono">
                              ({s.start_time.slice(0, 5)} - {s.end_time.slice(0, 5)} น.)
                            </span>
                          </div>
                          <div className="text-xs text-[#8FA697] mt-0.5">{s.reason}</div>
                        </div>
                        <button
                          type="button"
                          aria-label="ลบช่วงเวลาที่ปิด"
                          onClick={() => handleDeleteBlockedSlot(s.id)}
                          className="p-2 rounded-lg text-rose-400 hover:bg-rose-950/60"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <hr className="border-[#1E2B23]" />

            {/* Section 2: ปิดรับคิวทั้งวัน */}
            <div className="space-y-4">
              <h2 className="font-bold text-base text-[#F3F6F4] flex items-center gap-2">
                <CalendarOff className="w-4 h-4 text-rose-400" /> ปิดรับคิวทั้งวัน (วันหยุดพิเศษ)
              </h2>

              <div className="grid md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleAddBlockedDate}
                  className="bg-[#121714] rounded-2xl border border-[#24332A] p-5 space-y-3 h-fit"
                >
                  <h3 className="font-bold text-sm text-rose-300">เพิ่มวันหยุดเต็มวัน</h3>
                  <input
                    type="date"
                    required
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white outline-none focus:border-[#6F9E7B]"
                  />
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="เหตุผล เช่น วันหยุดนักขัตฤกษ์"
                    className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3 py-2 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold transition-colors"
                  >
                    เพิ่มวันหยุดเต็มวัน
                  </button>
                </form>

                <div className="space-y-2.5">
                  {blockedDates.length === 0 ? (
                    <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-6 text-center text-xs text-[#8CA394]">
                      ยังไม่มีวันหยุดพิเศษ
                    </div>
                  ) : (
                    blockedDates.map((d) => (
                      <div
                        key={d.id}
                        className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-bold text-sm text-[#F3F6F4]">{d.blocked_date}</div>
                          <div className="text-xs text-[#8FA697]">{d.reason}</div>
                        </div>
                        <button
                          type="button"
                          aria-label="ลบวันหยุด"
                          onClick={() => handleDeleteBlockedDate(d.id)}
                          className="p-2 rounded-lg text-rose-400 hover:bg-rose-950/60"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MONTHLY CALENDAR DAY DETAIL POPUP MODAL */}
      {calendarPopupDate && (() => {
        const dayBookings = (bookingsByDate.get(calendarPopupDate) || []).filter(
          (b) => b.status !== "expired"
        );
        const dayBreaks = blockedSlots.filter((s) => s.blocked_date === calendarPopupDate);
        const blockedDayInfo = blockedDates.find((d) => d.blocked_date === calendarPopupDate);

        return (
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setCalendarPopupDate(null)}
          >
            <div
              className="ornate-frame w-full max-w-xl bg-[#111713] border border-[#3B5B46] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#24352B] bg-[#0C120E]">
                <div>
                  <h3 className="text-sm font-bold text-[#D9C28C]">
                    {formatThaiDateHeading(calendarPopupDate)}
                  </h3>
                  <p className="text-[11px] text-[#8CA394] mt-0.5">
                    ทั้งหมด {dayBookings.length} คิว • พักคิว {dayBreaks.length} ช่วง
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBreakPickerDate(calendarPopupDate);
                      setCalendarPopupDate(null);
                      setTab("blocked");
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#1D2E23] border border-[#385844] text-[#D9C28C] text-[11px] font-bold hover:bg-[#273E2F]"
                  >
                    + ตั้งเวลาพักคิววันนี้
                  </button>
                  <button
                    type="button"
                    aria-label="ปิดหน้าต่าง"
                    onClick={() => setCalendarPopupDate(null)}
                    className="p-1.5 rounded-lg text-[#A7BDB0] hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 overflow-y-auto space-y-3">
                {blockedDayInfo && (
                  <div className="bg-rose-950/60 border border-rose-800/60 rounded-xl p-3 text-xs text-rose-200 font-semibold">
                    วันหยุดร้าน: {blockedDayInfo.reason}
                  </div>
                )}

                {dayBreaks.length > 0 && (
                  <div className="bg-amber-950/40 border border-amber-700/50 rounded-xl p-3 space-y-1">
                    <div className="text-[11px] font-bold text-amber-300">
                      ช่วงเวลาที่พักคิว / ปิดรับคิว:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dayBreaks.map((br) => (
                        <span
                          key={br.id}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-black/40 border border-amber-700/40 text-amber-200 font-mono"
                        >
                          {br.start_time.slice(0, 5)} - {br.end_time.slice(0, 5)} น. ({br.reason})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {dayBookings.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#8CA394]">
                    ยังไม่มีรายการจองคิวในวันนี้
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {dayBookings.map((b) => (
                      <div
                        key={b.id}
                        className="bg-[#0B0F0D] border border-[#24332A] rounded-2xl p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#9DD1AB] bg-[#16241B] px-2 py-0.5 rounded-md">
                              {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)} น.
                            </span>
                            <span className="font-mono text-[11px] text-[#D9C28C]">
                              {b.booking_code}
                            </span>
                          </div>
                          <AdminStatusBadge status={b.status} />
                        </div>
                        <div className="text-xs font-bold text-[#F3F6F4]">
                          {b.packages?.name ||
                            (b.course_enrollments?.courses?.title
                              ? `คอร์สเรียน: ${b.course_enrollments.courses.title}${
                                  b.session_number
                                    ? ` (ครั้งที่ ${b.session_number}/${b.course_enrollments.sessions_total})`
                                    : ""
                                }`
                              : "แพ็กเกจดูดวง")}
                        </div>
                        <div className="text-xs text-[#9BB2A3]">
                          ผู้จอง: <strong className="text-white">{b.customer_name}</strong> ({b.customer_phone})
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {b.slip_url && (
                            <a
                              href={b.slip_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-[#1A261E] text-[#CFE4D5] text-[11px] font-semibold"
                            >
                              ดูสลิป
                            </a>
                          )}
                          {b.meeting_url && (
                            <a
                              href={b.meeting_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-[#203829] text-[#D9F0E0] text-[11px] font-semibold"
                            >
                              เข้าห้อง Meet
                            </a>
                          )}
                          {b.status === "awaiting_verification" && (
                            <button
                              type="button"
                              disabled={actionId === b.id}
                              onClick={() => handleUpdateBooking(b, "confirmed")}
                              className="px-2.5 py-1 rounded-lg bg-[#4A6F55] text-white text-[11px] font-bold"
                            >
                              ยืนยันคิว
                            </button>
                          )}
                          {b.status === "confirmed" && (
                            <button
                              type="button"
                              disabled={actionId === b.id}
                              onClick={() => handleUpdateBooking(b, "completed")}
                              className="px-2.5 py-1 rounded-lg bg-sky-700 text-white text-[11px] font-bold"
                            >
                              จบคิว (Completed)
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
