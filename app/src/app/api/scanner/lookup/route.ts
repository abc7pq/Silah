import { NextResponse } from "next/server";
import { cleanScanCode } from "@/lib/ids";
import { currentScanner } from "@/lib/auth";
import { codeProblem, dailyBlock, describe, findCards, maskCard, scannerPerms, viewFor, type ScanCard } from "@/lib/scanner";
import { deniedMessage } from "@/lib/permissions";
import { configFromRow } from "@/lib/cardModel";
import { latinDigits } from "@/lib/digits";
import { loadStampLife } from "@/components/customer/server";
import { jsonBody } from "@/lib/http";
import { hit, tooMany } from "@/lib/rateLimit";

// shown verbatim on the kiosk screen: the customer's words (the card calls the text under the barcode «رقم البطاقة»)
const KIOSK_CODE_ONLY = "في الكشك لا يمكن البحث بالجوال أو الاسم. امسح الباركود أو اكتب رقم البطاقة الذي تحته كاملا.";
const PHONE_NEEDS_PERMISSION = "البحث بالجوال يحتاج صلاحية «رؤية بيانات العملاء». امسح الباركود أو اطلب رقم البطاقة المكتوب تحته.";

/** Typed digits that look like a phone number rather than (part of) a serial: 9–12 digits, a Saudi mobile form. */
function looksLikePhone(text: string) {
  const t = latinDigits(text).trim();
  if (!/^[\d\s+()-]+$/.test(t)) return false;
  const d = t.replace(/\D/g, "");
  return /^(?:05\d{8}|5\d{8}|9665\d{8}|009665\d{8})$/.test(d) || (t.startsWith("+") && d.length >= 9 && d.length <= 15);
}

// Always 200 for "no match" so live search while typing does not produce failed requests.
// body { q, scan?: true, kiosk?: true } — scan: the text came from the camera; a no-match then says WHY (other business /
// not a loyalty card / unknown serial) in `problem` so the cashier knows what to tell the customer.
// kiosk: the customer-facing tablet — whole serial or scanned code only, cards always masked (`kiosk: true` on each).
export async function POST(req: Request) {
  const s = await currentScanner();
  if (!s) return NextResponse.json({ cards: [], error: "سجّل الدخول أولا" }, { status: 401 });
  // per scanner account: generous for a busy counter (live search sends one per keystroke), but no unlimited lookups
  // (review 2026-12-12: the only scanner route without a limit)
  const lim = hit(`scan-lookup:${s.merchant.id}:${s.manager?.id ?? "owner"}`, 600, 60e3);
  if (!lim.ok) {
    const { body, init } = tooMany(lim.retryAfterSec);
    return NextResponse.json({ cards: [], ...body }, init);
  }
  const { q, scan, kiosk: kioskFlag } = await jsonBody(req);
  const text = String(q ?? "");
  // the server-side kiosk session (round 17C) is a kiosk whatever the request says
  const kiosk = s.kiosk || kioskFlag === true;
  // without «رؤية بيانات العملاء»: find by serial / scanned code only, and the card comes back masked
  const perms = scannerPerms(s);
  const codeOnly = kiosk || !perms.includes("customers");
  const rows = await findCards(s.merchant.id, text, { codeOnly, exact: kiosk });
  if (!rows.length) {
    const typed = latinDigits(text).trim();
    const isCodeLike = /^[\d\s-]+$/.test(typed) || /\/(app|p)\//.test(typed) || !!cleanScanCode(typed);
    if (kiosk && scan !== true && typed.length >= 2 && (!isCodeLike || looksLikePhone(typed)))
      return NextResponse.json({ cards: [], denied: "kiosk", error: KIOSK_CODE_ONLY });
    if (codeOnly && scan !== true && typed.length >= 2 && !isCodeLike && !kiosk)
      return NextResponse.json({ cards: [], denied: "customers", error: `${deniedMessage("customers")} ابحث برقم البطاقة أو امسح الباركود.` });
    // a phone typed by staff who may not search by phone: say so instead of "not found" (the customer may well exist)
    if (codeOnly && !kiosk && scan !== true && looksLikePhone(typed))
      return NextResponse.json({ cards: [], denied: "customers", error: PHONE_NEEDS_PERMISSION });
    const problem = await codeProblem(s.merchant.id, text, scan === true, { codeOnly });
    return NextResponse.json({
      cards: [],
      problem,
      error:
        scan === true || problem.reason !== "unknown"
          ? problem.title
          : codeOnly
            ? "لم يتم العثور على بطاقة بهذا الرقم"
            : "لم يتم العثور على بطاقة بهذا الرقم أو الاسم أو الجوال أو البريد",
    });
  }
  const view = (c: ScanCard): ScanCard => (kiosk ? { ...maskCard(c), kiosk: true } : viewFor(perms)(c));
  const cards = await Promise.all(
    rows.map(async (r) => {
      const cfg = configFromRow(r.card);
      return view(describe(r, await loadStampLife(r, cfg), await dailyBlock(r, cfg)));
    }),
  );
  return NextResponse.json({ cards });
}
