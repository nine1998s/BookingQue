import { NextRequest, NextResponse } from "next/server";
import {
  clearAdminSessionCookie,
  createAdminSessionToken,
  isAdminPinConfigured,
  setAdminSessionCookie,
  verifyAdminRequest,
  verifyRawAdminPin,
} from "@/lib/admin-auth";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/security";

export async function GET(req: NextRequest) {
  return NextResponse.json({
    authenticated: verifyAdminRequest(req),
  });
}

export async function POST(req: NextRequest) {
  if (!isAdminPinConfigured()) {
    return NextResponse.json(
      {
        error: "ADMIN_PIN_NOT_CONFIGURED",
        message: "ยังไม่ได้ตั้งค่า ADMIN_PIN บนเซิร์ฟเวอร์",
      },
      { status: 503 }
    );
  }

  const ip = getClientIp(req);
  const limitCheck = checkRateLimit({
    namespace: "admin-login-fail",
    identifier: ip,
    limit: 5,
    windowMs: 15 * 60_000,
    blockDurationMs: 15 * 60_000,
  });

  if (!limitCheck.allowed) {
    return NextResponse.json(
      {
        error: "TOO_MANY_ATTEMPTS",
        message: `กรอกรหัสผ่านผิดหลายครั้งเกินไป กรุณารอ ${Math.ceil(limitCheck.retryAfterSeconds / 60)} นาทีแล้วลองใหม่`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limitCheck.retryAfterSeconds) },
      }
    );
  }

  try {
    const body = await req.json();
    const pin = typeof body?.pin === "string" ? body.pin : "";

    if (!verifyRawAdminPin(pin)) {
      return NextResponse.json(
        { error: "INVALID_PIN", message: "รหัส PIN ไม่ถูกต้อง" },
        { status: 401 }
      );
    }

    // Clear failed-attempt counter on successful login
    resetRateLimit("admin-login-fail", ip);

    const token = createAdminSessionToken();
    const res = NextResponse.json({ authenticated: true });
    setAdminSessionCookie(res, token);
    return res;
  } catch {
    return NextResponse.json(
      { error: "BAD_REQUEST", message: "ข้อมูลไม่ถูกต้อง" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  clearAdminSessionCookie(res);
  return res;
}
