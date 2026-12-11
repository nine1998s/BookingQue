"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  CreditCard,
  Download,
  GraduationCap,
  Loader2,
  Sparkles,
  Upload,
  User,
  AlertCircle,
  ListChecks,
  Video,
  ZoomIn,
  X,
} from "lucide-react";
import { useLiff } from "@/hooks/useLiff";
import {
  BookingRecord,
  CourseEnrollmentRecord,
  CourseItem,
  PackageCategory,
  PackageItem,
  TimeSlot,
} from "@/lib/types";
import PackageCard, { getPackagePalette } from "@/components/PackageCard";

type Step = 1 | 2 | 3 | 4 | 5;
type Tab = "book" | "my-bookings";
type CategoryFilter = PackageCategory | "courses";

const THAI_ASTRO_IMAGES = [
  "/images/thai-astro-1.png",
  "/images/thai-astro-2.png",
  "/images/thai-astro-3.png",
  "/images/thai-astro-4.png",
];

const TAROT_IMAGES = [
  "/images/tarot-1.png",
  "/images/tarot-2.jpg",
  "/images/tarot-3.jpg",
];

const PAYMENT_QR_IMAGE = "/images/payment-qr.jpg";

function resolvePackageCategory(pkg: PackageItem): PackageCategory {
  if (pkg.category === "tarot" || pkg.category === "thai_astrology") {
    return pkg.category;
  }
  const text = `${pkg.name} ${pkg.description}`.toLowerCase();
  if (
    text.includes("tarot") ||
    text.includes("ทาโรต์") ||
    text.includes("ทาโร่") ||
    text.includes("ไพ่") ||
    text.includes("ยิปซี")
  ) {
    return "tarot";
  }
  return "thai_astrology";
}

