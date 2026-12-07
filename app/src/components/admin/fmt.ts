import { accessOf } from "@/lib/access";

/** Riyadh date / time for the admin tables (Latin digits, like the rest of the dashboard's numbers). */
export const dt = (d: Date | null | undefined) =>
  d ? d.toLocaleString("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
export const dOnly = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }) : "—");
export const num = (n: number) => n.toLocaleString("en-US");

/** Page number and size from search params (size 10–100, default 25). */
export function paging(sp: Record<string, string | string[] | undefined>, def = 25) {
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const size = Math.min(100, Math.max(10, Math.floor(Number(sp.size) || def)));
  return { page, size, skip: (page - 1) * size };
}

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v ?? "").trim();

/** Merchant status for the tables: suspended, trial (days left), subscribed (until), grace, or stopped (locked). */
export function merchantStatus(m: { suspendedAt: Date | null; trial: boolean; trialEndsAt: Date | null; paidUntil: Date | null }, now = Date.now()): { label: string; tone: string } {
  if (m.suspendedAt) return { label: "موقوف", tone: "bd-red" };
  const a = accessOf(m, now);
  switch (a.state) {
    case "trial":
      return { label: `تجربة · ${a.daysLeft} يوم`, tone: a.daysLeft <= 3 ? "bd-am" : "bd-ok" };
    case "paid":
      return a.endsAt ? { label: `مشترك حتى ${dOnly(a.endsAt)}`, tone: a.daysLeft !== null && a.daysLeft <= 7 ? "bd-am" : "bd-ok" } : { label: "مشترك (بلا انتهاء)", tone: "bd-ok" };
    case "grace":
      return { label: `${a.was === "trial" ? "انتهت التجربة" : "انتهى الاشتراك"} · مهلة ${a.daysLeft} يوم`, tone: "bd-am" };
    default:
      return { label: a.was === "trial" ? "متوقف · انتهت التجربة" : "متوقف · انتهى الاشتراك", tone: "bd-red" };
  }
}
