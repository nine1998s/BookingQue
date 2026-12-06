import { NextRequest } from "next/server";

export function verifyAdminPin(req: NextRequest): boolean {
  const expected = process.env.ADMIN_PIN || "123456";
  const provided = req.headers.get("x-admin-pin");
  return provided === expected;
}