function getUpcomingDates(
  days = 14
): Array<{ dateStr: string; dayShort: string; dayNum: string; monthShort: string }> {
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
  const styles: Record<BookingRecord["status"], { bg: string; text: string; border: string; label: string }> = {
    pending_payment: {
      bg: "bg-zinc-800/80",
      text: "text-zinc-200",
      border: "border-zinc-700",
      label: "รอชำระเงิน",
    },
    awaiting_verification: {
      bg: "bg-amber-950/70",
      text: "text-amber-300",
      border: "border-amber-700/60",
      label: "รอตรวจสอบสลิป",
    },
    confirmed: {
      bg: "bg-emerald-950/80",
      text: "text-emerald-300",
      border: "border-emerald-700/60",
      label: "ยืนยันคิวแล้ว",
    },
    completed: {
      bg: "bg-sky-950/80",
      text: "text-sky-300",
      border: "border-sky-700/60",
      label: "ดูดวงเสร็จสิ้น",
    },
    cancelled: {
      bg: "bg-rose-950/70",
      text: "text-rose-300",
      border: "border-rose-800/60",
      label: "ยกเลิกแล้ว",
    },
    expired: {
      bg: "bg-zinc-900",
      text: "text-zinc-500",
      border: "border-zinc-800",
      label: "หมดเวลาชำระ",
    },
  };
  const s = styles[status] || styles.pending_payment;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${s.bg} ${s.text} ${s.border}`}
    >
      {s.label}
    </span>
  );
}

export default function BookingApp() {
  const { profile, idToken, ready, inClient, closeWindow } = useLiff();
  const shopName = process.env.NEXT_PUBLIC_SHOP_NAME || "อาร์ม กางโหรา";
  const promptPayId = process.env.NEXT_PUBLIC_PROMPTPAY_ID || "1953448161";
  const bankAccountName = process.env.NEXT_PUBLIC_BANK_ACCOUNT_NAME || "พิชาญเมธ ไชยชะนาญ";
  const bankName = process.env.NEXT_PUBLIC_BANK_NAME || "ธนาคารกสิกรไทย";

  const [tab, setTab] = useState<Tab>("book");
  const [step, setStep] = useState<Step>(1);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("thai_astrology");

  // Data states
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(true);
  const [setupWarning, setSetupWarning] = useState<string | null>(null);

  // Course enrollment flow states
  const [selectedCourse, setSelectedCourse] = useState<CourseItem | null>(null);
  const [courseEnrollResult, setCourseEnrollResult] = useState<CourseEnrollmentRecord | null>(null);
  const [detailCourseModal, setDetailCourseModal] = useState<CourseItem | null>(null);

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
  const packageListRef = useRef<HTMLDivElement>(null);
  const stepContentRef = useRef<HTMLDivElement>(null);

  // Payment & result states
  const [activeBooking, setActiveBooking] = useState<BookingRecord | null>(null);
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [slipPreview, setSlipPreview] = useState<string | null>(null);
  const [detailPackageModal, setDetailPackageModal] = useState<{
    pkg: PackageItem;
    index: number;
    imageSrc: string;
    category: PackageCategory;
  } | null>(null);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(900);
  const [lineNotified, setLineNotified] = useState<boolean>(false);

  // My bookings & Course enrollments
  const [myBookings, setMyBookings] = useState<BookingRecord[]>([]);
  const [myEnrollments, setMyEnrollments] = useState<CourseEnrollmentRecord[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);

  // Course session scheduling state (inside My Bookings)
  const [schedulingEnrollment, setSchedulingEnrollment] =
    useState<CourseEnrollmentRecord | null>(null);
  const [courseScheduleDate, setCourseScheduleDate] = useState<string>(dates[0]?.dateStr || "");
  const [courseSlots, setCourseSlots] = useState<TimeSlot[]>([]);
  const [courseClosedReason, setCourseClosedReason] = useState<string | null>(null);
  const [loadingCourseSlots, setLoadingCourseSlots] = useState(false);
  const [selectedCourseSlot, setSelectedCourseSlot] = useState<TimeSlot | null>(null);
  const [schedulingSubmitting, setSchedulingSubmitting] = useState(false);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const headers: Record<string, string> = {};
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    return headers;
  }, [idToken]);

  const categorizedPackages = useMemo(() => {
    const thai_astrology: PackageItem[] = [];
    const tarot: PackageItem[] = [];
    for (const pkg of packages) {
      if (resolvePackageCategory(pkg) === "tarot") {
        tarot.push(pkg);
      } else {
        thai_astrology.push(pkg);
      }
    }
    return { thai_astrology, tarot };
  }, [packages]);

  const visiblePackages =
    selectedCategory === "courses" ? [] : categorizedPackages[selectedCategory];

  // Prefill customer name from LINE profile once
  useEffect(() => {
    if (profile && !profile.isMock && !hasPrefilledName.current) {
      hasPrefilledName.current = true;
      setCustomerName(profile.displayName);
    }
  }, [profile]);

  // Record when user enters Step 3 or Course Registration (anti-bot timing check)
  useEffect(() => {
    if (step === 3 || selectedCourse) {
      setFormStartedAt(Date.now());
    }
  }, [step, selectedCourse]);

  // Clean up object URL on unmount or change
  useEffect(() => {
    return () => {
      if (slipPreview) URL.revokeObjectURL(slipPreview);
    };
  }, [slipPreview]);

  // GSAP animation for package collection cards (stagger entrance + subtle 3D box levitation)
  useEffect(() => {
    if (tab !== "book" || step !== 1 || loadingPackages || !packageListRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-package-card]",
        { opacity: 0, y: 24, scale: 0.97 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.5,
          stagger: 0.09,
          ease: "power3.out",
          clearProps: "transform",
        }
      );

      gsap.fromTo(
        "[data-package-box]",
        { rotateY: -22, opacity: 0.4 },
        {
          rotateY: 0,
          opacity: 1,
          duration: 0.65,
          stagger: 0.09,
          ease: "power2.out",
        }
      );

      gsap.to("[data-package-box]", {
        y: -3,
        duration: 2.5,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
        stagger: { each: 0.35, from: "start" },
        delay: 0.6,
      });
    }, packageListRef);

    return () => ctx.revert();
  }, [tab, step, selectedCategory, loadingPackages, visiblePackages.length]);

  // GSAP smooth transition when switching steps or tabs
  useEffect(() => {
    if (!stepContentRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        stepContentRef.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.35, ease: "power2.out", clearProps: "transform" }
      );
    });

    return () => ctx.revert();
  }, [step, tab]);

  // Load packages & courses
  useEffect(() => {
    async function load() {
      setLoadingPackages(true);
      try {
        const [pkgRes, crsRes] = await Promise.all([
          fetch("/api/packages"),
          fetch("/api/courses"),
        ]);
        const pkgData = await pkgRes.json();
        const crsData = await crsRes.json().catch(() => ({ courses: [] }));

        if (!pkgRes.ok) {
          setSetupWarning(pkgData.message || "กรุณาตั้งค่า Supabase และรัน schema.sql ก่อนใช้งาน");
        } else {
          setPackages(pkgData.packages || []);
        }
        setCourses(crsData.courses || []);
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

  // Load "My Bookings" & "My Course Enrollments"
  const fetchMyBookings = useCallback(async () => {
    if (!profile?.userId) return;
    setLoadingMyBookings(true);
    try {
      const [bRes, eRes] = await Promise.all([
        fetch("/api/bookings", { headers: authHeaders }),
        fetch("/api/courses/enrollments", { headers: authHeaders }),
      ]);
      const [bData, eData] = await Promise.all([
        bRes.json().catch(() => ({ bookings: [] })),
        eRes.json().catch(() => ({ enrollments: [] })),
      ]);
      setMyBookings(bData.bookings || []);
      setMyEnrollments(eData.enrollments || []);
    } finally {
      setLoadingMyBookings(false);
    }
  }, [profile?.userId, authHeaders]);

  // Load slots for course session scheduling
  const fetchCourseSlots = useCallback(async (dateStr: string, durationMinutes: number) => {
    setLoadingCourseSlots(true);
    setSelectedCourseSlot(null);
    setCourseClosedReason(null);
    try {
      const res = await fetch(`/api/slots?date=${dateStr}&durationMinutes=${durationMinutes}`);
      const data = await res.json();
      if (data.closed) {
        setCourseClosedReason(data.reason || "ปิดทำการ");
        setCourseSlots([]);
      } else {
        setCourseSlots(data.slots || []);
      }
    } catch {
      setCourseSlots([]);
    } finally {
      setLoadingCourseSlots(false);
    }
  }, []);

  useEffect(() => {
    if (schedulingEnrollment && courseScheduleDate) {
      fetchCourseSlots(courseScheduleDate, schedulingEnrollment.minutes_per_session || 120);
    }
  }, [schedulingEnrollment, courseScheduleDate, fetchCourseSlots]);

  const handleEnrollCourseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !profile) return;
    if (!slipFile) {
      setErrorMsg("กรุณาแนบสลิปการโอนเงินก่อนยืนยันลงทะเบียนเรียน");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("courseId", selectedCourse.id);
      formData.append("customerName", customerName);
      formData.append("customerPhone", customerPhone);
      formData.append("customerNote", customerNote);
      formData.append("lineDisplayName", profile.displayName);
      formData.append("linePictureUrl", profile.pictureUrl || "");
      formData.append("website", honeypot);
      formData.append("formStartedAt", String(formStartedAt));
      formData.append("slip", slipFile);

      const res = await fetch("/api/courses/enrollments", {
        method: "POST",
        headers: authHeaders,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "ไม่สามารถลงทะเบียนเรียนได้");
        return;
      }
      setCourseEnrollResult(data.enrollment);
      setSlipFile(null);
      setSlipPreview(null);
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  };

  const handleScheduleCourseSession = async () => {
    if (!schedulingEnrollment || !selectedCourseSlot) return;
    setErrorMsg(null);
    setSchedulingSubmitting(true);
    try {
      const res = await fetch(
        `/api/courses/enrollments/${schedulingEnrollment.id}/schedule`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders,
          },
          body: JSON.stringify({
            bookingDate: courseScheduleDate,
            startTime: selectedCourseSlot.startTime,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "ไม่สามารถลงเวลาเรียนได้");
        if (res.status === 409) {
          fetchCourseSlots(courseScheduleDate, schedulingEnrollment.minutes_per_session || 120);
        }
        return;
      }
      setSchedulingEnrollment(null);
      setSelectedCourseSlot(null);
      await fetchMyBookings();
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการลงเวลาเรียน กรุณาลองใหม่");
    } finally {
      setSchedulingSubmitting(false);
    }
  };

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
    setSelectedCourse(null);
    setCourseEnrollResult(null);
    setSlipFile(null);
    setSlipPreview(null);
    setErrorMsg(null);
    setStep(1);
    setTab("book");
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#0B0E0C] text-[#F3F6F4] border-x border-[#1C2821] shadow-2xl flex flex-col">
      {/* Header — Obsidian Black & Forest Sage Green */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#0B0E0C] via-[#132219] to-[#284231] text-white px-5 pt-6 pb-5 rounded-b-3xl border-b border-[#34523E]/60 shadow-lg">
        {/* Subtle mystical zodiac glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-full bg-[#4E7358]/20 blur-2xl"
        />

        <div className="relative flex items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[#D9C28C] text-[11px] font-semibold tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ระบบจองคิวดูดวงออนไลน์</span>
            </div>
            <h1 className="text-xl font-bold mt-0.5 tracking-tight text-[#F6F8F6]">{shopName}</h1>
          </div>

          {profile && (
            <div className="flex items-center gap-2 bg-black/35 border border-[#4E7358]/40 backdrop-blur-sm px-3 py-1.5 rounded-full">
              {profile.pictureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.pictureUrl}
                  alt={profile.displayName}
                  className="w-6 h-6 rounded-full object-cover border border-[#8BB896]/60"
                />
              ) : (
                <User className="w-4 h-4 text-[#9DC5A7]" />
              )}
              <span className="text-xs font-medium text-[#E4EDE6] max-w-[96px] truncate">
                {profile.isMock ? "โหมดทดสอบ" : profile.displayName}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="relative mt-4 grid grid-cols-2 gap-2 bg-black/40 border border-[#324D3B]/60 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setTab("book")}
            className={`py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              tab === "book"
                ? "bg-[#4A6F55] text-white shadow-sm ring-1 ring-[#78A685]/50"
                : "text-[#A7BDB0] hover:bg-white/5"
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
                ? "bg-[#4A6F55] text-white shadow-sm ring-1 ring-[#78A685]/50"
                : "text-[#A7BDB0] hover:bg-white/5"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            คิวของฉัน
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-5">
        <div ref={stepContentRef}>
        {!ready ? (
          <div className="flex flex-col items-center justify-center py-20 text-[#8EA696]">
            <Loader2 className="w-8 h-8 animate-spin text-[#6F9E7B] mb-3" />
            <p className="text-sm">กำลังเชื่อมต่อ LINE...</p>
          </div>
        ) : tab === "my-bookings" ? (
          /* MY BOOKINGS & COURSE ENROLLMENTS TAB */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#F3F6F4]">คิวและคอร์สเรียนของคุณ</h2>
              <button
                type="button"
                onClick={fetchMyBookings}
                className="text-xs font-medium text-[#8BB896] hover:underline"
              >
                รีเฟรช
              </button>
            </div>

            {errorMsg && (
              <div className="bg-rose-950/70 border border-rose-800/70 text-rose-200 rounded-2xl p-3.5 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Course Session Scheduler Panel (when user clicks "ลงทะเบียนเลือกวัน/เวลาเรียน") */}
            {schedulingEnrollment && (
              <div className="ornate-frame bg-[#121714] rounded-2xl p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      aria-label="กลับ"
                      onClick={() => {
                        setSchedulingEnrollment(null);
                        setErrorMsg(null);
                      }}
                      className="p-1.5 rounded-xl bg-[#0B0F0D] border border-[#2A3D31] text-[#A9BEB0]"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#D9C28C]">
                        ลงเวลาเรียน (ครั้งที่ {schedulingEnrollment.sessions_used + 1}/
                        {schedulingEnrollment.sessions_total})
                      </div>
                      <div className="text-xs font-semibold text-[#F3F6F4] truncate">
                        {schedulingEnrollment.courses?.title || "คอร์สเรียนพยากรณ์"}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-[#1A2D21] text-[#9DD1AB] shrink-0">
                    {schedulingEnrollment.minutes_per_session} นาที
                  </span>
                </div>

                {/* 14-day Date Strip */}
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                  {dates.map((d) => {
                    const active = courseScheduleDate === d.dateStr;
                    return (
                      <button
                        key={d.dateStr}
                        type="button"
                        onClick={() => setCourseScheduleDate(d.dateStr)}
                        className={`shrink-0 w-14 py-2 rounded-2xl border text-center transition-all ${
                          active
                            ? "bg-[#3C5E46] border-[#78A685] text-white shadow-sm"
                            : "bg-[#0B0F0D] border-[#24332A] text-[#C8D7CD]"
                        }`}
                      >
                        <div className={`text-[10px] ${active ? "text-[#E6D5A9]" : "text-[#7A9183]"}`}>
                          {d.dayShort}
                        </div>
                        <div className="text-sm font-bold my-0.5">{d.dayNum}</div>
                        <div className={`text-[10px] ${active ? "text-[#CFE3D5]" : "text-[#7A9183]"}`}>
                          {d.monthShort}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom date picker */}
                <div className="flex items-center justify-between bg-[#0B0F0D] border border-[#24332A] rounded-xl px-3 py-2">
                  <span className="text-xs text-[#9DB3A5]">
                    วันที่เลือก: <strong className="text-white">{formatThaiDate(courseScheduleDate)}</strong>
                  </span>
                  <input
                    type="date"
                    value={courseScheduleDate}
                    min={dates[0]?.dateStr}
                    onChange={(e) => e.target.value && setCourseScheduleDate(e.target.value)}
                    className="text-xs text-[#8BB896] font-semibold bg-transparent outline-none"
                  />
                </div>

                {/* Slots */}
                {loadingCourseSlots ? (
                  <div className="py-8 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#6F9E7B]" />
                  </div>
                ) : courseClosedReason ? (
                  <div className="py-6 text-center text-xs text-[#8CA394]">
                    {courseClosedReason} กรุณาเลือกวันอื่น
                  </div>
                ) : courseSlots.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#8CA394]">
                    ไม่มีช่วงเวลาเปิดรับเรียนในวันนี้
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {courseSlots.map((slot) => {
                      const isSelected = selectedCourseSlot?.startTime === slot.startTime;
                      return (
                        <button
                          key={slot.startTime}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSelectedCourseSlot(slot)}
                          className={`py-2 px-1.5 rounded-xl border text-center transition-all ${
                            !slot.available
                              ? "bg-[#0A0E0C] border-[#1A241E] text-[#45544B] cursor-not-allowed line-through"
                              : isSelected
                              ? "bg-[#3C5E46] border-[#86B493] text-[#F3EFE6] font-bold"
                              : "bg-[#151D18] border-[#2E4838] text-[#E3ECE6] hover:border-[#6F9E7B] font-medium"
                          }`}
                        >
                          <div className="text-xs">{slot.startTime} น.</div>
                          <div className="text-[10px] opacity-75">
                            {!slot.available
                              ? slot.reason === "past"
                                ? "เลยเวลา"
                                : slot.reason === "blocked"
                                ? "ปิดรับคิว"
                                : "เต็มแล้ว"
                              : `ถึง ${slot.endTime}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!selectedCourseSlot || schedulingSubmitting}
                  onClick={handleScheduleCourseSession}
                  className="w-full py-3 rounded-xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#1E2822] disabled:text-[#5B6E62] text-white font-bold text-xs flex items-center justify-center gap-2"
                >
                  {schedulingSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  ยืนยันลงเวลาเรียนวันนี้
                </button>
              </div>
            )}

            {/* My Course Enrollments Section */}
            {!loadingMyBookings && myEnrollments.length > 0 && !schedulingEnrollment && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-[#D9C28C] flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4" />
                  คอร์สเรียนพยากรณ์ของฉัน
                </h3>
                {myEnrollments.map((enr) => {
                  const remaining = Math.max(0, enr.sessions_total - enr.sessions_used);
                  const hoursPerSession = +(enr.minutes_per_session / 60).toFixed(1);
                  return (
                    <div
                      key={enr.id}
                      className="ornate-frame bg-[#121714] rounded-2xl p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-[#D9C28C]">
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
                            : "รอตรวจสอบสลิป"}
                        </span>
                      </div>

                      <div className="font-bold text-sm text-[#F3F6F4]">
                        {enr.courses?.title || "คอร์สเรียนพยากรณ์"}
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#A9BEB0]">
                        <span>
                          สิทธิ์ลงเวลาเรียน:{" "}
                          <strong className="text-[#9DD1AB]">
                            เหลือ {remaining} / {enr.sessions_total} ครั้ง
                          </strong>
                        </span>
                        <span>ครั้งละ {hoursPerSession} ชม.</span>
                      </div>

                      {enr.status === "confirmed" && remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            setSchedulingEnrollment(enr);
                          }}
                          className="w-full py-2.5 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          ลงทะเบียนเลือกวัน/เวลาเรียน (ครั้งที่ {enr.sessions_used + 1})
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {loadingMyBookings ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#6F9E7B]" />
              </div>
            ) : myBookings.length === 0 && myEnrollments.length === 0 ? (
              <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-8 text-center">
                <Calendar className="w-10 h-10 text-[#3B5444] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#A9BEB0]">ยังไม่มีรายการจองคิว</p>
                <button
                  type="button"
                  onClick={() => setTab("book")}
                  className="mt-4 px-5 py-2.5 bg-[#3D6048] hover:bg-[#4A7257] text-white text-xs font-semibold rounded-xl transition-colors"
                >
                  เริ่มจองคิวเลย
                </button>
              </div>
            ) : (
              myBookings.map((b) => (
                <div
                  key={b.id}
                  className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-[#D9C28C]">
                      {b.booking_code}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <p className="font-bold text-[#F3F6F4] text-sm">
                    {b.packages?.name ||
                      (b.course_enrollments?.courses?.title
                        ? `คอร์สเรียน: ${b.course_enrollments.courses.title}${
                            b.session_number
                              ? ` (ครั้งที่ ${b.session_number}/${b.course_enrollments.sessions_total})`
                              : ""
                          }`
                        : "แพ็กเกจดูดวง")}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#A9BEB0]">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#D9C28C]" />
                      {formatThaiDate(b.booking_date)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#78A685]" />
                      {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)} น.
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#1F2D24] flex items-center justify-between text-xs">
                    <span className="text-[#879D8F]">ยอดชำระ</span>
                    <span className="font-bold text-[#D9C28C]">
                      ฿{Number(b.total_price).toLocaleString("th-TH")}
                    </span>
                  </div>
                  {b.status === "confirmed" && b.meeting_url && (
                    <a
                      href={b.meeting_url}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full mt-1 py-2.5 rounded-xl bg-[#3C5E46] hover:bg-[#4A7257] border border-[#6F9E7B]/60 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Video className="w-3.5 h-3.5 text-[#D9C28C]" />
                      เข้าห้องดูดวง (Google Meet)
                    </a>
                  )}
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
                        className="w-full mt-1 py-2.5 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white font-bold text-xs transition-colors"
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
            {/* Stepper (hidden when in Course Enrollment flow or Step 5) */}
            {step < 5 && !selectedCourse && !courseEnrollResult && (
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
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors border ${
                          step >= s.n
                            ? "bg-[#3C5E46] border-[#78A685] text-[#F3EFE6]"
                            : "bg-[#151C18] border-[#26362C] text-[#6B8073]"
                        }`}
                      >
                        {s.n}
                      </div>
                      <span
                        className={`text-[10px] font-medium ${
                          step >= s.n ? "text-[#CFE0D4]" : "text-[#5D7064]"
                        }`}
                      >
                        {s.label}
                      </span>
                    </div>
                    {idx < 3 && (
                      <div
                        className={`flex-1 h-0.5 mx-1 mb-4 ${
                          step > s.n ? "bg-[#5B8566]" : "bg-[#1E2B23]"
                        }`}
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            {setupWarning && (
              <div className="bg-amber-950/60 border border-amber-700/50 text-amber-200 rounded-2xl p-3.5 text-xs flex gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <p className="font-bold">ยังตั้งค่า Supabase ไม่ครบ</p>
                  <p className="mt-0.5 text-amber-200/80">{setupWarning}</p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="bg-rose-950/70 border border-rose-800/70 text-rose-200 rounded-2xl p-3.5 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* COURSE ENROLLMENT FLOW: SUCCESS */}
            {courseEnrollResult ? (
              <div className="space-y-4">
                <div className="ornate-frame bg-[#121714] rounded-3xl p-6 text-center shadow-lg space-y-3.5">
                  <div className="w-14 h-14 rounded-full bg-[#1D3525] border border-[#5D8769] text-[#84C995] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h2 className="text-lg font-bold text-[#F3F6F4]">
                    ส่งข้อมูลสมัครเรียนและสลิปแล้ว
                  </h2>
                  <p className="text-xs text-[#9BB2A3] leading-relaxed">
                    เมื่อแอดมินตรวจสอบสลิปและยืนยันสิทธิ์เรียบร้อย ระบบจะส่งข้อความแจ้งให้คุณเข้ามา{" "}
                    <strong className="text-[#D9C28C]">ลงทะเบียนเลือกวันและเวลาเรียน</strong> ทาง LINE OA ทันทีครับ
                  </p>

                  <div className="bg-[#0B0F0D] rounded-2xl p-4 text-left space-y-2 border border-[#223128] text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">รหัสลงทะเบียน</span>
                      <span className="font-mono font-bold text-[#D9C28C]">
                        {courseEnrollResult.enrollment_code}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">หลักสูตร</span>
                      <span className="font-semibold text-[#F3F6F4] text-right max-w-[60%]">
                        {courseEnrollResult.courses?.title}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">สิทธิ์ลงเวลาเรียน</span>
                      <span className="font-semibold text-[#9DD1AB]">
                        {courseEnrollResult.sessions_total} ครั้ง (ครั้งละ{" "}
                        {+(courseEnrollResult.minutes_per_session / 60).toFixed(1)} ชม.)
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCourseEnrollResult(null);
                        setSelectedCourse(null);
                        setTab("my-bookings");
                      }}
                      className="w-full py-3 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold"
                    >
                      ดูสถานะใน &ldquo;คิวของฉัน&rdquo;
                    </button>
                    <button
                      type="button"
                      onClick={resetBookingFlow}
                      className="w-full py-3 rounded-xl bg-[#1A241E] border border-[#2C3F33] text-[#CFE0D4] text-xs font-semibold"
                    >
                      กลับหน้าแรก
                    </button>
                  </div>
                </div>
              </div>
            ) : selectedCourse ? (
              /* COURSE ENROLLMENT FLOW: PAYMENT FIRST BEFORE SCHEDULING */
              <form onSubmit={handleEnrollCourseSubmit} className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="ย้อนกลับไปเลือกหลักสูตร"
                    onClick={() => {
                      setSelectedCourse(null);
                      setErrorMsg(null);
                    }}
                    className="p-2 rounded-xl bg-[#121714] border border-[#26382D] text-[#A9BEB0] hover:text-white"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-[#F3F6F4]">ลงทะเบียนเรียนและชำระเงิน</h2>
                    <p className="text-xs text-[#8CA394] truncate">
                      ชำระเงินและยืนยันสิทธิ์ก่อนเลือกวัน/เวลาเรียน
                    </p>
                  </div>
                </div>

                {/* Course Summary */}
                <div className="ornate-frame bg-gradient-to-br from-[#132219] to-[#0E1611] rounded-2xl p-4 space-y-1.5">
                  <div className="text-[11px] font-bold text-[#D9C28C] tracking-wider uppercase">
                    ARMKANGHORA ACADEMY
                  </div>
                  <div className="font-bold text-sm text-[#F3F6F4]">{selectedCourse.title}</div>
                  <div className="text-xs text-[#A7BDB0]">{selectedCourse.duration_label}</div>
                  <div className="pt-2 border-t border-white/10 flex justify-between items-center text-xs">
                    <span className="text-[#9DD1AB]">
                      เฉลี่ยครั้งละ {+(selectedCourse.minutes_per_session / 60).toFixed(1)} ชม. (
                      {selectedCourse.minutes_per_session} นาที)
                    </span>
                    <span className="text-base font-bold text-[#D9C28C]">
                      {selectedCourse.price_label ||
                        `฿${Number(selectedCourse.price).toLocaleString("th-TH")}`}
                    </span>
                  </div>
                </div>

                {/* Student Info */}
                <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 space-y-3">
                  <div className="hidden" aria-hidden="true">
                    <input
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1">
                      ชื่อ - นามสกุล / ชื่อเล่น *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="เช่น คุณสมชาย"
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1">
                      เบอร์โทรศัพท์ติดต่อ *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08X-XXX-XXXX"
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1">
                      หมายเหตุ / เป้าหมายการเรียน (ไม่บังคับ)
                    </label>
                    <textarea
                      rows={2}
                      value={customerNote}
                      onChange={(e) => setCustomerNote(e.target.value)}
                      placeholder="เช่น สนใจเรียนวันเสาร์-อาทิตย์ หรือพื้นฐานเดิม"
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                </div>

                {/* QR Payment & Slip Upload */}
                <div className="ornate-frame bg-[#121714] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[#F3F6F4] font-bold text-sm">
                    <CreditCard className="w-4 h-4 text-[#D9C28C]" />
                    <span>ชำระค่าเรียน (QR Payment)</span>
                  </div>
                  <div className="relative rounded-xl overflow-hidden border border-[#34523E] bg-black">
                    <button
                      type="button"
                      onClick={() => setQrZoomOpen(true)}
                      className="block w-full focus:outline-none"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={PAYMENT_QR_IMAGE}
                        alt="QR Code ชำระค่าเรียน"
                        className="w-full h-auto object-cover"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-2 bg-[#0D1410] px-3 py-2 border-t border-[#263B2E]">
                      <button
                        type="button"
                        onClick={() => setQrZoomOpen(true)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A7C9B0]"
                      >
                        <ZoomIn className="w-3.5 h-3.5" /> แตะเพื่อขยาย QR
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyPromptPay}
                        className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#D9C28C]"
                      >
                        <Copy className="w-3 h-3" /> {copied ? "คัดลอกแล้ว" : promptPayId}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1.5">
                      อัปโหลดสลิปโอนเงิน *
                    </label>
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#34523E] hover:border-[#6F9E7B] rounded-2xl p-4 cursor-pointer bg-[#0B0F0D]">
                      {slipPreview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={slipPreview}
                          alt="สลิปค่าเรียน"
                          className="max-h-48 rounded-xl object-contain"
                        />
                      ) : (
                        <>
                          <Upload className="w-6 h-6 text-[#78A685] mb-1.5" />
                          <span className="text-xs font-semibold text-[#DCE7DF]">
                            แตะเพื่อเลือกรูปสลิป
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

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#24332A] text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  ส่งสลิปและยืนยันลงทะเบียนเรียน
                </button>
              </form>
            ) : (
              <>
            {/* STEP 1: SELECT CATEGORY & PACKAGE / COURSE */}
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-bold text-[#F3F6F4]">1. เลือกศาสตร์และแพ็กเกจดูดวง</h2>
                  <p className="text-xs text-[#8CA394] mt-0.5">
                    เลือกหมวดหมู่ศาสตร์ที่ต้องการเพื่อดูรายการแพ็กเกจ
                  </p>
                </div>

                {/* Category Selector Cards (Thai Astrology vs Tarot) */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Category 1: โหราศาสตร์ไทย */}
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("thai_astrology")}
                    className={`group relative overflow-hidden rounded-2xl p-3 text-left transition-all border ${
                      selectedCategory === "thai_astrology"
                        ? "bg-gradient-to-b from-[#1A2F22] to-[#101A14] border-[#6F9E7B] ring-1 ring-[#6F9E7B]/50 shadow-lg shadow-[#1D3B28]/40"
                        : "bg-[#121714] border-[#24332A] hover:border-[#3D5947] opacity-80"
                    }`}
                  >
                    <div className="relative h-24 rounded-xl bg-gradient-to-br from-[#0B120E] via-[#17281E] to-[#243C2D] overflow-hidden flex items-center justify-center mb-2.5 border border-[#2C4234]/70">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/thai-astro-2.png"
                        alt="จานลัคนาโหราศาสตร์ไทย"
                        className="absolute -right-4 -bottom-4 w-20 h-20 object-contain opacity-35 group-hover:scale-105 transition-transform"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/thai-astro-1.png"
                        alt="โหราศาสตร์ไทย"
                        className="relative z-10 h-22 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)] group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#F3F6F4]">โหราศาสตร์ไทย</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${
                          selectedCategory === "thai_astrology"
                            ? "bg-[#4A6F55] text-white"
                            : "bg-[#1C2620] text-[#8CA394]"
                        }`}
                      >
                        {categorizedPackages.thai_astrology.length}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#8CA394] mt-0.5 line-clamp-1">
                      ผูกดวง • ลัคนา • วางฤกษ์
                    </p>
                  </button>

                  {/* Category 2: Tarot */}
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("tarot")}
                    className={`group relative overflow-hidden rounded-2xl p-3 text-left transition-all border ${
                      selectedCategory === "tarot"
                        ? "bg-gradient-to-b from-[#1A2F22] to-[#101A14] border-[#6F9E7B] ring-1 ring-[#6F9E7B]/50 shadow-lg shadow-[#1D3B28]/40"
                        : "bg-[#121714] border-[#24332A] hover:border-[#3D5947] opacity-80"
                    }`}
                  >
                    <div className="relative h-24 rounded-xl bg-[#0D1310] overflow-hidden flex items-center justify-center mb-2.5 border border-[#2C4234]/70">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/tarot-2.jpg"
                        alt="ไพ่ทาโรต์"
                        className="absolute inset-0 w-full h-full object-cover opacity-35 group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B120E] via-[#0B120E]/40 to-transparent" />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/tarot-1.png"
                        alt="Tarot"
                        className="relative z-10 h-20 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#F3F6F4]">Tarot (ไพ่ทาโรต์)</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${
                          selectedCategory === "tarot"
                            ? "bg-[#4A6F55] text-white"
                            : "bg-[#1C2620] text-[#8CA394]"
                        }`}
                      >
                        {categorizedPackages.tarot.length}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#8CA394] mt-0.5 line-clamp-1">
                      เปิดไพ่เจาะลึก • ถาม-ตอบ
                    </p>
                  </button>
                </div>

                {/* Category 3: คอร์สเรียนพยากรณ์ (ARMKANGHORA ACADEMY) */}
                <button
                  type="button"
                  onClick={() => setSelectedCategory("courses")}
                  className={`w-full rounded-2xl p-3.5 text-left transition-all border flex items-center justify-between gap-3 ${
                    selectedCategory === "courses"
                      ? "bg-gradient-to-r from-[#1A2F22] via-[#15261C] to-[#101A14] border-[#D9C28C]/70 ring-1 ring-[#D9C28C]/40 shadow-lg shadow-[#1D3B28]/40"
                      : "bg-[#121714] border-[#24332A] hover:border-[#4A6F55] opacity-90"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#0D1611] border border-[#3B5B46] flex items-center justify-center shrink-0 text-[#D9C28C]">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold tracking-[0.14em] text-[#D9C28C] uppercase">
                        ARMKANGHORA ACADEMY
                      </div>
                      <div className="text-sm font-bold text-[#F3F6F4] truncate">
                        คอร์สเรียนพยากรณ์ (เรียนตัวต่อตัว)
                      </div>
                      <div className="text-[10px] text-[#8CA394] truncate">
                        โหราศาสตร์ไทย 6 เดือน • ศึกษาอิสระ • ไพ่ทาโรต์ 3 เดือน
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-xs px-2 py-1 rounded-lg font-bold shrink-0 ${
                      selectedCategory === "courses"
                        ? "bg-[#D9C28C] text-[#0B0E0C]"
                        : "bg-[#1C2620] text-[#D9C28C]"
                    }`}
                  >
                    {courses.length || 3} หลักสูตร
                  </span>
                </button>

                {/* Category Visual Showcase Strip (only for Thai Astro / Tarot) */}
                {selectedCategory !== "courses" && (
                <div className="ornate-frame rounded-2xl bg-gradient-to-br from-[#111A14] via-[#15221A] to-[#0E1410] p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-[#D9C28C] tracking-wide">
                      {selectedCategory === "thai_astrology"
                        ? "ศาสตร์โหราศาสตร์ไทยโบราณ"
                        : "ศาสตร์ไพ่ทาโรต์ & จักรราศี"}
                    </span>
                    <span className="text-[10px] text-[#8CA394]">
                      {selectedCategory === "thai_astrology" ? "ผูกดวง • กระดานชนวน" : "Tarot Reading"}
                    </span>
                  </div>
                  <div
                    className={`grid gap-2 ${
                      selectedCategory === "thai_astrology" ? "grid-cols-4" : "grid-cols-3"
                    }`}
                  >
                    {(selectedCategory === "thai_astrology" ? THAI_ASTRO_IMAGES : TAROT_IMAGES).map(
                      (src, idx) => (
                        <div
                          key={src}
                          className="h-16 rounded-xl bg-[#0A0F0C] border border-[#283B2F] overflow-hidden flex items-center justify-center p-1"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt={
                              selectedCategory === "thai_astrology"
                                ? `โหราศาสตร์ไทย ${idx + 1}`
                                : `ไพ่ทาโรต์ ${idx + 1}`
                            }
                            className={`w-full h-full ${
                              src.endsWith(".png") ? "object-contain" : "object-cover rounded-lg"
                            }`}
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>
                )}

                {/* Collection Heading */}
                <div className="flex items-center justify-between pt-1">
                  <h3 className="text-sm font-bold text-[#F3E9D2]">
                    {selectedCategory === "courses"
                      ? "หลักสูตรการเรียนการสอนศาสตร์แห่งการพยากรณ์"
                      : selectedCategory === "thai_astrology"
                      ? "คอลเลกชันโหราศาสตร์ไทย"
                      : "คอลเลกชันไพ่ทาโรต์"}
                  </h3>
                  <span className="text-[11px] text-[#8CA394]">
                    {selectedCategory === "courses"
                      ? `${courses.length} หลักสูตร`
                      : `${visiblePackages.length} แพ็กเกจ`}
                  </span>
                </div>

                {/* Package or Course List */}
                {loadingPackages ? (
                  <div className="py-12 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#6F9E7B]" />
                  </div>
                ) : selectedCategory === "courses" ? (
                  courses.length === 0 ? (
                    <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-6 text-center space-y-2">
                      <BookOpen className="w-8 h-8 text-[#4A6F55] mx-auto" />
                      <p className="text-sm font-semibold text-[#D6E3DA]">
                        ยังไม่มีข้อมูลหลักสูตรในระบบ
                      </p>
                      <p className="text-xs text-[#839A8B]">
                        กรุณารันคำสั่งสร้างตาราง <code className="text-[#9DC5A7]">courses</code> ใน{" "}
                        <code className="text-[#9DC5A7]">supabase/schema.sql</code>
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {courses.map((course, idx) => {
                        const imgSrc =
                          course.image_url ||
                          (idx === 0
                            ? "/images/thai-astro-2.png"
                            : idx === 1
                            ? "/images/thai-astro-3.png"
                            : "/images/tarot-2.jpg");
                        const hoursPerSession = +(course.minutes_per_session / 60).toFixed(1);
                        return (
                          <div
                            key={course.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSelectedCourse(course);
                              setErrorMsg(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedCourse(course);
                                setErrorMsg(null);
                              }
                            }}
                            className="ornate-frame rounded-2xl bg-[#0E1612] hover:bg-[#14201A] p-3.5 shadow-lg cursor-pointer transition-colors"
                          >
                            <div className="flex items-start gap-3.5">
                              <div className="w-20 h-20 shrink-0 rounded-xl bg-[#0A0F0C] border border-[#34523E] overflow-hidden flex items-center justify-center p-1">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={imgSrc}
                                  alt={course.title}
                                  className={`w-full h-full ${
                                    imgSrc.endsWith(".png") ? "object-contain" : "object-cover rounded-lg"
                                  }`}
                                />
                              </div>
                              <div className="flex-1 min-w-0 space-y-1">
                                <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#284231] text-[#D9C28C]">
                                  หลักสูตรที่ {idx + 1}
                                </span>
                                <h4 className="text-sm font-bold text-[#F3E9D2] leading-snug">
                                  {course.title}
                                </h4>
                                {course.subtitle && (
                                  <p className="text-[11px] text-[#8FA899]">{course.subtitle}</p>
                                )}
                                <p className="text-[11px] font-semibold text-[#9DD1AB]">
                                  {course.duration_label} ({hoursPerSession} ชม./ครั้ง)
                                </p>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDetailCourseModal(course);
                                  }}
                                  className="text-left block w-full pt-0.5 hover:underline"
                                >
                                  <p className="text-xs text-[#CFDAD2] line-clamp-2">
                                    {course.description}
                                  </p>
                                  <span className="text-[11px] font-semibold text-[#D9C28C]">
                                    ดูรายละเอียดหลักสูตรทั้งหมด
                                  </span>
                                </button>
                              </div>
                            </div>
                            <div className="mt-3 pt-2.5 border-t border-[#1E2E24] flex items-center justify-between">
                              <span className="text-sm font-bold text-[#E6D19C]">
                                {course.price_label ||
                                  `฿${Number(course.price).toLocaleString("th-TH")}`}
                              </span>
                              <span className="px-3 py-1 rounded-lg bg-[#4A6F55] text-white text-xs font-bold">
                                ลงทะเบียนเรียน
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : visiblePackages.length === 0 ? (
                  <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-6 text-center space-y-2">
                    <p className="text-sm font-semibold text-[#D6E3DA]">
                      ยังไม่มีแพ็กเกจในหมวด{" "}
                      {selectedCategory === "thai_astrology" ? "โหราศาสตร์ไทย" : "Tarot"}
                    </p>
                    <p className="text-xs text-[#839A8B]">
                      แอดมินสามารถเพิ่มแพ็กเกจหมวดนี้ได้ที่หน้า <code className="text-[#9DC5A7]">/admin</code>
                    </p>
                  </div>
                ) : (
                  <div ref={packageListRef} className="space-y-3.5">
                    {visiblePackages.map((pkg, index) => {
                      const imgSet =
                        selectedCategory === "thai_astrology" ? THAI_ASTRO_IMAGES : TAROT_IMAGES;
                      const thumb = imgSet[index % imgSet.length];
                      return (
                        <PackageCard
                          key={pkg.id}
                          pkg={pkg}
                          index={index}
                          category={selectedCategory}
                          imageSrc={thumb}
                          onSelect={(chosen) => {
                            setSelectedPackage(chosen);
                            setErrorMsg(null);
                            setStep(2);
                          }}
                          onViewDetails={(chosen) => {
                            setDetailPackageModal({
                              pkg: chosen,
                              index,
                              imageSrc: thumb,
                              category: selectedCategory,
                            });
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: SELECT DATE & TIME SLOT */}
            {step === 2 && selectedPackage && (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="ย้อนกลับไปเลือกแพ็กเกจ"
                    onClick={() => setStep(1)}
                    className="p-2 rounded-xl bg-[#121714] border border-[#26382D] text-[#A9BEB0] hover:text-white"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-[#F3F6F4]">2. เลือกวันที่และช่วงเวลา</h2>
                    <p className="text-xs text-[#8CA394] truncate">{selectedPackage.name}</p>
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
                            ? "bg-[#3C5E46] border-[#78A685] text-white shadow-md shadow-[#1D3B28]/50"
                            : "bg-[#121714] border-[#24332A] text-[#C8D7CD] hover:border-[#4A6F55]"
                        }`}
                      >
                        <div className={`text-[10px] ${active ? "text-[#E6D5A9]" : "text-[#7A9183]"}`}>
                          {d.dayShort}
                        </div>
                        <div className="text-base font-bold my-0.5">{d.dayNum}</div>
                        <div className={`text-[10px] ${active ? "text-[#CFE3D5]" : "text-[#7A9183]"}`}>
                          {d.monthShort}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom date input for dates further out */}
                <div className="flex items-center justify-between bg-[#121714] border border-[#24332A] rounded-xl px-3.5 py-2.5">
                  <span className="text-xs font-medium text-[#9DB3A5]">
                    วันที่เลือก: <strong className="text-[#F3F6F4]">{formatThaiDate(selectedDate)}</strong>
                  </span>
                  <input
                    type="date"
                    value={selectedDate}
                    min={dates[0]?.dateStr}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="text-xs text-[#8BB896] font-semibold bg-transparent outline-none"
                  />
                </div>

                {/* Slots Grid */}
                <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-4">
                  <div className="flex items-center justify-between mb-3 gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#DCE7DF]">
                        ช่วงเวลาที่เปิดรับคิว ({selectedPackage.duration_minutes} นาที/รอบ)
                      </h3>
                      {!loadingSlots && !closedReason && slots.length > 0 && (
                        <p className="text-[10px] text-[#8CA394] mt-0.5">
                          ว่าง {slots.filter((s) => s.available).length} รอบ
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-[#8CA394] shrink-0">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#6F9E7B]" /> ว่าง
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-zinc-700" /> เต็ม/ปิด
                      </span>
                    </div>
                  </div>

                  {loadingSlots ? (
                    <div className="py-10 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[#6F9E7B]" />
                    </div>
                  ) : closedReason ? (
                    <div className="py-8 text-center text-sm text-[#8CA394]">
                      {closedReason} กรุณาเลือกวันอื่น
                    </div>
                  ) : slots.length === 0 ? (
                    <div className="py-8 text-center text-sm text-[#8CA394]">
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
                                ? "bg-[#0D110F] border-[#1A241E] text-[#45544B] cursor-not-allowed line-through"
                                : isSelected
                                ? "bg-[#3C5E46] border-[#86B493] text-[#F3EFE6] font-bold shadow-sm"
                                : "bg-[#151D18] border-[#2E4838] text-[#E3ECE6] hover:border-[#6F9E7B] font-medium"
                            }`}
                          >
                            <div className="text-xs">{slot.startTime} น.</div>
                            <div className="text-[10px] opacity-75">
                              {!slot.available
                                ? slot.reason === "past"
                                  ? "เลยเวลา"
                                  : slot.reason === "blocked"
                                  ? "ปิดรับคิว"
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
                  className="w-full py-3.5 rounded-2xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#1E2822] disabled:text-[#5B6E62] text-white font-bold text-sm shadow-sm transition-colors"
                >
                  ถัดไป: กรอกข้อมูลผู้จอง
                </button>
              </div>
            )}

            {/* STEP 3: CUSTOMER INFO */}
            {step === 3 && selectedPackage && selectedSlot && (
              <form onSubmit={handleCreateBooking} className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="ย้อนกลับไปเลือกวันเวลา"
                    onClick={() => setStep(2)}
                    className="p-2 rounded-xl bg-[#121714] border border-[#26382D] text-[#A9BEB0] hover:text-white"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h2 className="text-base font-bold text-[#F3F6F4]">3. กรอกข้อมูลผู้จอง</h2>
                </div>

                {/* Booking Summary Card */}
                <div className="ornate-frame bg-gradient-to-br from-[#132219] to-[#0E1611] text-white rounded-2xl p-4 space-y-1.5">
                  <div className="text-xs text-[#D9C28C] font-semibold">สรุปรายการที่เลือก</div>
                  <div className="font-bold text-sm">{selectedPackage.name}</div>
                  <div className="text-xs text-[#A7BDB0]">
                    {formatThaiDate(selectedDate)} • {selectedSlot.startTime} - {selectedSlot.endTime} น.
                  </div>
                  <div className="pt-2 border-t border-white/10 flex justify-between items-center">
                    <span className="text-xs text-[#A7BDB0]">ค่าบริการ</span>
                    <span className="text-base font-bold text-[#D9C28C]">
                      ฿{Number(selectedPackage.price).toLocaleString("th-TH")}
                    </span>
                  </div>
                </div>

                <div className="bg-[#121714] rounded-2xl border border-[#24332A] p-4 space-y-3.5">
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
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1.5">
                      ชื่อ - นามสกุล / ชื่อเล่น *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="เช่น คุณสมชาย"
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3.5 py-2.5 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1.5">
                      เบอร์โทรศัพท์ติดต่อ *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08X-XXX-XXXX"
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3.5 py-2.5 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-1.5">
                      หมายเหตุ / ข้อมูลเพิ่มเติม (ไม่บังคับ)
                    </label>
                    <textarea
                      rows={3}
                      value={customerNote}
                      onChange={(e) => setCustomerNote(e.target.value)}
                      placeholder="เช่น วันเดือนปีเกิด เวลาตกฟาก หรือเรื่องที่อยากสอบถามเป็นพิเศษ"
                      className="w-full rounded-xl bg-[#0B0F0D] border border-[#2A3D31] px-3.5 py-2.5 text-sm text-white placeholder:text-[#5B7063] outline-none focus:border-[#6F9E7B]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#24332A] text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  ยืนยันและไปหน้าชำระเงิน
                </button>
              </form>
            )}

            {/* STEP 4: PAYMENT WITH QR PAYMENT IMAGE */}
            {step === 4 && activeBooking && (
              <div className="space-y-4">
                <div className="bg-[#18261D] border border-[#4A6F55]/70 rounded-2xl p-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#DCE8DF] text-xs font-semibold">
                    <Clock className="w-4 h-4 text-[#D9C28C]" />
                    <span>ระบบล็อกคิวให้คุณแล้ว กรุณาชำระภายใน</span>
                  </div>
                  <span className="font-mono font-bold text-sm text-[#E6D5A9] bg-black/40 border border-[#4A6F55]/50 px-2.5 py-1 rounded-lg">
                    {mins}:{secs}
                  </span>
                </div>

                {/* Payment Card + QR Payment Image */}
                <div className="ornate-frame bg-[#121714] rounded-2xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[#F3F6F4] font-bold text-sm">
                      <CreditCard className="w-4 h-4 text-[#D9C28C]" />
                      <span>ช่องทางชำระค่าบริการ (QR Payment)</span>
                    </div>
                  </div>

                  {/* QR Image Showcase */}
                  <div className="relative rounded-xl overflow-hidden border border-[#34523E] bg-black">
                    <button
                      type="button"
                      onClick={() => setQrZoomOpen(true)}
                      className="block w-full focus:outline-none group"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={PAYMENT_QR_IMAGE}
                        alt="QR Code ชำระค่าบริการ"
                        className="w-full h-auto object-cover group-hover:opacity-95 transition-opacity"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-2 bg-[#0D1410] px-3 py-2 border-t border-[#263B2E]">
                      <button
                        type="button"
                        onClick={() => setQrZoomOpen(true)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A7C9B0] hover:text-white"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        แตะเพื่อขยาย QR
                      </button>
                      <a
                        href={PAYMENT_QR_IMAGE}
                        download="payment-qr-bookingque.jpg"
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#D9C28C] hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        บันทึกรูป QR
                      </a>
                    </div>
                  </div>

                  {/* Account details & Copy */}
                  <div className="bg-[#0B0F0D] rounded-xl p-3.5 space-y-2 border border-[#223128]">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#879D8F]">รหัสคิว</span>
                      <span className="font-mono font-bold text-[#D9C28C]">
                        {activeBooking.booking_code}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#879D8F]">ธนาคาร</span>
                      <span className="font-semibold text-[#E8F0EA]">{bankName}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#879D8F]">ชื่อบัญชี</span>
                      <span className="font-semibold text-[#E8F0EA]">{bankAccountName}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#879D8F]">เลขบัญชี</span>
                      <button
                        type="button"
                        onClick={handleCopyPromptPay}
                        className="inline-flex items-center gap-1.5 font-mono font-bold text-[#CFE4D5] bg-[#1C2D22] border border-[#3B5B46] px-2.5 py-1 rounded-lg hover:bg-[#243A2C]"
                      >
                        <span>{promptPayId}</span>
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {copied && (
                      <p className="text-[11px] text-[#78C28B] text-right font-medium">
                        คัดลอกเลขบัญชีแล้ว
                      </p>
                    )}
                    <div className="pt-2 border-t border-[#1E2C23] flex justify-between items-center">
                      <span className="text-xs font-semibold text-[#B6C9BC]">ยอดที่ต้องโอน</span>
                      <span className="text-lg font-bold text-[#D9C28C]">
                        ฿{Number(activeBooking.total_price).toLocaleString("th-TH")}
                      </span>
                    </div>
                  </div>

                  {/* Slip Upload */}
                  <div>
                    <label className="block text-xs font-semibold text-[#C9D9CE] mb-2">
                      อัปโหลดสลิปโอนเงิน *
                    </label>
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#34523E] hover:border-[#6F9E7B] rounded-2xl p-5 cursor-pointer bg-[#0B0F0D] transition-colors">
                      {slipPreview ? (
                        <div className="space-y-2 text-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={slipPreview}
                            alt="สลิปโอนเงิน"
                            className="max-h-56 rounded-xl object-contain mx-auto"
                          />
                          <span className="block text-[11px] text-[#8BB896]">
                            แตะที่รูปเพื่อเปลี่ยนไฟล์สลิป
                          </span>
                        </div>
                      ) : (
                        <>
                          <Upload className="w-7 h-7 text-[#78A685] mb-2" />
                          <span className="text-xs font-semibold text-[#DCE7DF]">
                            แตะเพื่อเลือกรูปสลิปจากเครื่อง
                          </span>
                          <span className="text-[11px] text-[#778F80] mt-0.5">
                            รองรับไฟล์ JPG, PNG, WebP (ไม่เกิน 5 MB)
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
                  <div className="bg-rose-950/60 border border-rose-800/60 rounded-2xl p-4 text-center space-y-3">
                    <p className="text-xs font-semibold text-rose-200">
                      หมดเวลาชำระเงิน (15 นาที) แล้ว ระบบได้ปล่อยคิวนี้กลับสู่ระบบเรียบร้อย
                    </p>
                    <button
                      type="button"
                      onClick={resetBookingFlow}
                      className="w-full py-3 rounded-xl bg-[#4A6F55] text-white font-bold text-xs"
                    >
                      เลือกวันและเวลาจองใหม่
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitPayment}
                    className="w-full py-3.5 rounded-2xl bg-[#4A6F55] hover:bg-[#588365] disabled:bg-[#24332A] text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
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
                <div className="ornate-frame bg-[#121714] rounded-3xl p-6 text-center shadow-lg space-y-3.5">
                  <div className="w-14 h-14 rounded-full bg-[#1D3525] border border-[#5D8769] text-[#84C995] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h2 className="text-lg font-bold text-[#F3F6F4]">
                    บันทึกการจองเรียบร้อยแล้ว
                  </h2>
                  <p className="text-xs text-[#9BB2A3] leading-relaxed">
                    {lineNotified
                      ? "ระบบได้ส่งการ์ดยืนยันการจองและชำระเงินไปยังแชท LINE OA ของคุณเรียบร้อยแล้ว"
                      : "ทางร้านได้รับข้อมูลการจองและสลิปแล้ว เมื่อแอดมินตรวจสอบยอดชำระเรียบร้อย ระบบจะส่งการ์ดยืนยันคิวไปยังแชท LINE OA ของคุณทันที"}
                  </p>

                  <div className="bg-[#0B0F0D] rounded-2xl p-4 text-left space-y-2 border border-[#223128] text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">รหัสคิว</span>
                      <span className="font-mono font-bold text-[#D9C28C]">
                        {activeBooking.booking_code}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#879D8F]">สถานะ</span>
                      <StatusBadge status={activeBooking.status} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">แพ็กเกจ</span>
                      <span className="font-semibold text-[#F3F6F4] text-right max-w-[60%]">
                        {activeBooking.packages?.name}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">วันนัดหมาย</span>
                      <span className="font-semibold text-[#F3F6F4]">
                        {formatThaiDate(activeBooking.booking_date)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#879D8F]">ช่วงเวลา</span>
                      <span className="font-semibold text-[#9DC5A7]">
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
                        className="w-full py-3 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-sm font-bold"
                      >
                        กลับไปหน้าแชท LINE OA
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetBookingFlow}
                      className="w-full py-3 rounded-xl bg-[#1A241E] border border-[#2C3F33] text-[#CFE0D4] text-xs font-semibold hover:bg-[#223027]"
                    >
                      จองคิวเพิ่มอีกรายการ
                    </button>
                  </div>
                </div>
              </div>
            )}
              </>
            )}
          </div>
        )}
        </div>
      </main>

      {/* Package Full Details Popup Modal */}
      {detailPackageModal && (() => {
        const { pkg, index, imageSrc, category } = detailPackageModal;
        const palette = getPackagePalette(category, index);
        const isPng = imageSrc.endsWith(".png");
        return (
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setDetailPackageModal(null)}
          >
            <div
              className="ornate-frame relative w-full max-w-md bg-[#111713] border border-[#3B5B46] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#24352B] bg-[#0C120E]">
                <span
                  className="rounded-lg px-2.5 py-1 text-[10px] font-bold tracking-[0.14em] uppercase text-[#F5EFE0]"
                  style={{ backgroundColor: palette.pillBg }}
                >
                  {palette.badge}
                </span>
                <button
                  type="button"
                  aria-label="ปิดรายละเอียดแพ็กเกจ"
                  onClick={() => setDetailPackageModal(null)}
                  className="p-1.5 rounded-lg text-[#A7BDB0] hover:bg-white/10 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body (Scrollable) */}
              <div className="p-5 overflow-y-auto space-y-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className="w-16 h-16 shrink-0 rounded-2xl border border-[#E6D19C]/40 flex items-center justify-center p-1.5 shadow-md"
                    style={{
                      background: `linear-gradient(155deg, ${palette.boxFrom} 0%, ${palette.boxTo} 100%)`,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageSrc}
                      alt={pkg.name}
                      className={`w-full h-full ${
                        isPng ? "object-contain" : "object-cover rounded-xl"
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium text-[#8FA899]">
                      {category === "tarot"
                        ? `ไพ่ทาโรต์ • ชุดที่ ${index + 1}`
                        : `โหราศาสตร์ไทย • แพ็กเกจที่ ${index + 1}`}
                    </div>
                    <h3 className="text-base font-bold text-[#F3E9D2] leading-snug mt-0.5">
                      {pkg.name}
                    </h3>
                    <div className="flex items-center gap-3 mt-1.5 text-xs">
                      <span className="font-bold text-[#E6D19C] text-sm">
                        ฿{Number(pkg.price).toLocaleString("th-TH")}
                      </span>
                      <span className="text-[#9BB0A3] flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#78A685]" />
                        {pkg.duration_minutes} นาที
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-[#0B0F0D] border border-[#223128] rounded-2xl p-4 space-y-1.5">
                  <div className="text-[11px] font-bold text-[#D9C28C]">
                    รายละเอียดแพ็กเกจ
                  </div>
                  <p className="text-xs text-[#DCE7DF] leading-relaxed whitespace-pre-line">
                    {pkg.description || "ไม่มีรายละเอียดเพิ่มเติม"}
                  </p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-4 bg-[#0C120E] border-t border-[#24352B] flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDetailPackageModal(null)}
                  className="px-4 py-3 rounded-xl bg-[#1D2821] border border-[#2E4235] text-[#CFE0D4] text-xs font-semibold hover:bg-[#25332A]"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPackage(pkg);
                    setErrorMsg(null);
                    setDetailPackageModal(null);
                    setStep(2);
                  }}
                  className="flex-1 py-3 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  เลือกแพ็กเกจนี้ ({pkg.duration_minutes} นาที • ฿
                  {Number(pkg.price).toLocaleString("th-TH")})
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Course Full Details Popup Modal */}
      {detailCourseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailCourseModal(null)}
        >
          <div
            className="ornate-frame relative w-full max-w-md bg-[#111713] border border-[#3B5B46] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#24352B] bg-[#0C120E]">
              <span className="rounded-lg px-2.5 py-1 text-[10px] font-bold tracking-[0.14em] uppercase bg-[#284231] text-[#D9C28C]">
                ARMKANGHORA ACADEMY
              </span>
              <button
                type="button"
                aria-label="ปิดรายละเอียดหลักสูตร"
                onClick={() => setDetailCourseModal(null)}
                className="p-1.5 rounded-lg text-[#A7BDB0] hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#F3E9D2]">{detailCourseModal.title}</h3>
                {detailCourseModal.subtitle && (
                  <p className="text-xs text-[#8FA899] mt-0.5">{detailCourseModal.subtitle}</p>
                )}
              </div>
              <div className="bg-[#0B0F0D] border border-[#223128] rounded-2xl p-4 space-y-2 text-xs">
                <div className="font-bold text-[#D9C28C]">รายละเอียดหลักสูตร</div>
                <p className="text-[#DCE7DF] leading-relaxed whitespace-pre-line">
                  {detailCourseModal.description}
                </p>
                <div className="pt-2 border-t border-[#1E2C23] space-y-1 text-[#9DD1AB] font-semibold">
                  <div>{detailCourseModal.duration_label}</div>
                  <div>
                    เรียนครั้งละ {+(detailCourseModal.minutes_per_session / 60).toFixed(1)} ชั่วโมง (
                    {detailCourseModal.minutes_per_session} นาที)
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 bg-[#0C120E] border-t border-[#24352B] flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDetailCourseModal(null)}
                className="px-4 py-3 rounded-xl bg-[#1D2821] text-[#CFE0D4] text-xs font-semibold"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCourse(detailCourseModal);
                  setDetailCourseModal(null);
                  setErrorMsg(null);
                }}
                className="flex-1 py-3 rounded-xl bg-[#4A6F55] hover:bg-[#588365] text-white text-xs font-bold"
              >
                ลงทะเบียนเรียนหลักสูตรนี้
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Lightbox Zoom Modal */}
      {qrZoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="relative w-full max-w-md bg-[#111713] border border-[#3B5B46] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#24352B]">
              <span className="text-xs font-bold text-[#D9C28C]">QR Code ชำระค่าบริการ</span>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setQrZoomOpen(false)}
                className="p-1 rounded-lg text-[#A7BDB0] hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={PAYMENT_QR_IMAGE}
              alt="QR Code ชำระค่าบริการขนาดเต็ม"
              className="w-full h-auto object-contain"
            />
            <div className="p-3 bg-[#0C120E] flex items-center justify-between gap-2">
              <a
                href={PAYMENT_QR_IMAGE}
                download="payment-qr-bookingque.jpg"
                className="flex-1 py-2.5 rounded-xl bg-[#4A6F55] text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                บันทึกรูป QR ลงเครื่อง
              </a>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#1D2821] text-[#CFE0D4] text-xs font-semibold"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
