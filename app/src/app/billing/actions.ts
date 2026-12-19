"use server";

/**
 * The merchant's two subscription actions, used on /dashboard/settings and on the subscribe page /billing. They use
 * sessionMerchant() on purpose: a LOCKED account (trial / subscription over) must still be able to ask to subscribe
 * and to enter its activation code. Nothing else is reachable that way.
 */
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sessionMerchant } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";
import { fmtDateRiyadh } from "@/lib/access";
import { checkRequest, redeemCode, requestSummary, saveRequest, type RequestInput } from "@/lib/subscriptions";
import { notifyOwner } from "@/lib/notifyOwner";
import { publicUrl } from "@/lib/publicUrl";

export type RequestResult = { ok: true; updated: boolean } | { ok: false; error: string; field?: string };

export async function requestSubscription(input: RequestInput): Promise<RequestResult> {
  const m = await sessionMerchant();
  if (!m) return { ok: false, error: "انتهت الجلسة. سجّل الدخول من جديد." };
  if (!hit(`sub-request:${m.id}`, 5, 60 * 60e3).ok) return { ok: false, error: "أرسلت طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة." };
  const v = checkRequest(input);
  if (!v.ok) return v;
  const { row, updated } = await saveRequest(m.id, v.data);
  after(() =>
    notifyOwner(
      [
        updated ? "✏️ تحديث طلب اشتراك" : "🆕 طلب اشتراك جديد",
        `${m.companyName || m.name} (${m.email})`,
        requestSummary(row),
        `الجوال: ${row.phone} · وقت الاتصال: ${row.contactTime}`,
        row.note ? `ملاحظة: ${row.note}` : "",
        publicUrl("/admin/subscriptions"),
      ]
        .filter(Boolean)
        .join("\n"),
    ),
  );
  revalidatePath("/dashboard/settings");
  revalidatePath("/billing");
  return { ok: true, updated };
}

export type RedeemResult = { ok: true; message: string } | { ok: false; error: string };

export async function redeemActivationCode(code: string): Promise<RedeemResult> {
  const m = await sessionMerchant();
  if (!m) return { ok: false, error: "انتهت الجلسة. سجّل الدخول من جديد." };
  // 8 characters from 31 (8.5e11 codes) and 10 tries an hour per account: guessing is hopeless
  if (!hit(`code-redeem:${m.id}`, 10, 60 * 60e3).ok) return { ok: false, error: "محاولات كثيرة. انتظر ساعة ثم أعد المحاولة، أو تواصل معنا." };
  const r = await redeemCode(m.id, String(code ?? ""));
  if (!r.ok) return r;
  after(() => notifyOwner(`✅ تم تفعيل اشتراك بالرمز …${r.tail}\n${m.companyName || m.name} (${m.email})\n${requestSummary({ plan: r.plan.id, months: r.months })} · ${r.paidUntil ? `حتى ${fmtDateRiyadh(r.paidUntil)}` : "بلا تاريخ انتهاء"}`));
  revalidatePath("/dashboard", "layout");
  revalidatePath("/billing");
  return { ok: true, message: `تم تفعيل اشتراكك في ${r.plan.name} ${r.paidUntil ? `حتى ${fmtDateRiyadh(r.paidUntil)}` : "بلا تاريخ انتهاء"}. شكرًا لك!` };
}
