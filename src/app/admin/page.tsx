"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarOff,
  Check,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { BlockedDate, BookingRecord, PackageCategory, PackageItem } from "@/lib/types";

type AdminTab = "bookings" | "packages" | "blocked";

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
  const [tab, setTab] = useState<AdminTab>("bookings");

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  // New package form
  const [pkgName, setPkgName] = useState("");
  const [pkgDesc, setPkgDesc] = useState("");
  const [pkgCategory, setPkgCategory] = useState<PackageCategory>("thai_astrology");
  const [pkgDuration, setPkgDuration] = useState("60");
  const [pkgPrice, setPkgPrice] = useState("999");

  // New blocked date
  const [blockDate, setBlockDate] = useState("");
  const [blockReason, setBlockReason] = useState("วันหยุดร้าน");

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
      const [bRes, pRes, dRes] = await Promise.all([
        fetch(`/api/admin/bookings?status=${statusFilter}`),
        fetch("/api/admin/packages"),
        fetch("/api/admin/blocked-dates"),
      ]);

      if (bRes.status === 401 || pRes.status === 401 || dRes.status === 401) {
        setAuthenticated(false);
        setAuthError("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
        return false;
      }

      const [bData, pData, dData] = await Promise.all([
        bRes.json(),
        pRes.json(),
        dRes.json(),
      ]);
      setBookings(bData.bookings || []);
      setPackages(pData.packages || []);
      setBlockedDates(dData.blockedDates || []);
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
    setBlockedDates([]);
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
    await fetchAll();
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

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#1E2B23] pb-3">
          {[
            { id: "bookings", label: `รายการจอง (${bookings.length})` },
            { id: "packages", label: `แพ็กเกจ (${packages.length})` },
            { id: "blocked", label: `วันหยุดร้าน (${blockedDates.length})` },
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
                    className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#D9C28C]">
                          {b.booking_code}
                        </span>
                        <AdminStatusBadge status={b.status} />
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

        {/* BLOCKED DATES TAB */}
        {tab === "blocked" && (
          <div className="grid md:grid-cols-2 gap-6">
            <form
              onSubmit={handleAddBlockedDate}
              className="bg-[#121714] rounded-2xl border border-[#24332A] p-5 space-y-3 h-fit"
            >
              <h2 className="font-bold text-sm text-[#F3F6F4] flex items-center gap-2">
                <CalendarOff className="w-4 h-4 text-rose-400" /> ปิดรับคิววันหยุด
              </h2>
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
                เพิ่มวันหยุด
              </button>
            </form>

            <div className="space-y-2.5">
              {blockedDates.map((d) => (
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
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
