import "server-only";
import { db } from "./db";
import { storedPhone } from "./phone";

/**
 * SMS codes (round 19) through Twilio Verify: the Verify service «صلة» in the owner's Twilio account sends the code and
 * checks it (Twilio holds the code, picks the sender and blocks SMS-pumping fraud). Used only to confirm a business
 * owner's phone and for the SMS option of two-step sign-in; never to customers (owner decision 5).
 *
 * Needs TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_VERIFY_SID in the server's
 * app/.env.local (setup: app/docs/DEPLOY.md, "SMS codes"); without them every SMS option is hidden: nothing is
 * pretended. Messages are Arabic (`Locale=ar`: «رمز تعريفك الخاص ب صلة هو …», owner's naming rule: Arabic first).
 * Saudi mobile numbers only. Never throws; 10 s timeout. An OutboxLog row (channel "sms") records each send without
 * the code (Twilio never tells us the code anyway).
 */

export const smsConfigured = () =>
  !!(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_API_KEY_SID?.trim() && process.env.TWILIO_API_KEY_SECRET?.trim() && process.env.TWILIO_VERIFY_SID?.trim());

/**
 * The stored owner phone in the international form Twilio needs. Rows saved before round 37 may still hold a local
 * «05…» (repaired on the next save); read through this, so the SMS options do not hide for them (review 2026-12-21, DASH-1).
 */
export const e164 = (phone: string | null | undefined) => storedPhone(phone) || String(phone ?? "").trim();

/** "+9665XXXXXXXX" only: Saudi mobiles (round 19 is Saudi-only; also limits SMS-pumping to premium ranges). */
export const isSaudiMobile = (phone: string | null | undefined) => /^\+9665\d{8}$/.test(e164(phone));

/** "•••• 0029": enough for the owner to recognise the number on the code screen. */
export const phoneHint = (phone: string) => `•••• ${phone.replace(/\D/g, "").slice(-4)}`;

function auth() {
  const key = `${process.env.TWILIO_API_KEY_SID?.trim()}:${process.env.TWILIO_API_KEY_SECRET?.trim()}`;
  return `Basic ${Buffer.from(key).toString("base64")}`;
}

async function verify(path: "Verifications" | "VerificationCheck", form: Record<string, string>) {
  const sid = process.env.TWILIO_VERIFY_SID?.trim();
  const res = await fetch(`https://verify.twilio.com/v2/Services/${sid}/${path}`, {
    method: "POST",
    headers: { authorization: auth(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as { status?: string; code?: number };
  return { ok: res.ok, httpStatus: res.status, status: j.status ?? "", code: j.code };
}

export type SmsSend = "sent" | "unavailable" | "failed";

/** Ask Twilio to text a new code to `phone`. `merchantId` owns the OutboxLog row; `source` e.g. "sms:phone", "sms:2fa". */
export async function sendSmsCode(rawPhone: string, merchantId: string, source: string): Promise<SmsSend> {
  const phone = e164(rawPhone);
  if (!smsConfigured() || !isSaudiMobile(phone)) return "unavailable";
  let status: SmsSend = "failed";
  let detail = "";
  try {
    const r = await verify("Verifications", { To: phone, Channel: "sms", Locale: "ar" });
    status = r.ok ? "sent" : "failed";
    if (!r.ok) detail = ` [${r.httpStatus}${r.code ? `/${r.code}` : ""}]`;
  } catch (e) {
    detail = ` [${e instanceof Error ? e.name : "error"}]`;
  }
  try {
    await db.outboxLog.create({ data: { merchantId, channel: "sms", to: phone, subject: "", body: "رمز تحقق من خدمة الرسائل (الرمز لا يُحفظ هنا).", source, status } });
  } catch (e) {
    console.error("[sms] outbox log failed", e instanceof Error ? e.message : e);
  }
  console.log(`[sms:${status}${detail}] → …${phone.slice(-2)} | ${source}`);
  return status;
}

/** Whether `code` is the current code Twilio sent to `phone` (a code works once; Twilio expires it after 10 minutes). */
export async function checkSmsCode(rawPhone: string, code: string): Promise<boolean> {
  const phone = e164(rawPhone);
  const c = String(code ?? "").replace(/\s/g, "");
  if (!smsConfigured() || !isSaudiMobile(phone) || !/^\d{4,10}$/.test(c)) return false;
  try {
    const r = await verify("VerificationCheck", { To: phone, Code: c });
    return r.ok && r.status === "approved";
  } catch (e) {
    console.warn(`[sms] check failed: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
