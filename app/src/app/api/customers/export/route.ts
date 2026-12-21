import { db } from "@/lib/db";
import { currentMerchant } from "@/lib/auth";
import { customFieldLabels, isInternalKey, loadList } from "@/components/customers/query";
import { sourceLabel } from "@/lib/sources";
import { maskPhone } from "@/lib/phone";
import { riyadhDateKey } from "@/lib/pushRules";

// spreadsheet formula guard: a cell starting with = @ or with + / - not followed by a plain number gets a leading apostrophe
const safe = (v: string) => (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^[+-]?\d+(\.\d+)?$/.test(v)) ? `'${v}` : v);
// a phone number as spreadsheet TEXT: Excel reads a bare +9665XXXXXXXX as the number 9.665E+11 and drops the «+»
// (review 2026-12-21, MDE-7); the explicit string formula survives opening and re-saving, and re-imports as typed
const PHONE_FORMULA = /^="\+?\d[\d ]*"$/;
export const phoneCell = (p: string) => (p ? `="${p}"` : "");
const esc = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(PHONE_FORMULA.test(s) ? s : safe(s)).replace(/"/g, '""')}"`;
};
const VIA: Record<string, string> = { apple: "Apple Wallet", google: "Google Wallet", pwa: "تطبيق ويب" };
const GENDER: Record<string, string> = { m: "ذكر", f: "أنثى" };

/** CSV of the customers matching the same params as the list page (q, pill, rules, saved). */
export async function GET(req: Request) {
  const m = await currentMerchant();
  if (!m) return new Response("unauthorized", { status: 401 });
  const u = new URL(req.url).searchParams;
  const list = await loadList(m.id, { q: u.get("q") ?? undefined, pill: u.get("pill") ?? undefined, rules: u.get("rules") ?? undefined, saved: u.get("saved") ?? undefined, sort: u.get("sort") ?? undefined });
  // a long id list would pass Postgres's bind-parameter limit: past a few thousand rows read the merchant's cards instead
  const scope = list.rows.length > 5000 ? { card: { merchantId: m.id } } : { customerId: { in: list.rows.map((r) => r.id) } };
  const cards = await db.customerCard.findMany({ where: scope, select: { customerId: true, code: true, card: { select: { name: true } } } });
  // grouped once (review 2026-12-21C, PERF-2: a filter over every card per row was customers × cards on the event loop)
  const byCustomer = new Map<string, typeof cards>();
  for (const c of cards) {
    const l = byCustomer.get(c.customerId);
    if (l) l.push(c);
    else byCustomer.set(c.customerId, [c]);
  }
  const labels = await customFieldLabels(m.id);
  // merchant setting «إخفاء أرقام الجوال في التصدير» (default off: full numbers, the merchant owns this data)
  const maskPhones = (() => {
    try {
      return !!JSON.parse(m.settings || "{}").exportMaskPhones;
    } catch {
      return false;
    }
  })();
  const customKeys = [...new Set(list.rows.flatMap((r) => Object.keys(r.extra).filter((k) => !isInternalKey(k))))];
  const head = ["الاسم", "الجوال", "البريد", "الجنس", "الميلاد", "تاريخ الإضافة", "المصدر", "مصدر UTM (القيمة الأصلية)", "وسيط UTM", "حملة UTM", "الجهاز", "التثبيت", "البطاقات", "الأرقام التسلسلية", "الزيارات", "مجموع المشتريات", "شريحة RFM", "التقييم", "موافقة تسويقية", ...customKeys.map((k) => labels[k] ?? k)];
  const lines = list.rows.map((r) => {
    const cc = byCustomer.get(r.id) ?? [];
    return [
      r.name, maskPhones ? maskPhone(r.phone) : phoneCell(r.phone), r.email, GENDER[r.gender] ?? "", r.birthday, riyadhDateKey(r.createdAt) /* the Riyadh day, as the dashboard shows it (QA 2026-12-08: was UTC) */, sourceLabel(r.utmSource), r.utmSource, r.utmMedium, r.utmCampaign, r.device === "—" ? "" : r.device,
      r.installedVias.map((v) => VIA[v] ?? v).join(" | ") || "غير مثبتة", cc.map((x) => x.card.name).join(" | "), cc.map((x) => x.code).join(" | "),
      r.visits, r.totalSpend, r.rfm, r.rating === null ? "" : r.rating.toFixed(1), r.marketing ? "نعم" : "لا", ...customKeys.map((k) => r.extra[k] ?? ""),
    ]
      .map(esc)
      .join(",");
  });
  return new Response("﻿" + [head.map(esc).join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="silah-customers-${riyadhDateKey(new Date())}.csv"` },
  });
}
