import { NextResponse } from "next/server";
import { currentScanner, loginScanner } from "@/lib/auth";
import { scannerPerms } from "@/lib/scanner";

/**
 * POST — start kiosk mode on this device (round 17C). The scanner session becomes a kiosk session: earn only, code
 * lookups only, masked cards, and this browser is signed out of the dashboard. Leaving goes through
 * POST /api/scanner/verify with the account's (or the owner's) password, which restores a normal scanner session.
 */
export async function POST() {
  const s = await currentScanner();
  if (!s) return NextResponse.json({ ok: false, error: "سجّل الدخول أولا" }, { status: 401 });
  if (s.kiosk) return NextResponse.json({ ok: true });
  if (!scannerPerms(s).includes("earn")) return NextResponse.json({ ok: false, error: "وضع الكشك يحتاج صلاحية «إضافة الأختام والنقاط»" }, { status: 403 });
  await loginScanner(s.manager?.id ?? s.merchant.id, s.merchant.id, { kiosk: true });
  return NextResponse.json({ ok: true });
}
