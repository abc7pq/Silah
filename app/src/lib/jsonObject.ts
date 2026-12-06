/**
 * A stored JSON string as a plain object, never a throw: several columns (Merchant.settings, Card.design/settings/info,
 * CustomerCard.extra, Automation.graph) hold JSON in a string, and one bad value must not take a whole page down with a
 * 500. Anything that is not a JSON object (invalid text, "null", an array, a number) becomes `{}`.
 */
export function jsonObject(s: string | null | undefined): Record<string, unknown> {
  if (!s) return {};
  try {
    const v: unknown = JSON.parse(s);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
