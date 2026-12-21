import { NextResponse } from "next/server";
import { impersonatedMerchantId } from "@/lib/admin";
import { currentScanner, loginScanner } from "@/lib/auth";
import { scannerPerms } from "@/lib/scanner";

/** Refusal while this browser holds the «opened from /admin» marker (review 2026-12-21C, AUTHZ-3). */
const KIOSK_FROM_ADMIN = "وضع الكشك غير متاح أثناء فتح لوحة التاجر من الإدارة.";

/**
 * POST — start kiosk mode on this device (round 17C). The scanner session becomes a kiosk session: earn only, code
 * lookups only, masked cards, and this browser is signed out of the dashboard. Leaving goes through
 * POST /api/scanner/verify with the account's (or the owner's) password, which restores a normal scanner session.
 */
export async function POST() {
  const s = await currentScanner();
  if (!s) return NextResponse.json({ ok: false, error: "سجّل الدخول أولا" }, { status: 401 });
  if (s.kiosk) return NextResponse.json({ ok: true });
  // a dashboard opened from /admin lasts 2 hours; a kiosk session lasts 30 days and outlives the admin sign-out, so
  // none is minted from it (review 2026-12-21C, AUTHZ-3)
  if ((await impersonatedMerchantId())) return NextResponse.json({ ok: false, error: KIOSK_FROM_ADMIN }, { status: 403 });
  if (!scannerPerms(s).includes("earn")) return NextResponse.json({ ok: false, error: "وضع الكشك يحتاج صلاحية «إضافة الأختام والنقاط»" }, { status: 403 });
  await loginScanner(s.manager?.id ?? s.merchant.id, s.merchant.id, { kiosk: true });
  return NextResponse.json({ ok: true });
}
