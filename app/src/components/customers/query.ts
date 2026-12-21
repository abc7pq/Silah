import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { merchantRfm, rfmSegment } from "@/lib/rfm";
import { latinDigits } from "@/lib/digits";
import { arabicFold } from "@/lib/phone";
import { matchAll, parseRules, pillList, segmentMatches, segmentRows, segmentWhere, type Rule, type SegRow } from "@/lib/segments";

/** URL search params understood by the customers list and the CSV export. */
export type ListParams = { q?: string; pill?: string; rules?: string; saved?: string; sort?: string; page?: string; size?: string };
export const LIST_KEYS = ["q", "pill", "rules", "saved", "sort"] as const;

/** Sortable columns of the customers table (round 5, like the reference's name / created chevrons): "name", "-name", "created", "-created" (default). */
export const SORTS = ["name", "-name", "created", "-created"] as const;
const byName = new Intl.Collator("ar", { sensitivity: "base", numeric: true });
type Sortable = Pick<SegRow, "name" | "createdAt">;
function sorter(sort: string | undefined) {
  const k = (SORTS as readonly string[]).includes(sort ?? "") ? (sort as string) : "-created";
  const dir = k.startsWith("-") ? -1 : 1;
  return k.endsWith("name")
    ? (a: Sortable, b: Sortable) => dir * byName.compare(a.name.trim(), b.name.trim()) || +b.createdAt - +a.createdAt
    : (a: Sortable, b: Sortable) => dir * (+a.createdAt - +b.createdAt);
}

export const pick = (sp: ListParams) => Object.fromEntries(LIST_KEYS.filter((k) => sp[k]).map((k) => [k, String(sp[k])])) as Record<string, string>;

// Arabic-Indic (٠-٩) and Persian (۰-۹) digits typed in the search box count as 0-9 (latinDigits).

function searchMatch(r: Pick<SegRow, "name" | "email" | "phone" | "serial">, raw: string) {
  const q = latinDigits(raw.trim());
  if (!q) return true;
  const s = q.toLowerCase();
  // a local number typed as "05…" also finds the stored "+9665…"
  const digits = q.replace(/\D/g, "").replace(/^0(?=5)/, "");
  return (
    // Arabic letter variants folded: «احمد» finds «أحمد» (review 2026-12-21C, INPUT-5)
    arabicFold(r.name).includes(arabicFold(q)) ||
    r.email.toLowerCase().includes(s) ||
    (digits.length >= 3 && (r.phone.replace(/\D/g, "").includes(digits) || r.serial.replace(/\D/g, "").includes(digits)))
  );
}

/*
 * Review 2026-12-21C, PERF-1: every view used to load every customer with all their cards and feedback, then filter,
 * count and page in memory. Now a rule is one of three kinds:
 *  - exact: its SQL translation (segmentWhere) equals matchRule, so the database filters and counts;
 *  - light: inexact, but matchRule reads only fields a «light row» carries (name, birthday, createdAt and the visit
 *    sums behind rfm): checked in memory over light rows (a few columns + two card columns), never full rows;
 *  - heavy: everything else, the full SegRow path as before (still pre-filtered in SQL).
 * The free-text search reads only light fields too. Full rows are built only for the page shown.
 */
const LIGHT_FIELDS = new Set(["name", "birthday", "createdAt", "visits", "lastVisitAt", "rfm"]);
const isExact = (r: Rule) => segmentWhere([r]).exact;
const isLight = (r: Rule) => !isExact(r) && LIGHT_FIELDS.has(r.field);

type LightRow = Pick<SegRow, "id" | "name" | "email" | "phone" | "birthday" | "createdAt" | "visits" | "lastVisitAt" | "rfm" | "serial">;
const LIGHT_SELECT = {
  id: true, name: true, email: true, phone: true, birthday: true, createdAt: true,
  cards: { select: { code: true, visits: true, lastVisitAt: true } },
} satisfies Prisma.CustomerSelect;

/** Customers of the merchant matching `where` as light rows (the same sums segmentRows makes with no card in scope). */
async function lightRows(merchantId: string, where: Prisma.CustomerWhereInput[]): Promise<LightRow[]> {
  const [rows, merchant] = await Promise.all([
    db.customer.findMany({ where: { AND: [{ merchantId }, ...where] }, select: LIGHT_SELECT }),
    db.merchant.findUnique({ where: { id: merchantId }, select: { settings: true } }),
  ]);
  const segs = merchantRfm(merchant?.settings);
  return rows.map((c) => {
    const visits = c.cards.reduce((s, x) => s + Number(x.visits || 0), 0);
    const last = c.cards.map((x) => x.lastVisitAt).filter(Boolean).sort((a, b) => +b! - +a!)[0] ?? null;
    return {
      id: c.id, name: c.name, email: c.email, phone: c.phone, birthday: c.birthday, createdAt: c.createdAt,
      visits, lastVisitAt: last, rfm: rfmSegment(visits, last ?? c.createdAt, segs), serial: c.cards.map((x) => x.code).join(" "),
    };
  });
}
const lightMatch = (r: LightRow, rules: Rule[]) => matchAll(r as unknown as SegRow, rules);

/** Search + pill + drawer rules + saved filter. `page`: the ordered ids of every match and full rows for one page only;
 *  `all`: full rows for every match (the CSV export). */
