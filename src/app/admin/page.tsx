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
import { BlockedDate, BookingRecord, PackageItem } from "@/lib/types";

type AdminTab = "bookings" | "packages" | "blocked";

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

  const handleUpdateBooking = async (id: string, status: "confirmed" | "cancelled") => {
    setActionId(id);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, {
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
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-800" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-indigo-950 text-amber-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="text-center">
            <h1 className="text-lg font-bold text-slate-900">ระบบจัดการคิว (Admin)</h1>
            <p className="text-xs text-slate-500 mt-1">
              {process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา"}
            </p>
          </div>

          {authError && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-center">
              {authError}
            </p>
          )}

          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="กรอกรหัส PIN แอดมิน"
            autoComplete="current-password"
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-center tracking-widest outline-none focus:border-indigo-700"
          />

          <button
            type="submit"
            disabled={loading || !pin}
            className="w-full py-3 rounded-xl bg-indigo-900 disabled:bg-slate-400 text-white font-bold text-sm"
          >
            {loading ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบหลังบ้าน"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-indigo-950 text-white px-6 py-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">
            หลังบ้านจัดการคิว — {process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา"}
          </h1>
          <p className="text-xs text-indigo-200">
            ยืนยันสลิปแล้วระบบจะส่ง Flex Message แจ้งลูกค้าทาง LINE OA อัตโนมัติ
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchAll()}
            className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-2 rounded-xl text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            รีเฟรช
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 px-3 py-2 rounded-xl text-xs font-semibold"
          >
            <LogOut className="w-3.5 h-3.5" />
            ออก
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        {actionError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-3.5 text-xs font-medium">
            {actionError}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-200 pb-3">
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
                  ? "bg-indigo-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    statusFilter === f.v
                      ? "bg-amber-400 text-indigo-950"
                      : "bg-white border border-slate-200 text-slate-600"
                  }`}
                >
                  {f.l}
                </button>
              ))}
            </div>

            <div className="grid gap-3">
              {bookings.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  ไม่พบรายการจองในสถานะนี้
                </div>
              ) : (
                bookings.map((b) => (
                  <div
                    key={b.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-800">
                          {b.booking_code}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                          {b.status}
                        </span>
                      </div>
                      <p className="font-bold text-sm text-slate-900">
                        {b.packages?.name} — ฿{Number(b.total_price).toLocaleString("th-TH")}
                      </p>
                      <p className="text-xs text-slate-600">
                        วันที่ <strong>{b.booking_date}</strong> เวลา{" "}
                        <strong>
                          {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)} น.
                        </strong>
                      </p>
                      <p className="text-xs text-slate-600">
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
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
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
                            onClick={() => handleUpdateBooking(b.id, "confirmed")}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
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
                          onClick={() => handleUpdateBooking(b.id, "cancelled")}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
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
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit"
            >
              <h2 className="font-bold text-sm flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-700" /> เพิ่มแพ็กเกจใหม่
              </h2>
              <input
                type="text"
                required
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                placeholder="ชื่อแพ็กเกจ"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                value={pkgDesc}
                onChange={(e) => setPkgDesc(e.target.value)}
                placeholder="รายละเอียดแพ็กเกจ"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500">ระยะเวลา (นาที)</label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    value={pkgDuration}
                    onChange={(e) => setPkgDuration(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500">ราคา (บาท)</label>
                  <input
                    type="number"
                    min={0}
                    value={pkgPrice}
                    onChange={(e) => setPkgPrice(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-900 text-white text-xs font-bold"
              >
                บันทึกแพ็กเกจ
              </button>
            </form>

            <div className="space-y-3">
              {packages.map((p) => (
                <div
                  key={p.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm flex items-center gap-2">
                      <Package className="w-4 h-4 text-indigo-700" />
                      {p.name}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {p.duration_minutes} นาที • ฿{Number(p.price).toLocaleString("th-TH")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTogglePackage(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      p.is_active
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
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
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit"
            >
              <h2 className="font-bold text-sm flex items-center gap-2">
                <CalendarOff className="w-4 h-4 text-rose-600" /> ปิดรับคิววันหยุด
              </h2>
              <input
                type="date"
                required
                value={blockDate}
                onChange={(e) => setBlockDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="เหตุผล เช่น วันหยุดนักขัตฤกษ์"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                เพิ่มวันหยุด
              </button>
            </form>

            <div className="space-y-2.5">
              {blockedDates.map((d) => (
                <div
                  key={d.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-sm">{d.blocked_date}</div>
                    <div className="text-xs text-slate-500">{d.reason}</div>
                  </div>
                  <button
                    type="button"
                    aria-label="ลบวันหยุด"
                    onClick={() => handleDeleteBlockedDate(d.id)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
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
