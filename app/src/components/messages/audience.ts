import { fmtHijri } from "@/lib/hijri";
import "server-only";
import { FIELDS, segmentMatches, type Rule, type Op, type SegRow } from "@/lib/segments";
import { OPS_BY_TYPE, NO_VALUE } from "./ops";
import { firstName } from "@/lib/phone";

export type AudienceChannel = "push" | "sms" | "email";

/** Keep only well-formed rules on known fields (client input is untrusted). */
export function cleanRules(input: unknown): Rule[] {
  if (!Array.isArray(input)) return [];
  const out: Rule[] = [];
  for (const r of input.slice(0, 12)) {
    if (!r || typeof r !== "object") continue;
    const { field, op, value } = r as Record<string, unknown>;
    const f = FIELDS.find((x) => x.id === field);
    if (!f || typeof op !== "string" || !OPS_BY_TYPE[f.type].includes(op)) continue;
    const v = value === undefined || value === null ? undefined : String(value).slice(0, 120);
    if (!NO_VALUE.includes(op) && f.type !== "enum" && f.type !== "bool" && !(v ?? "").trim()) continue;
    out.push({ field: f.id, op: op as Op, value: NO_VALUE.includes(op) ? undefined : v ?? "" });
  }
  return out;
}

/**
 * The implicit rules every audience gets: no removed cards, and marketing consent on EVERY channel (PDPL; QA 2026-12-08
 * R1: a push reached a customer who had declined marketing), plus a reachable contact for SMS / email. Card updates
 * (a stamp added, a reward ready) are pass updates, not messages: they never go through an audience.
 */
export function withChannelRules(rules: Rule[], channel: AudienceChannel): Rule[] {
  const base: Rule[] = [{ field: "cardStatus", op: "neq", value: "removed" }];
  if (channel === "push") base.push({ field: "marketing", op: "eq", value: "true" });
  if (channel === "sms") base.push({ field: "marketing", op: "eq", value: "true" }, { field: "phone", op: "notEmpty" });
  if (channel === "email") base.push({ field: "marketing", op: "eq", value: "true" }, { field: "email", op: "notEmpty" });
  return [...base, ...rules];
}

/** Recipients: only customers the rules may match are loaded (SQL pre-filter), then every rule is checked exactly. */
export async function audienceRows(merchantId: string, rules: Rule[], channel: AudienceChannel, cardId?: string): Promise<SegRow[]> {
  return segmentMatches(merchantId, withChannelRules(rules, channel), cardId || undefined);
}

export function recipientVars(row: Pick<SegRow, "name" | "stamps" | "points" | "rewardsAvailable" | "serial">, brand: string, cardName: string, base: string) {
  const serial = row.serial.split(" ")[0] ?? "";
  return {
    // «عبد الله» stays whole and the placeholder «عميل» reads «عميلنا» (review 2026-12-21C, INPUT-4)
    customerFirstName: firstName(row.name),
    customerName: row.name,
    brandName: brand,
    cardName,
    stamps: row.stamps,
    points: row.points,
    rewards: row.rewardsAvailable,
    cardLink: serial ? `${base}/app/${serial}` : "",
    todayHijri: fmtHijri(new Date()),
  };
}
