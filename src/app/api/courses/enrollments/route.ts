import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { verifyLineCustomer } from "@/lib/line-auth";
import {
  detectImageType,
  enforceRateLimit,
  normalizeAndValidatePhone,
} from "@/lib/security";
import { notifyCourseEnrollment } from "@/lib/line";
import { CourseEnrollmentRecord } from "@/lib/types";

const MAX_SLIP_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_FORM_FILL_MS = 1200;

function generateEnrollmentCode(): string {
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  const now = new Date();
  const yy = String(now.getFullYear()).slice(2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `CRS-${yy}${mm}${dd}-${rand}`;
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    namespace: "customer-enrollments-get",
    limit: 30,
    windowMs: 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enrollments: [] });
  }

  const auth = await verifyLineCustomer(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: auth.message },
      { status: auth.status }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("course_enrollments")
      .select("*, courses(*)")
      .eq("line_user_id", auth.user.userId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      if (error.message?.includes("course_enrollments") || error.code === "42P01") {
        return NextResponse.json({ enrollments: [] });
      }
      throw error;
    }

    return NextResponse.json({ enrollments: data || [] });
  } catch (err) {
    console.error("[GET /api/courses/enrollments]", err);
    return NextResponse.json(
      { error: "FAILED", message: "ไม่สามารถโหลดข้อมูลคอร์สเรียนได้" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    namespace: "customer-enrollments-create",
    limit: 6,
    windowMs: 10 * 60_000,
    blockDurationMs: 10 * 60_000,
  });
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "ยังไม่ได้ตั้งค่า Supabase" },
      { status: 503 }
    );
  }

  const auth = await verifyLineCustomer(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: auth.message },
      { status: auth.status }
    );
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "SLIP_REQUIRED", message: "กรุณาแนบสลิปโอนเงิน" },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const courseId = String(formData.get("courseId") || "");
    const customerName = String(formData.get("customerName") || "").trim();
    const customerPhoneRaw = String(formData.get("customerPhone") || "");
    const customerNote = String(formData.get("customerNote") || "").trim();
    const lineDisplayName = String(formData.get("lineDisplayName") || "");
    const linePictureUrl = String(formData.get("linePictureUrl") || "");
    const website = String(formData.get("website") || "");
    const formStartedAt = Number(formData.get("formStartedAt") || "0");
    const slip = formData.get("slip");

    if (website.trim().length > 0) {
      return NextResponse.json({ error: "BOT_DETECTED" }, { status: 403 });
    }
    if (formStartedAt > 0 && Date.now() - formStartedAt < MIN_FORM_FILL_MS) {
      return NextResponse.json(
        { error: "TOO_FAST", message: "กรุณาตรวจสอบข้อมูลให้ครบถ้วนก่อนกดยืนยัน" },
        { status: 429 }
      );
    }

    if (!courseId || !/^[0-9a-f-]{36}$/i.test(courseId)) {
      return NextResponse.json({ error: "INVALID_COURSE", message: "กรุณาเลือกหลักสูตร" }, { status: 400 });
    }
    if (customerName.length < 1 || customerName.length > 100) {
      return NextResponse.json(
        { error: "INVALID_NAME", message: "กรุณากรอกชื่อผู้สมัคร (ไม่เกิน 100 ตัวอักษร)" },
        { status: 400 }
      );
    }
    const cleanPhone = normalizeAndValidatePhone(customerPhoneRaw);
    if (!cleanPhone) {
      return NextResponse.json(
        { error: "INVALID_PHONE", message: "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (9-10 หลัก ขึ้นต้นด้วย 0)" },
        { status: 400 }
      );
    }

    if (!(slip instanceof File) || slip.size === 0) {
      return NextResponse.json(
        { error: "SLIP_REQUIRED", message: "กรุณาแนบไฟล์รูปสลิปโอนเงิน" },
        { status: 400 }
      );
    }
    if (slip.size > MAX_SLIP_SIZE_BYTES) {
      return NextResponse.json(
        { error: "SLIP_TOO_LARGE", message: "ขนาดไฟล์สลิปต้องไม่เกิน 5 MB" },
        { status: 413 }
      );
    }

    const bytes = new Uint8Array(await slip.arrayBuffer());
    const detected = detectImageType(bytes);
    if (!detected) {
      return NextResponse.json(
        { error: "INVALID_IMAGE", message: "รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP เท่านั้น" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // Load course
    const { data: course, error: courseErr } = await supabase
      .from("courses")
      .select("*")
      .eq("id", courseId)
      .eq("is_active", true)
      .single();

    if (courseErr || !course) {
      return NextResponse.json(
        { error: "COURSE_NOT_FOUND", message: "ไม่พบหลักสูตรที่เลือก" },
        { status: 404 }
      );
    }

    const enrollmentCode = generateEnrollmentCode();
    const fileName = `${enrollmentCode}-${Date.now()}.${detected.ext}`;

    const { error: uploadError } = await supabase.storage
      .from("payment-slips")
      .upload(fileName, Buffer.from(bytes), {
        contentType: detected.mime,
        upsert: false,
      });

    if (uploadError) {
      console.error("[Course Slip Upload Error]", uploadError);
      return NextResponse.json(
        { error: "SLIP_UPLOAD_FAILED", message: "ไม่สามารถอัปโหลดสลิปได้ กรุณาลองใหม่" },
        { status: 500 }
      );
    }

    const minutesPerSession =
      Number(course.minutes_per_session) > 0
        ? Number(course.minutes_per_session)
        : Math.max(30, Math.round((Number(course.total_hours) * 60) / Number(course.total_sessions)));

    const { data: created, error: createError } = await supabase
      .from("course_enrollments")
      .insert({
        enrollment_code: enrollmentCode,
        course_id: course.id,
        customer_name: customerName,
        customer_phone: cleanPhone,
        customer_note: customerNote.slice(0, 500),
        line_user_id: auth.user.userId,
        line_display_name: auth.user.displayName || lineDisplayName.slice(0, 100),
        line_picture_url: auth.user.pictureUrl || linePictureUrl.slice(0, 500),
        total_price: course.price,
        sessions_total: course.total_sessions,
        sessions_used: 0,
        minutes_per_session: minutesPerSession,
        status: "awaiting_verification",
        slip_url: fileName,
        paid_at: new Date().toISOString(),
      })
      .select("*, courses(*)")
      .single();

    if (createError) throw createError;

    const lineResult = await notifyCourseEnrollment(
      created as CourseEnrollmentRecord,
      "payment_submitted"
    );

    return NextResponse.json(
      {
        enrollment: created,
        adminNotified: lineResult.adminNotified,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/courses/enrollments]", err);
    return NextResponse.json(
      { error: "FAILED", message: "ไม่สามารถบันทึกการสมัครเรียนได้" },
      { status: 500 }
    );
  }
}
