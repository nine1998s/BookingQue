"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarOff,
  Check,
  Clock,
  ExternalLink,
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
  PackageCategory,
  PackageItem,
} from "@/lib/types";

type AdminTab = "bookings" | "packages" | "hours" | "blocked";

const THAI_DAYS = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์",
];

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
  const [tab, setTab] = useState<AdminTab>("bookings");

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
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
    setTimeout(() => setActionSuccess(null), 3500);
  };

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
      const [bRes, pRes, hRes, dRes, sRes] = await Promise.all([
        fetch(`/api/admin/bookings?status=${statusFilter}`),
        fetch("/api/admin/packages"),
        fetch("/api/admin/business-hours"),
        fetch("/api/admin/blocked-dates"),
        fetch("/api/admin/blocked-slots"),
      ]);

      if (
        bRes.status === 401 ||
        pRes.status === 401 ||
        hRes.status === 401 ||
        dRes.status === 401 ||
        sRes.status === 401
      ) {
        setAuthenticated(false);
        setAuthError("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return false;
      }

      const [bData, pData, hData, dData, sData] = await Promise.all([
        bRes.json(),
        pRes.json(),
        hRes.json(),
        dRes.json(),
        sRes.json(),
      ]);
      setBookings(bData.bookings || []);
      setPackages(pData.packages || []);
      setBusinessHours(hData.businessHours || []);
      setBlockedDates(dData.blockedDates || []);
      setBlockedSlots(sData.blockedSlots || []);
      setBlockedSlotsTableMissing(Boolean(sData.tableMissing));
      return true;
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (authenticated) {
      fetchAll();
    }
  }, [authenticated, statusFilter, fetchAll]);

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
    setBookings([]);
    setPackages([]);
    setBusinessHours([]);
    setBlockedDates([]);
    setBlockedSlots([]);
  };

  const handleUpdateBooking = async (
    b: BookingRecord,
    status: "confirmed" | "cancelled"
  ) => {
    const label = status === "confirmed" ? "ยืนยันคิวและส่งแจ้งเตือน LINE" : "ยกเลิกคิวและแจ้งลูกค้า";
    if (!window.confirm(`ต้องการ${label} สำหรับรหัส ${b.booking_code} (${b.customer_name}) ใช่หรือไม่?`)) {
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
          : `ยกเลิกคิว ${b.booking_code} เรียบร้อยแล้ว`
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
            ยืนยันสลิปแล้วระบบจะส่ง Flex Message แจ้งลูกค้าทาง LINE OA อัตโนมัติ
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

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#1E2B23] pb-3">
          {[
            { id: "bookings", label: `รายการจอง (${bookings.length})` },
            { id: "packages", label: `แพ็กเกจ (${packages.length})` },
            { id: "hours", label: "เวลาเปิด–ปิดร้าน" },
            {
              id: "blocked",
              label: `วันหยุด & ปิดช่วงเวลา (${blockedDates.length + blockedSlots.length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AdminTab)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                tab === t.id
                  ? "bg-[#4A6F55] text-white border border-[#78A685]/60"
                  : "bg-[#121714] border border-[#24332A] text-[#9BB2A3] hover:bg-[#18221C]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* BOOKINGS TAB */}
        {tab === "bookings" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
                { v: "all", l: "ทั้งหมด" },
                { v: "awaiting_verification", l: "รอตรวจสลิป" },
                { v: "confirmed", l: "ยืนยันแล้ว" },
                { v: "pending_payment", l: "รอชำระเงิน" },
                { v: "cancelled", l: "ยกเลิก" },
                { v: "expired", l: "หมดเวลาชำระ" },
              ].map((f) => (
                <button
                  key={f.v}
                  type="button"
                  onClick={() => setStatusFilter(f.v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    statusFilter === f.v
                      ? "bg-[#D9C28C] text-[#0B0E0C]"
                      : "bg-[#121714] border border-[#24332A] text-[#9BB2A3] hover:border-[#4A6F55]"
                  }`}
                >
                  {f.l}
                </button>
              ))}
            </div>

            <div className="grid gap-3">
              {bookings.length === 0 ? (
                <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-10 text-center text-sm text-[#8CA394]">
                  ไม่พบรายการจองในสถานะนี้
                </div>
              ) : (
                bookings.map((b) => (
                  <div
                    key={b.id}
                    className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 space-y-3"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-[#D9C28C]">
                            {b.booking_code}
                          </span>
                          <AdminStatusBadge status={b.status} />
                          {b.meeting_url && (
                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#192D21] border border-[#3B5E49] text-[#9DD1AB] font-semibold">
                              <Video className="w-3 h-3" /> มีห้อง Meet แล้ว
                            </span>
                          )}
                        </div>
                        <p className="font-bold text-sm text-[#F3F6F4]">
                          {b.packages?.name} —{" "}
                          <span className="text-[#D9C28C]">
                            ฿{Number(b.total_price).toLocaleString("th-TH")}
                          </span>
                        </p>
                        <p className="text-xs text-[#A7BDB0]">
                          วันที่ <strong className="text-white">{b.booking_date}</strong> เวลา{" "}
                          <strong className="text-[#9DC5A7]">
                            {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)} น.
                          </strong>
                        </p>
                        <p className="text-xs text-[#8FA697]">
                          ผู้จอง: {b.customer_name} ({b.customer_phone})
                          {b.customer_note ? ` • หมายเหตุ: ${b.customer_note}` : ""}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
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
                        {b.status !== "cancelled" && b.status !== "expired" && (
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
                            {b.meeting_url ? "แก้ลิงก์ห้อง" : "ใส่ลิงก์ Meet"}
                          </button>
                        )}
                        {b.status !== "confirmed" &&
                          b.status !== "cancelled" &&
                          b.status !== "expired" && (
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
                        {b.status !== "cancelled" && b.status !== "expired" && (
                          <button
                            type="button"
                            disabled={actionId === b.id}
                            onClick={() => handleUpdateBooking(b, "cancelled")}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/50 text-rose-200 text-xs font-semibold"
                          >
                            <X className="w-3.5 h-3.5" />
                            ยกเลิก
                          </button>
                        )}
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
                ))
              )}
            </div>
          </div>
        )}

        {/* PACKAGES TAB */}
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

        {/* BUSINESS HOURS TAB */}
        {tab === "hours" && (
          <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm text-[#F3F6F4] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#D9C28C]" /> ตั้งค่าเวลาเปิด–ปิดร้านรายสัปดาห์
                </h2>
                <p className="text-xs text-[#8CA394] mt-0.5">
                  กำหนดเวลาเปิดรับคิวและระยะห่างแต่ละรอบในแต่ละวัน (หากต้องการปิดเฉพาะบางชั่วโมงของวันใดวันหนึ่ง ไปที่แท็บ &ldquo;วันหยุด &amp; ปิดช่วงเวลา&rdquo;)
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

        {/* BLOCKED DATES & BLOCKED TIME SLOTS TAB */}
        {tab === "blocked" && (
          <div className="space-y-8">
            {/* Section 1: ปิดรับคิวเฉพาะช่วงเวลา (Specific Time Slots) */}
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

            {/* Section 2: ปิดรับคิวทั้งวัน (Full-day Blocked Dates) */}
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
    </div>
  );
}