export async function loadList(merchantId: string, sp: ListParams, view: { page: number; size: number } | "all" = "all") {
  const [total, merchant, saved] = await Promise.all([
    db.customer.count({ where: { merchantId } }),
    db.merchant.findUnique({ where: { id: merchantId }, select: { settings: true } }),
    db.savedFilter.findMany({ where: { merchantId }, orderBy: { createdAt: "asc" } }),
  ]);
  const pills = pillList(merchantRfm(merchant?.settings).map((s) => s.name));
  const pill = pills.find((p) => p.id === sp.pill);
  const drawer = parseRules(sp.rules);
  const savedRow = saved.find((s) => s.id === sp.saved);
  const rules: Rule[] = [...(pill?.rules ?? []), ...drawer, ...(savedRow ? parseRules(savedRow.rules) : [])];
  const q = (sp.q ?? "").trim();
  const sort = sorter(sp.sort);

  // one unrestricted light load at most, shared by the badge counts that need it
  let allLight: Promise<LightRow[]> | null = null;
  const everyLight = () => (allLight ??= lightRows(merchantId, []));
  const count = async (rs: Rule[]): Promise<number> => {
    const sw = segmentWhere(rs);
    if (sw.exact) return db.customer.count({ where: { AND: [{ merchantId }, ...sw.where] } });
    const light = rs.filter(isLight);
    if (light.length === rs.length) return (await everyLight()).filter((r) => lightMatch(r, light)).length;
    if (rs.every((r) => isExact(r) || isLight(r))) return (await lightRows(merchantId, sw.where)).filter((r) => lightMatch(r, light)).length;
    return (await segmentMatches(merchantId, rs)).length;
  };

  let rows: SegRow[];
  let ids: string[];
  if (view !== "all" && rules.every((r) => isExact(r) || isLight(r))) {
    const sw = segmentWhere(rules);
    const light = rules.filter(isLight);
    const base = sw.where.length ? await lightRows(merchantId, sw.where) : await everyLight();
    const hits = base.filter((r) => searchMatch(r, q) && lightMatch(r, light)).sort(sort);
    ids = hits.map((r) => r.id);
    const pages = Math.max(1, Math.ceil(ids.length / view.size));
    const page = Math.min(pages, Math.max(1, view.page));
    const pageIds = ids.slice((page - 1) * view.size, page * view.size);
    const full = pageIds.length ? await segmentRows(merchantId, undefined, { ids: pageIds }) : [];
    const byId = new Map(full.map((r) => [r.id, r]));
    rows = pageIds.map((id) => byId.get(id)).filter((r): r is SegRow => !!r);
  } else {
    const all = await segmentRows(merchantId, undefined, rules.length ? { rules } : {});
    const hits = all.filter((r) => searchMatch(r, q) && matchAll(r, rules)).sort(sort);
    ids = hits.map((r) => r.id);
    if (view === "all") rows = hits;
    else {
      const pages = Math.max(1, Math.ceil(hits.length / view.size));
      const page = Math.min(pages, Math.max(1, view.page));
      rows = hits.slice((page - 1) * view.size, page * view.size);
    }
  }

  const [pillCounts, savedCounts] = await Promise.all([
    Promise.all(pills.map((p) => count(p.rules))),
    // parse each saved filter once
    Promise.all(saved.map((s) => count(parseRules(s.rules)))),
  ]);
  return {
    /** every customer of the merchant */
    total,
    /** how many match, and their ids in display order (the table's «تحديد كل النتائج») */
    matched: ids.length,
    ids,
    /** full rows: the page shown, or every match for the export */
    rows,
    q,
    pill,
    drawer,
    savedRow,
    pills: pills.map((p, i) => ({ ...p, count: pillCounts[i] })),
    saved: saved.map((s, i) => ({ id: s.id, name: s.name, kind: s.kind as "filter" | "segment", rules: parseRules(s.rules), count: savedCounts[i] })),
  };
}

/** Custom-field keys stored in the merchant's Customer.extra, read in the database (PERF-1: was every row parsed). */
export async function customKeysOf(merchantId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ k: string }[]>`
    SELECT DISTINCT k FROM "Customer" c
    CROSS JOIN LATERAL (SELECT CASE WHEN pg_input_is_valid(c."extra", 'jsonb') THEN c."extra"::jsonb END AS j) x
    CROSS JOIN LATERAL jsonb_object_keys(CASE WHEN jsonb_typeof(x.j) = 'object' THEN x.j ELSE '{}'::jsonb END) AS k
    WHERE c."merchantId" = ${merchantId} AND c."extra" <> '{}'
    ORDER BY k`;
  return rows.map((r) => r.k).filter((k) => !isInternalKey(k));
}

/** The UTM sources the merchant's customers and cards carry (the source filter's options), read in the database. */
export async function utmSourcesOf(merchantId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ s: string }[]>`
    SELECT DISTINCT split_part(t.u, '|', 1) AS s FROM (
      -- one value per customer, the one segmentRows matches on (its first card's utm, else the customer's): an option
      -- that no row carries would always give 0 customers (review R41 SQL-2)
      SELECT COALESCE(NULLIF((SELECT cc."utm" FROM "CustomerCard" cc WHERE cc."customerId" = c."id" LIMIT 1), ''), c."utm") AS u
      FROM "Customer" c WHERE c."merchantId" = ${merchantId}
    ) t
    WHERE split_part(t.u, '|', 1) <> ''`;
  return rows.map((r) => r.s);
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
