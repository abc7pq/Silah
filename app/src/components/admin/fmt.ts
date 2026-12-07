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

/** Merchant status for the tables: suspended, on trial (days left), trial ended, or paying plan. */
export function merchantStatus(m: { suspendedAt: Date | null; trial: boolean; trialEndsAt: Date | null }, now = Date.now()): { label: string; tone: string } {
  if (m.suspendedAt) return { label: "موقوف", tone: "bd-red" };
  if (m.trial) {
    if (m.trialEndsAt && m.trialEndsAt.getTime() > now) {
      const days = Math.ceil((m.trialEndsAt.getTime() - now) / 864e5);
      return { label: `تجربة · ${days} يوم`, tone: days <= 3 ? "bd-am" : "bd-ok" };
    }
    return { label: "انتهت التجربة", tone: "bd-gr" };
  }
  return { label: "مشترك", tone: "bd-ok" };
}
