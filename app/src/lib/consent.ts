import "server-only";
import { db } from "@/lib/db";

/**
 * PDPL consent log (ConsentRecord). One row per consent given or withdrawn: privacy policy, terms, marketing messages.
 * Rows are only ever added (a withdrawal is a new row with granted = false), so the history shows what was agreed,
 * when, where and to which text version.
 *
 * Writes never break the caller: a join, a profile save or an opt-out must still go through if the log cannot be
 * written (it is logged to the server console instead).
 */

/** Version of the privacy / terms / marketing texts the customer saw. Bump it whenever those texts change. */
import { POLICY_VERSION } from "./policyVersion";
export { POLICY_VERSION };

export type ConsentKind = "privacy" | "terms" | "marketing";
/** join_form = the card's join page; card_details = the customer's card details page; dashboard = edited by the merchant */
export type ConsentSource = "join_form" | "card_details" | "dashboard" | "import" | "scanner";

export const CONSENT_KIND_LABEL: Record<string, string> = {
  privacy: "سياسة الخصوصية",
  terms: "الشروط والأحكام",
  marketing: "الرسائل التسويقية",
};
export const CONSENT_SOURCE_LABEL: Record<string, string> = {
  join_form: "نموذج الانضمام",
  card_details: "صفحة تفاصيل البطاقة",
  dashboard: "لوحة التحكم",
  import: "استيراد",
  scanner: "الماسح",
};

export type ConsentInput = { kind: ConsentKind; granted: boolean };

/** Add consent rows for one customer. Never throws. */
export async function recordConsents(merchantId: string, customerId: string, items: ConsentInput[], source: ConsentSource) {
  if (!items.length) return;
  try {
    await db.consentRecord.createMany({
      data: items.map((i) => ({ merchantId, customerId, kind: i.kind, granted: i.granted, source, version: POLICY_VERSION })),
    });
  } catch (e) {
    console.error("[consent] not recorded:", e instanceof Error ? e.message : e);
  }
}

export type ConsentRow = { id: string; kind: string; granted: boolean; source: string; version: string; createdAt: Date };

/** A customer's consent history, newest first ([] when none, or when the log cannot be read). */
export async function listConsents(merchantId: string, customerId: string): Promise<ConsentRow[]> {
  try {
    return await db.consentRecord.findMany({
      where: { merchantId, customerId },
      orderBy: { createdAt: "desc" },
      select: { id: true, kind: true, granted: true, source: true, version: true, createdAt: true },
    });
  } catch (e) {
    console.error("[consent] not readable:", e instanceof Error ? e.message : e);
    return [];
  }
}
