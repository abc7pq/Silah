// Pure helpers for the segment rule builder (client + server safe). Field defs come from src/lib/segments.ts via props.
import { sourceLabel } from "@/lib/sources";
export type FieldType = "text" | "number" | "date" | "enum" | "bool";
export type FieldLite = { id: string; label: string; type: FieldType; options?: { value: string; label: string }[] };
export type RuleLite = { field: string; op: string; value?: string };

export const OP_LABEL: Record<string, string> = {
  eq: "يساوي",
  neq: "لا يساوي",
  contains: "يحتوي على",
  gt: "أكبر من",
  gte: "أكبر من أو يساوي",
  lt: "أصغر من",
  lte: "أصغر من أو يساوي",
  empty: "فارغ",
  notEmpty: "غير فارغ",
  before: "قبل",
  after: "بعد",
  inLastDays: "خلال آخر (أيام)",
};

export const OPS_BY_TYPE: Record<FieldType, string[]> = {
  text: ["eq", "neq", "contains", "empty", "notEmpty"],
  number: ["eq", "neq", "gt", "gte", "lt", "lte"],
  date: ["inLastDays", "before", "after", "empty", "notEmpty"],
  enum: ["eq", "neq"],
  bool: ["eq"],
};

export const NO_VALUE = ["empty", "notEmpty"];

/** A rule is complete when it has a known field + op and a value where one is needed. */
export function isComplete(r: RuleLite, fields: FieldLite[]) {
  const f = fields.find((x) => x.id === r.field);
  if (!f || !OPS_BY_TYPE[f.type].includes(r.op)) return false;
  if (NO_VALUE.includes(r.op)) return true;
  if (f.type === "enum" || f.type === "bool") return r.value !== undefined;
  return (r.value ?? "").trim() !== "";
}

export function ruleText(r: RuleLite, fields: FieldLite[], extraLabels: Record<string, string> = {}) {
  const f = fields.find((x) => x.id === r.field);
  if (!f) return "";
  const op = OP_LABEL[r.op] ?? r.op;
  if (NO_VALUE.includes(r.op)) return `${f.label} ${op}`;
  let v = r.value ?? "";
  if (f.type === "bool") v = v === "true" ? "نعم" : "لا";
  else if (f.options) v = f.options.find((o) => o.value === v)?.label ?? (f.id === "utmSource" ? sourceLabel(v) : v);
  else if (extraLabels[v]) v = extraLabels[v];
  return `${f.label} ${op} ${v}`;
}

export function rulesSummary(rules: RuleLite[], fields: FieldLite[], extraLabels?: Record<string, string>) {
  const parts = rules.map((r) => ruleText(r, fields, extraLabels)).filter(Boolean);
  return parts.length ? parts.join(" و ") : "كل العملاء";
}

/** PushMessage.audience: "all" (legacy) or JSON {type, rules}. */
export function parseAudience(s: string): { type: "all" | "segment"; rules: RuleLite[] } {
  if (!s || s === "all") return { type: "all", rules: [] };
  try {
    const a = JSON.parse(s);
    return { type: a.type === "segment" ? "segment" : "all", rules: Array.isArray(a.rules) ? a.rules : [] };
  } catch {
    return { type: s === "segment" ? "segment" : "all", rules: [] };
  }
}
