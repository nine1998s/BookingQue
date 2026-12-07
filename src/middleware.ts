import { NextRequest, NextResponse } from "next/server";
import {
  enforceRateLimit,
  isSuspiciousBot,
  verifyRequestOrigin,
} from "@/lib/security";

const MAX_CONTENT_LENGTH_BYTES = 6 * 1024 * 1024; // 6 MB (allows up to 5 MB slip + multipart overhead)

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // Cron endpoints are called server-to-server (e.g. Vercel Cron / cron-job.org)
  // and enforce their own CRON_SECRET bearer check.
  if (pathname.startsWith("/api/cron/")) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  }

  // 1. Block known automated bot / script User-Agents in production
  if (isSuspiciousBot(req)) {
    return NextResponse.json(
      { error: "BOT_BLOCKED", message: "ไม่อนุญาตให้เข้าถึงระบบผ่านสคริปต์อัตโนมัติ" },
      { status: 403 }
    );
  }

  // 2. Block oversized request bodies early
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_CONTENT_LENGTH_BYTES) {
    return NextResponse.json(
      { error: "PAYLOAD_TOO_LARGE", message: "ขนาดข้อมูลเกินที่ระบบกำหนด" },
      { status: 413 }
    );
  }

  // 3. Enforce same-origin / prevent external cross-site API calls
  // Mutating requests MUST carry a matching Origin/Referer.
  // Sensitive GETs (/api/bookings, /api/admin/*) also block cross-site calls.
  const originCheck = verifyRequestOrigin(req);
  if (!originCheck.ok) {
    return NextResponse.json(
      {
        error: originCheck.reason,
        message: "ไม่อนุญาตให้เรียกใช้งาน API จากแหล่งภายนอก",
      },
      { status: 403 }
    );
  }

  // 4. Global IP rate limit across all API endpoints
  const rateLimitResponse = enforceRateLimit(req, {
    namespace: "global-api",
    limit: 120,
    windowMs: 60_000,
  });
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const res = NextResponse.next();
  res.headers.set("Cache-Control", "no-store, max-age=0");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

export const config = {
  matcher: ["/api/:path*"],
};
