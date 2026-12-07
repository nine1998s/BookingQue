"use client";

import { useEffect, useState } from "react";
import { LineProfile } from "@/lib/types";

interface UseLiffReturn {
  profile: LineProfile | null;
  idToken: string | null;
  ready: boolean;
  inClient: boolean;
  error: string | null;
  closeWindow: () => void;
}

const DEMO_PROFILE: LineProfile = {
  userId: "U_DEMO_LOCAL_USER",
  displayName: "ผู้ทดสอบระบบ (Preview Mode)",
  isMock: true,
};

export function useLiff(): UseLiffReturn {
  const [profile, setProfile] = useState<LineProfile | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [inClient, setInClient] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;

    async function init() {
      if (!liffId) {
        if (active) {
          setProfile(DEMO_PROFILE);
          setIdToken(null);
          setReady(true);
        }
        return;
      }

      try {
        const liffModule = await import("@line/liff");
        const liff = liffModule.default;

        await liff.init({ liffId });

        if (!liff.isLoggedIn()) {
          if (liff.isInClient()) {
            liff.login();
            return;
          } else {
            // Allow viewing packages in external browser; API mutations will require LINE login in production
            if (active) {
              setProfile(DEMO_PROFILE);
              setIdToken(null);
              setReady(true);
            }
            return;
          }
        }

        const p = await liff.getProfile();
        const token = liff.getIDToken();
        if (active) {
          setInClient(liff.isInClient());
          setIdToken(token || null);
          setProfile({
            userId: p.userId,
            displayName: p.displayName,
            pictureUrl: p.pictureUrl,
            isMock: false,
          });
          setReady(true);
        }
      } catch (err) {
        console.error("[LIFF init error]", err);
        if (active) {
          setError("ไม่สามารถเชื่อมต่อ LINE LIFF ได้ กำลังใช้งานในโหมดทดสอบ");
          setProfile(DEMO_PROFILE);
          setIdToken(null);
          setReady(true);
        }
      }
    }

    init();
    return () => {
      active = false;
    };
  }, []);

  const closeWindow = async () => {
    try {
      const liffModule = await import("@line/liff");
      if (liffModule.default.isInClient()) {
        liffModule.default.closeWindow();
      }
    } catch {
      // ignore outside LIFF
    }
  };

  return { profile, idToken, ready, inClient, error, closeWindow };
}
