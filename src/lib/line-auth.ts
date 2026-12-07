import { NextRequest } from "next/server";

const LINE_VERIFY_ENDPOINT = "https://api.line.me/oauth2/v2.1/verify";

export interface VerifiedLineUser {
  userId: string;
  displayName?: string;
  pictureUrl?: string;
  isDemo: boolean;
}

interface LineVerifyResponse {
  sub?: string;
  name?: string;
  picture?: string;
  exp?: number;
  error?: string;
  error_description?: string;
}

/**
 * Resolve LINE Login Channel ID from env or from NEXT_PUBLIC_LIFF_ID prefix (e.g. "2001234567-xxxx" -> "2001234567").
 */
function getLineLoginChannelId(): string | null {
  if (process.env.LINE_LOGIN_CHANNEL_ID) {
    return process.env.LINE_LOGIN_CHANNEL_ID.trim();
  }
  const liffId = process.env.NEXT_PUBLIC_LIFF_ID?.trim();
  if (liffId && liffId.includes("-")) {
    return liffId.split("-")[0];
  }
  return null;
}

export function isDemoModeAllowed(): boolean {
  if (process.env.ALLOW_DEMO_MODE === "true") return true;
  // Allow local preview ONLY when LIFF is not configured AND not running in production
  return !process.env.NEXT_PUBLIC_LIFF_ID && process.env.NODE_ENV !== "production";
}

/**
 * Verify customer identity from Authorization: Bearer <LINE_ID_TOKEN>.
 * - In production (when LIFF is configured), a real, cryptographically verified LINE ID Token is REQUIRED.
 * - Prevents attackers/bots from spoofing another user's lineUserId or calling APIs externally.
 */
export async function verifyLineCustomer(
  req: NextRequest
): Promise<{ ok: true; user: VerifiedLineUser } | { ok: false; status: number; message: string }> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const channelId = getLineLoginChannelId();

  // If no LINE token was supplied
  if (!token) {
    if (isDemoModeAllowed()) {
      return {
        ok: true,
        user: {
          userId: "U_DEMO_LOCAL_USER",
          displayName: "ผู้ทดสอบระบบ (Preview Mode)",
          isDemo: true,
        },
      };
    }
    return {
      ok: false,
      status: 401,
      message: "กรุณาเปิดหน้าจองคิวผ่านแอป LINE OA เพื่อยืนยันตัวตน",
    };
  }

  if (!channelId) {
    return {
      ok: false,
      status: 503,
      message: "ระบบยังไม่ได้ตั้งค่า LINE Login Channel ID",
    };
  }

  try {
    const params = new URLSearchParams({
      id_token: token,
      client_id: channelId,
    });

    const res = await fetch(LINE_VERIFY_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      cache: "no-store",
    });

    const data = (await res.json()) as LineVerifyResponse;
    if (!res.ok || !data.sub) {
      return {
        ok: false,
        status: 401,
        message: "เซสชัน LINE หมดอายุหรือไม่ถูกต้อง กรุณาปิดแล้วเปิดหน้าจองคิวใหม่อีกครั้ง",
      };
    }

    return {
      ok: true,
      user: {
        userId: data.sub,
        displayName: data.name,
        pictureUrl: data.picture,
        isDemo: false,
      },
    };
  } catch (err) {
    console.error("[LINE Verify Error]", err);
    return {
      ok: false,
      status: 502,
      message: "ไม่สามารถตรวจสอบตัวตนกับ LINE ได้ชั่วคราว กรุณาลองใหม่",
    };
  }
}
