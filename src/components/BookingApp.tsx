"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Sparkles,
  Upload,
  User,
  AlertCircle,
  ListChecks,
} from "lucide-react";
import { useLiff } from "@/hooks/useLiff";
import { BookingRecord, PackageItem, TimeSlot } from "@/lib/types";

type Step = 1 | 2 | 3 | 4 | 5;
type Tab = "book" | "my-bookings";

function getUpcomingDates(days = 14): Array<{ dateStr: string; dayShort: string; dayNum: string; monthShort: string }> {
  const result = [];
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    result.push({
      dateStr: `${y}-${m}-${day}`,
      dayShort: d.toLocaleDateString("th-TH", { weekday: "short" }),
      dayNum: String(d.getDate()),
      monthShort: d.toLocaleDateString("th-TH", { month: "short" }),
    });
  }
  return result;
}

function formatThaiDate(dateStr: string): string {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function StatusBadge({ status }: { status: BookingRecord["status"] }) {
  const styles: Record<BookingRecord["status"], { bg: string; text: string; label: string }> = {
    pending_payment: { bg: "bg-slate-100", text: "text-slate-700", label: "รอชำระเงิน" },
    awaiting_verification: { bg: "bg-amber-100", text: "text-amber-800", label: "รอตรวจสอบสลิป" },
    confirmed: { bg: "bg-emerald-100", text: "text-emerald-800", label: "ยืนยันคิวแล้ว" },
    cancelled: { bg: "bg-rose-100", text: "text-rose-800", label: "ยกเลิกแล้ว" },
    expired: { bg: "bg-slate-100", text: "text-slate-400", label: "หมดเวลาชำระ" },
  };
  const s = styles[status] || styles.pending_payment;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

export default function BookingApp() {
  const { profile, idToken, ready, inClient, closeWindow } = useLiff();
  const shopName = process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา";
  const promptPayId = process.env.NEXT_PUBLIC_PROMPTPAY_ID || "0812345678";
  const bankAccountName = process.env.NEXT_PUBLIC_BANK_ACCOUNT_NAME || shopName;
  const bankName = process.env.NEXT_PUBLIC_BANK_NAME || "พร้อมเพย์";

  const [tab, setTab] = useState<Tab>("book");
  const [step, setStep] = useState<Step>(1);

  // Data states
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(true);
  const [setupWarning, setSetupWarning] = useState<string | null>(null);

  const dates = useMemo(() => getUpcomingDates(14), []);
  const [selectedPackage, setSelectedPackage] = useState<PackageItem | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(dates[0]?.dateStr || "");
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);

  // Form states
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formStartedAt, setFormStartedAt] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const hasPrefilledName = useRef(false);

  // Payment & result states
  const [activeBooking, setActiveBooking] = useState<BookingRecord | null>(null);
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [slipPreview, setSlipPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(900);
  const [lineNotified, setLineNotified] = useState<boolean>(false);

  // My bookings
  const [myBookings, setMyBookings] = useState<BookingRecord[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const headers: Record<string, string> = {};
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    return headers;
  }, [idToken]);

  // Prefill customer name from LINE profile once
  useEffect(() => {
    if (profile && !profile.isMock && !hasPrefilledName.current) {
      hasPrefilledName.current = true;
      setCustomerName(profile.displayName);
    }
  }, [profile]);

  // Record when user enters Step 3 (anti-bot timing check)
  useEffect(() => {
    if (step === 3) {
      setFormStartedAt(Date.now());
    }
  }, [step]);

  // Clean up object URL on unmount or change
  useEffect(() => {
    return () => {
      if (slipPreview) URL.revokeObjectURL(slipPreview);
    };
  }, [slipPreview]);

  // Load packages
  useEffect(() => {
    async function load() {
      setLoadingPackages(true);
      try {
        const res = await fetch("/api/packages");
        const data = await res.json();
        if (!res.ok) {
          setSetupWarning(data.message || "กรุณาตั้งค่า Supabase และรัน schema.sql ก่อนใช้งาน");
        } else {
          setPackages(data.packages || []);
        }
      } catch {
        setSetupWarning("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      } finally {
        setLoadingPackages(false);
      }
    }
    load();
  }, []);

  // Load slots when date or package changes
  const fetchSlots = useCallback(async (dateStr: string, pkgId: string) => {
    setLoadingSlots(true);
    setSelectedSlot(null);
    setClosedReason(null);
    try {
      const res = await fetch(`/api/slots?date=${dateStr}&packageId=${pkgId}`);
      const data = await res.json();
      if (data.closed) {
        setClosedReason(data.reason || "ปิดทำการ");
        setSlots([]);
      } else {
        setSlots(data.slots || []);
      }
    } catch {
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    if (step === 2 && selectedPackage && selectedDate) {
      fetchSlots(selectedDate, selectedPackage.id);
    }
  }, [step, selectedPackage, selectedDate, fetchSlots]);

  // Countdown timer on payment step
  useEffect(() => {
    if (step !== 4 || !activeBooking?.hold_expires_at) return;
    const target = new Date(activeBooking.hold_expires_at).getTime();
    const tick = () => {
      const diff = Math.max(0, Math.floor((target - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [step, activeBooking]);

  // Load "My Bookings"
  const fetchMyBookings = useCallback(async () => {
    if (!profile?.userId) return;
    setLoadingMyBookings(true);
    try {
      const res = await fetch("/api/bookings", {
        headers: authHeaders,
      });
      const data = await res.json();
      setMyBookings(data.bookings || []);
    } finally {
      setLoadingMyBookings(false);
    }
  }, [profile?.userId, authHeaders]);

  useEffect(() => {
    if (tab === "my-bookings" && profile?.userId) {
      fetchMyBookings();
    }
  }, [tab, profile?.userId, fetchMyBookings]);

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPackage || !selectedSlot || !profile) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          packageId: selectedPackage.id,
          bookingDate: selectedDate,
          startTime: selectedSlot.startTime,
          customerName,
          customerPhone,
          customerNote,
          lineDisplayName: profile.displayName,
          linePictureUrl: profile.pictureUrl || "",
          website: honeypot,
          formStartedAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "ไม่สามารถจองคิวได้");
        if (res.status === 409) {
          setStep(2);
          fetchSlots(selectedDate, selectedPackage.id);
        }
        return;
      }
      setActiveBooking(data.booking);
      setStep(4);
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSlipChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file && file.size > 5 * 1024 * 1024) {
      setErrorMsg("ขนาดไฟล์สลิปต้องไม่เกิน 5 MB");
      return;
    }
    setErrorMsg(null);
    setSlipFile(file);
    if (file) {
      setSlipPreview(URL.createObjectURL(file));
    } else {
      setSlipPreview(null);
    }
  };

  const handleSubmitPayment = async () => {
    if (!activeBooking) return;
    if (!slipFile) {
      setErrorMsg("กรุณาแนบสลิปการโอนเงินก่อนยืนยัน");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("slip", slipFile);

      const res = await fetch(`/api/bookings/${activeBooking.id}/pay`, {
        method: "POST",
        headers: authHeaders,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "ไม่สามารถส่งสลิปได้");
        return;
      }
      setActiveBooking(data.booking);
      setLineNotified(Boolean(data.lineNotified));
      setStep(5);
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการอัปโหลดสลิป");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyPromptPay = async () => {
    try {
      await navigator.clipboard.writeText(promptPayId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback ignored
    }
  };

  const resetBookingFlow = () => {
    setSelectedPackage(null);
    setSelectedSlot(null);
    setActiveBooking(null);
    setSlipFile(null);
    setSlipPreview(null);
    setErrorMsg(null);
    setStep(1);
    setTab("book");
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="mx-auto min-h-screen max-w-md bg-slate-50 shadow-sm flex flex-col">
      {/* Header */}
      <header className="bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white px-5 pt-6 pb-5 rounded-b-3xl shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-medium tracking-wide">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ระบบจองคิวออนไลน์</span>
            </div>
            <h1 className="text-xl font-bold mt-0.5 tracking-tight">{shopName}</h1>
          </div>

          {profile && (
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-3 py-1.5 rounded-full">
              {profile.pictureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.pictureUrl}
                  alt={profile.displayName}
                  className="w-6 h-6 rounded-full object-cover border border-amber-300/60"
                />
              ) : (
                <User className="w-4 h-4 text-amber-200" />
              )}
              <span className="text-xs font-medium max-w-[100px] truncate">
                {profile.isMock ? "โหมดทดสอบ" : profile.displayName}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-2 bg-white/10 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setTab("book")}
            className={`py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              tab === "book"
                ? "bg-amber-400 text-indigo-950 shadow-sm"
                : "text-indigo-100 hover:bg-white/10"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            จองคิวใหม่
          </button>
          <button
            type="button"
            onClick={() => setTab("my-bookings")}
            className={`py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              tab === "my-bookings"
                ? "bg-amber-400 text-indigo-950 shadow-sm"
                : "text-indigo-100 hover:bg-white/10"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            คิวของฉัน
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-5">
        {!ready ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-500">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-700 mb-3" />
            <p className="text-sm">กำลังเชื่อมต่อ LINE...</p>
          </div>
        ) : tab === "my-bookings" ? (
          /* MY BOOKINGS TAB */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-800">ประวัติการจองของคุณ</h2>
              <button
                type="button"
                onClick={fetchMyBookings}
                className="text-xs font-medium text-indigo-700 hover:underline"
              >
                รีเฟรช
              </button>
            </div>

            {loadingMyBookings ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-700" />
              </div>
            ) : myBookings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
                <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-600">ยังไม่มีรายการจองคิว</p>
                <button
                  type="button"
                  onClick={() => setTab("book")}
                  className="mt-4 px-4 py-2 bg-indigo-900 text-white text-xs font-semibold rounded-xl"
                >
                  เริ่มจองคิวเลย
                </button>
              </div>
            ) : (
              myBookings.map((b) => (
                <div
                  key={b.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-indigo-700">
                      {b.booking_code}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <p className="font-bold text-slate-900 text-sm">
                    {b.packages?.name || "แพ็กเกจดูดวง"}
                  </p>
                  <div className="flex items-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-amber-600" />
                      {formatThaiDate(b.booking_date)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-600" />
                      {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)} น.
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">ยอดชำระ</span>
                    <span className="font-bold text-slate-900">
                      ฿{Number(b.total_price).toLocaleString("th-TH")}
                    </span>
                  </div>
                  {b.status === "pending_payment" &&
                    b.hold_expires_at &&
                    new Date(b.hold_expires_at).getTime() > Date.now() && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveBooking(b);
                          setSlipFile(null);
                          setSlipPreview(null);
                          setErrorMsg(null);
                          setStep(4);
                          setTab("book");
                        }}
                        className="w-full mt-2 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-indigo-950 font-bold text-xs transition-colors"
                      >
                        ชำระเงิน / แนบสลิปต่อ
                      </button>
                    )}
                </div>
              ))
            )}
          </div>
        ) : (
          /* BOOKING FLOW */
          <div className="space-y-4">
            {/* Stepper */}
            {step < 5 && (
              <div className="flex items-center justify-between px-1">
                {[
                  { n: 1, label: "แพ็กเกจ" },
                  { n: 2, label: "วัน/เวลา" },
                  { n: 3, label: "ข้อมูล" },
                  { n: 4, label: "ชำระเงิน" },
                ].map((s, idx) => (
                  <React.Fragment key={s.n}>
                    <div className="flex flex-col items-center gap-1">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                          step >= s.n
                            ? "bg-indigo-900 text-amber-300"
                            : "bg-slate-200 text-slate-500"
                        }`}
                      >
                        {s.n}
                      </div>
                      <span
                        className={`text-[10px] font-medium ${
                          step >= s.n ? "text-indigo-950" : "text-slate-400"
                        }`}
                      >
                        {s.label}
                      </span>
                    </div>
                    {idx < 3 && (
                      <div
                        className={`flex-1 h-0.5 mx-1 mb-4 ${
                          step > s.n ? "bg-indigo-900" : "bg-slate-200"
                        }`}
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            {setupWarning && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3.5 text-xs flex gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-bold">ยังตั้งค่า Supabase ไม่ครบ</p>
                  <p className="mt-0.5 text-amber-800">{setupWarning}</p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-3.5 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* STEP 1: SELECT PACKAGE */}
            {step === 1 && (
              <div className="space-y-3">
                <h2 className="text-base font-bold text-slate-800">1. เลือกแพ็กเกจที่ต้องการ</h2>
                {loadingPackages ? (
                  <div className="py-12 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-700" />
                  </div>
                ) : packages.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                    ยังไม่มีแพ็กเกจเปิดให้บริการ กรุณารันไฟล์ <code className="text-xs">supabase/schema.sql</code> ใน Supabase
                  </div>
                ) : (
                  packages.map((pkg) => (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => {
                        setSelectedPackage(pkg);
                        setErrorMsg(null);
                        setStep(2);
                      }}
                      className="w-full text-left bg-white hover:border-indigo-400 active:scale-[0.99] transition-all rounded-2xl border border-slate-200 p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <h3 className="font-bold text-slate-900 text-sm">{pkg.name}</h3>
                          {pkg.description && (
                            <p className="text-xs text-slate-500 leading-relaxed">
                              {pkg.description}
                            </p>
                          )}
                          <div className="inline-flex items-center gap-1 text-xs text-indigo-700 font-medium pt-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>ระยะเวลา {pkg.duration_minutes} นาที</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-base font-bold text-indigo-950">
                            ฿{Number(pkg.price).toLocaleString("th-TH")}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}

            {/* STEP 2: SELECT DATE & TIME SLOT */}
            {step === 2 && selectedPackage && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h2 className="text-base font-bold text-slate-800">2. เลือกวันที่และช่วงเวลา</h2>
                    <p className="text-xs text-slate-500">{selectedPackage.name}</p>
                  </div>
                </div>

                {/* Horizontal 14-day Date Strip */}
                <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
                  {dates.map((d) => {
                    const active = selectedDate === d.dateStr;
                    return (
                      <button
                        key={d.dateStr}
                        type="button"
                        onClick={() => setSelectedDate(d.dateStr)}
                        className={`shrink-0 w-14 py-2.5 rounded-2xl border text-center transition-all ${
                          active
                            ? "bg-indigo-900 border-indigo-900 text-white shadow-sm"
                            : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"
                        }`}
                      >
                        <div className={`text-[10px] ${active ? "text-amber-300" : "text-slate-400"}`}>
                          {d.dayShort}
                        </div>
                        <div className="text-base font-bold my-0.5">{d.dayNum}</div>
                        <div className={`text-[10px] ${active ? "text-indigo-200" : "text-slate-400"}`}>
                          {d.monthShort}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom date input for dates further out */}
                <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
                  <span className="text-xs font-medium text-slate-600">
                    วันที่เลือก: <strong className="text-slate-900">{formatThaiDate(selectedDate)}</strong>
                  </span>
                  <input
                    type="date"
                    value={selectedDate}
                    min={dates[0]?.dateStr}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="text-xs text-indigo-700 font-semibold bg-transparent outline-none"
                  />
                </div>

                {/* Slots Grid */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-slate-700">ช่วงเวลาที่เปิดรับคิว</h3>
                    <div className="flex items-center gap-3 text-[10px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" /> ว่าง
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-slate-300" /> เต็ม/ปิด
                      </span>
                    </div>
                  </div>

                  {loadingSlots ? (
                    <div className="py-10 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-indigo-700" />
                    </div>
                  ) : closedReason ? (
                    <div className="py-8 text-center text-sm text-slate-500">
                      {closedReason} กรุณาเลือกวันอื่น
                    </div>
                  ) : slots.length === 0 ? (
                    <div className="py-8 text-center text-sm text-slate-500">
                      ไม่มีช่วงเวลาเปิดรับคิวในวันนี้
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {slots.map((slot) => {
                        const isSelected = selectedSlot?.startTime === slot.startTime;
                        return (
                          <button
                            key={slot.startTime}
                            type="button"
                            disabled={!slot.available}
                            onClick={() => setSelectedSlot(slot)}
                            className={`py-2.5 px-2 rounded-xl border text-center transition-all ${
                              !slot.available
                                ? "bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed line-through"
                                : isSelected
                                ? "bg-indigo-900 border-indigo-900 text-amber-300 font-bold shadow-sm"
                                : "bg-white border-emerald-200 text-slate-800 hover:border-indigo-500 font-medium"
                            }`}
                          >
                            <div className="text-xs">{slot.startTime} น.</div>
                            <div className="text-[10px] opacity-75">
                              {!slot.available
                                ? slot.reason === "past"
                                  ? "เลยเวลา"
                                  : slot.reason === "holding"
                                  ? "กำลังจอง"
                                  : "เต็มแล้ว"
                                : `ถึง ${slot.endTime}`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!selectedSlot}
                  onClick={() => setStep(3)}
                  className="w-full py-3.5 rounded-2xl bg-indigo-900 disabled:bg-slate-300 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  ถัดไป: กรอกข้อมูลผู้จอง
                </button>
              </div>
            )}

            {/* STEP 3: CUSTOMER INFO */}
            {step === 3 && selectedPackage && selectedSlot && (
              <form onSubmit={handleCreateBooking} className="space-y-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h2 className="text-base font-bold text-slate-800">3. กรอกข้อมูลผู้จอง</h2>
                </div>

                {/* Booking Summary Card */}
                <div className="bg-indigo-950 text-white rounded-2xl p-4 space-y-1.5">
                  <div className="text-xs text-amber-300 font-semibold">สรุปรายการที่เลือก</div>
                  <div className="font-bold text-sm">{selectedPackage.name}</div>
                  <div className="text-xs text-indigo-200">
                    {formatThaiDate(selectedDate)} • {selectedSlot.startTime} - {selectedSlot.endTime} น.
                  </div>
                  <div className="pt-2 border-t border-white/15 flex justify-between items-center">
                    <span className="text-xs text-indigo-200">ค่าบริการ</span>
                    <span className="text-base font-bold text-amber-300">
                      ฿{Number(selectedPackage.price).toLocaleString("th-TH")}
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
                  {/* Anti-bot honeypot field (hidden from real users) */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="website-field">Website</label>
                    <input
                      id="website-field"
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      ชื่อ - นามสกุล / ชื่อเล่น *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="เช่น คุณสมชาย"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      เบอร์โทรศัพท์ติดต่อ *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08X-XXX-XXXX"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      หมายเหตุ / ข้อมูลเพิ่มเติม (ไม่บังคับ)
                    </label>
                    <textarea
                      rows={3}
                      value={customerNote}
                      onChange={(e) => setCustomerNote(e.target.value)}
                      placeholder="เช่น วันเดือนปีเกิด เวลาตกฟาก หรือเรื่องที่อยากสอบถามเป็นพิเศษ"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-700"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-indigo-900 hover:bg-indigo-800 disabled:bg-slate-400 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  ยืนยันและไปหน้าชำระเงิน
                </button>
              </form>
            )}

            {/* STEP 4: PAYMENT */}
            {step === 4 && activeBooking && (
              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-900 text-xs font-semibold">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>ระบบล็อกคิวให้คุณแล้ว กรุณาชำระภายใน</span>
                  </div>
                  <span className="font-mono font-bold text-sm text-amber-900 bg-amber-200/70 px-2.5 py-1 rounded-lg">
                    {mins}:{secs}
                  </span>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-indigo-950 font-bold text-sm">
                    <CreditCard className="w-4 h-4 text-amber-600" />
                    <span>ข้อมูลการชำระเงิน ({bankName})</span>
                  </div>

                  <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 border border-slate-200/80">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">รหัสคิว</span>
                      <span className="font-mono font-bold text-indigo-800">
                        {activeBooking.booking_code}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">ชื่อบัญชี</span>
                      <span className="font-semibold text-slate-900">{bankAccountName}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">เลขพร้อมเพย์ / บัญชี</span>
                      <button
                        type="button"
                        onClick={handleCopyPromptPay}
                        className="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded-lg"
                      >
                        <span>{promptPayId}</span>
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {copied && (
                      <p className="text-[11px] text-emerald-700 text-right font-medium">
                        คัดลอกเลขบัญชีแล้ว
                      </p>
                    )}
                    <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                      <span className="text-xs font-semibold text-slate-700">ยอดที่ต้องโอน</span>
                      <span className="text-lg font-bold text-indigo-950">
                        ฿{Number(activeBooking.total_price).toLocaleString("th-TH")}
                      </span>
                    </div>
                  </div>

                  {/* Slip Upload */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-2">
                      อัปโหลดสลิปโอนเงิน *
                    </label>
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-indigo-500 rounded-2xl p-5 cursor-pointer bg-slate-50/70 transition-colors">
                      {slipPreview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={slipPreview}
                          alt="สลิปโอนเงิน"
                          className="max-h-56 rounded-xl object-contain"
                        />
                      ) : (
                        <>
                          <Upload className="w-7 h-7 text-indigo-700 mb-2" />
                          <span className="text-xs font-semibold text-slate-700">
                            แตะเพื่อเลือกรูปสลิปจากเครื่อง
                          </span>
                          <span className="text-[11px] text-slate-400 mt-0.5">
                            รองรับไฟล์ JPG, PNG
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSlipChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {secondsLeft === 0 ? (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center space-y-3">
                    <p className="text-xs font-semibold text-rose-800">
                      หมดเวลาชำระเงิน (15 นาที) แล้ว ระบบได้ปล่อยคิวนี้กลับสู่ระบบเรียบร้อย
                    </p>
                    <button
                      type="button"
                      onClick={resetBookingFlow}
                      className="w-full py-3 rounded-xl bg-indigo-900 text-white font-bold text-xs"
                    >
                      เลือกวันและเวลาจองใหม่
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitPayment}
                    className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    แจ้งชำระเงินและรับการแจ้งเตือนทาง LINE
                  </button>
                )}
              </div>
            )}

            {/* STEP 5: SUCCESS TICKET */}
            {step === 5 && activeBooking && (
              <div className="space-y-4">
                <div className="bg-white rounded-3xl border border-slate-200 p-6 text-center shadow-sm space-y-3">
                  <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    บันทึกการจองเรียบร้อยแล้ว
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {lineNotified
                      ? "ระบบได้ส่งการ์ดยืนยันการจองไปยังแชท LINE OA ของคุณเรียบร้อยแล้ว"
                      : "ทางร้านได้รับข้อมูลการจองและสลิปแล้ว เมื่อแอดมินตรวจสอบเรียบร้อย ระบบจะแจ้งเตือนกลับทางแชท LINE OA ทันที"}
                  </p>

                  <div className="bg-slate-50 rounded-2xl p-4 text-left space-y-2 border border-slate-200/80 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">รหัสคิว</span>
                      <span className="font-mono font-bold text-indigo-900">
                        {activeBooking.booking_code}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">สถานะ</span>
                      <StatusBadge status={activeBooking.status} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">แพ็กเกจ</span>
                      <span className="font-semibold text-slate-900 text-right max-w-[60%]">
                        {activeBooking.packages?.name}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">วันนัดหมาย</span>
                      <span className="font-semibold text-slate-900">
                        {formatThaiDate(activeBooking.booking_date)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ช่วงเวลา</span>
                      <span className="font-semibold text-indigo-900">
                        {activeBooking.start_time.slice(0, 5)} -{" "}
                        {activeBooking.end_time.slice(0, 5)} น.
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 space-y-2">
                    {inClient && (
                      <button
                        type="button"
                        onClick={closeWindow}
                        className="w-full py-3 rounded-xl bg-indigo-900 text-white text-sm font-bold"
                      >
                        กลับไปหน้าแชท LINE OA
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetBookingFlow}
                      className="w-full py-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      จองคิวเพิ่มอีกรายการ
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
