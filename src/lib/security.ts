import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RateLimitOptions } from "./rate-limit";

const BLOCKED_BOT_UA_PATTERNS = [
  /curl\//i,
  /wget\//i,
  /python-requests/i,
  /python-urllib/i,
  /aiohttp/i,
  /scrapy/i,
  /httpclient/i,
  /go-http-client/i,
  /postmanruntime/i,
  /insomnia/i,
  /headlesschrome/i,
  /phantomjs/i,
  /selenium/i,
  /playwright/i,
  /puppeteer/i,
];

/**
 * Extract best-effort client IP from reverse proxy headers (Vercel / Cloudflare / Nginx).
 */
export function getClientIp(req: NextRequest): string {
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  return "unknown";
}

/**
 * Build allowed origins for same-origin API enforcement.
 */
function getAllowedOrigins(req: NextRequest): Set<string> {
  const allowed = new Set<string>();
  allowed.add(req.nextUrl.origin);

  const host = req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || (req.nextUrl.protocol.replace(":", "") || "https");
  if (host) {
    allowed.add(`${proto}://${host}`);
  }

  const extra = process.env.ALLOWED_ORIGINS || "";
  for (const raw of extra.split(",")) {
    const trimmed = raw.trim().replace(/\/$/, "");
    if (trimmed) allowed.add(trimmed);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (appUrl) allowed.add(appUrl);

  return allowed;
}

/**
 * Verify request originates from our own web app (blocks external cross-site requests & raw scripts).
 */
export function verifyRequestOrigin(
  req: NextRequest,
  options?: { requireOriginHeader?: boolean }
): { ok: true } | { ok: false; reason: string } {
  const method = req.method.toUpperCase();
  const isMutating = method === "POST" || method === "PATCH" || method === "PUT" || method === "DELETE";
  const requireOrigin = options?.requireOriginHeader ?? isMutating;

  // 1. Block cross-site browser requests via Sec-Fetch-Site
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return { ok: false, reason: "CROSS_SITE_BLOCKED" };
  }

  const allowedOrigins = getAllowedOrigins(req);
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");

  // 2. Check Origin header
  if (origin) {
    if (!allowedOrigins.has(origin)) {
      return { ok: false, reason: "INVALID_ORIGIN" };
    }
    return { ok: true };
  }

  // 3. Fallback to Referer header
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!allowedOrigins.has(refOrigin)) {
        return { ok: false, reason: "INVALID_REFERER" };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "MALFORMED_REFERER" };
    }
  }

  // 4. Reject origin-less mutating requests (e.g. curl / external bot scripts)
  if (requireOrigin) {
    return { ok: false, reason: "MISSING_ORIGIN" };
  }

  return { ok: true };
}

/**
 * Basic bot User-Agent detection (enforced in production or when BLOCK_BOT_UA=true).
 */
export function isSuspiciousBot(req: NextRequest): boolean {
  const enforce =
    process.env.NODE_ENV === "production" || process.env.BLOCK_BOT_UA === "true";
  if (!enforce) return false;

  const ua = req.headers.get("user-agent") || "";
  if (ua.trim().length < 10) return true;
  return BLOCKED_BOT_UA_PATTERNS.some((pattern) => pattern.test(ua));
}

/**
 * Helper to apply rate limit and return a 429 NextResponse if exceeded.
 */
export function enforceRateLimit(
  req: NextRequest,
  config: Omit<RateLimitOptions, "identifier"> & { identifier?: string }
): NextResponse | null {
  const identifier = config.identifier || getClientIp(req);
  const result = checkRateLimit({ ...config, identifier });

  if (!result.allowed) {
    return NextResponse.json(
      {
        error: "RATE_LIMITED",
        message: `มีการส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง (${result.retryAfterSeconds} วินาที)`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(result.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }
  return null;
}

/**
 * Validate uploaded image file using magic bytes (never trust MIME or filename alone).
 */
export function detectImageType(buffer: Uint8Array): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

/**
 * Validate Thai phone number (9-10 digits after stripping spaces/dashes).
 */
export function normalizeAndValidatePhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, "");
  if (!/^0\d{8,9}$/.test(digits)) {
    return null;
  }
  return digits;
}
