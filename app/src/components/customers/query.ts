import "server-only";
import { db } from "@/lib/db";
import { merchantRfm } from "@/lib/rfm";
import { latinDigits } from "@/lib/digits";
import { matchAll, parseRules, pillList, segmentRows, type Rule, type SegRow } from "@/lib/segments";

/** URL search params understood by the customers list and the CSV export. */
export type ListParams = { q?: string; pill?: string; rules?: string; saved?: string; sort?: string; page?: string; size?: string };
export const LIST_KEYS = ["q", "pill", "rules", "saved", "sort"] as const;

/** Sortable columns of the customers table (round 5, like the reference's name / created chevrons): "name", "-name", "created", "-created" (default). */
export const SORTS = ["name", "-name", "created", "-created"] as const;
const byName = new Intl.Collator("ar", { sensitivity: "base", numeric: true });
function sorter(sort: string | undefined) {
  const k = (SORTS as readonly string[]).includes(sort ?? "") ? (sort as string) : "-created";
  const dir = k.startsWith("-") ? -1 : 1;
  return k.endsWith("name")
    ? (a: SegRow, b: SegRow) => dir * byName.compare(a.name.trim(), b.name.trim()) || +b.createdAt - +a.createdAt
    : (a: SegRow, b: SegRow) => dir * (+a.createdAt - +b.createdAt);
}

export const pick = (sp: ListParams) => Object.fromEntries(LIST_KEYS.filter((k) => sp[k]).map((k) => [k, String(sp[k])])) as Record<string, string>;

// Arabic-Indic (٠-٩) and Persian (۰-۹) digits typed in the search box count as 0-9 (latinDigits).

function searchMatch(r: SegRow, raw: string) {
  const q = latinDigits(raw.trim());
  if (!q) return true;
  const s = q.toLowerCase();
  // a local number typed as "05…" also finds the stored "+9665…"
  const digits = q.replace(/\D/g, "").replace(/^0(?=5)/, "");
  return (
    r.name.toLowerCase().includes(s) ||
    r.email.toLowerCase().includes(s) ||
    (digits.length >= 3 && (r.phone.replace(/\D/g, "").includes(digits) || r.serial.replace(/\D/g, "").includes(digits)))
  );
}

/** Loads every customer row of the merchant and applies search + pill + drawer rules + saved filter. */
export async function loadList(merchantId: string, sp: ListParams) {
  const [all, merchant, saved] = await Promise.all([
    segmentRows(merchantId),
    db.merchant.findUnique({ where: { id: merchantId }, select: { settings: true } }),
    db.savedFilter.findMany({ where: { merchantId }, orderBy: { createdAt: "asc" } }),
  ]);
  const pills = pillList(merchantRfm(merchant?.settings).map((s) => s.name));
  const pill = pills.find((p) => p.id === sp.pill);
  const drawer = parseRules(sp.rules);
  const savedRow = saved.find((s) => s.id === sp.saved);
  const rules: Rule[] = [...(pill?.rules ?? []), ...drawer, ...(savedRow ? parseRules(savedRow.rules) : [])];
  const q = (sp.q ?? "").trim();
  const rows = all.filter((r) => searchMatch(r, q) && matchAll(r, rules)).sort(sorter(sp.sort));
  return {
    all,
    rows,
    q,
    pill,
    drawer,
    savedRow,
    pills: pills.map((p) => ({ ...p, count: all.filter((r) => matchAll(r, p.rules)).length })),
    // parse each saved filter once, not once per customer row
    saved: saved.map((s) => {
      const rules = parseRules(s.rules);
      return { id: s.id, name: s.name, kind: s.kind as "filter" | "segment", rules, count: all.filter((r) => matchAll(r, rules)).length };
    }),
  };
}

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.replace(/^ال/, "")[0] ?? "")
    .join(" ")
    .trim() || "؟";

/** Label for custom field keys (Customer.extra) from the merchant cards' form fields; internal keys start with "_". */
export async function customFieldLabels(merchantId: string) {
  const cards = await db.card.findMany({ where: { merchantId }, select: { formFields: true } });
  const map: Record<string, string> = {};
  for (const c of cards) {
    try {
      for (const f of JSON.parse(c.formFields || "[]") as { key: string; label: string }[]) if (f?.key) map[f.key] = f.label || f.key;
    } catch {}
  }
  return map;
}
/** Arabic label of a stored custom field whose key is no longer in the card's form (never the raw key such as «dob»). */
const KNOWN_FIELDS: Record<string, string> = { dob: "تاريخ الميلاد", birthday: "تاريخ الميلاد", birthYear: "سنة الميلاد", city: "المدينة", company: "الشركة", notes: "ملاحظات", address: "العنوان", gender: "الجنس" };
export const fieldLabel = (labels: Record<string, string>, k: string) => labels[k] ?? KNOWN_FIELDS[k] ?? "حقل سابق";
export const isInternalKey = (k: string) => k.startsWith("_") || k === "seed" || ["name", "phone", "email", "birthday", "gender"].includes(k);
