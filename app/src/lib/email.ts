import "server-only";
import { db } from "./db";
import { hit } from "./rateLimit";
import { notifyOwner } from "./notifyOwner";

/** E-mails a day before sendEmail stops sending (the Resend free plan allows 100). */
export const EMAIL_DAILY_BUDGET = 90;
import { createResetToken, createVerifyToken, RESET_TTL_MS, VERIFY_TTL_HOURS } from "./auth";
import { publicUrl } from "./publicUrl";
import { resetPasswordEmail, staffInviteEmail, verifyEmail } from "./emailTemplates";
import { CONTACT } from "@/config/contact";

/** "…om": enough to tell two sends apart in a log (same rule as lib/outbox maskRecipient). */
const maskRecipient = (to: string) => (to.trim().length > 2 ? `…${to.trim().slice(-2)}` : "…");

/**
 * Account e-mail (round 18): confirmation links, password reset, staff invites. Sent from noreply@silah.win through
 * Resend when RESEND_API_KEY is set in the server's app/.env.local (since 2026-12-18; domain silah.win verified in
 * Resend, region eu-west-1), else through the SendGrid v3 API when SENDGRID_API_KEY is set (round 18; its free trial
 * ends 2027-02-11). Setup: app/docs/DEPLOY.md, "E-mail". With neither key nothing is sent: the message is only logged
 * (the PC and the :3101 test server run this way, and screens say so instead of claiming a send). Never throws and
 * never waits more than 10 s.
 *
 * Every send is written to OutboxLog (channel "email") with `logBody`, a summary WITHOUT the link: the links carry
 * single-use tokens, which must not sit in a table the dashboard and /admin can read.
 * Click and open tracking are off (in SendGrid per message, in Resend on the domain): the provider would otherwise
 * rewrite the token links through its own domain.
 */
export const EMAIL_FROM = { email: (process.env.EMAIL_FROM || "noreply@silah.win").trim(), name: "صِلة" };

/** Replies to any account e-mail go to the public support address (forwarded to Silah's inbox), not to noreply. */
const REPLY_TO = CONTACT.email ? { email: CONTACT.email, name: "صِلة" } : undefined;

const resendKey = () => (process.env.RESEND_API_KEY || "").trim();
const sendgridKey = () => (process.env.SENDGRID_API_KEY || "").trim();
export const emailConfigured = () => !!(resendKey() || sendgridKey());

/** One provider call: true when it accepted the message, else the reason for the log. */
type ProviderResult = { ok: true; id?: string } | { ok: false; detail: string };
type Mail = { to: string; subject: string; html: string; text: string; source: string };

async function viaResend(key: string, p: Mail): Promise<ProviderResult> {
  const quoted = `"${EMAIL_FROM.name}" <${EMAIL_FROM.email}>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: quoted,
      to: [p.to],
      ...(REPLY_TO ? { reply_to: REPLY_TO.email } : {}),
      subject: p.subject,
      html: p.html,
      text: p.text,
      // tag values allow only letters, digits, _ and -
      tags: [{ name: "source", value: p.source.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256) || "account" }],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return { ok: false, detail: ` [${res.status}]` };
  const j = (await res.json().catch(() => null)) as { id?: string } | null;
  return { ok: true, id: j?.id };
}

async function viaSendgrid(key: string, p: Mail): Promise<ProviderResult> {
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: p.to }] }],
      from: EMAIL_FROM,
      ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
      subject: p.subject,
      content: [
        { type: "text/plain", value: p.text },
        { type: "text/html", value: p.html },
      ],
      categories: [p.source.replace(/[^\w:-]/g, "").slice(0, 255) || "account"],
      tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok ? { ok: true } : { ok: false, detail: ` [${res.status}]` };
}

export type EmailStatus = "sent" | "logged" | "failed";

/**
 * Round 18 (owner decision 3): the dashboard works before the e-mail is confirmed, but a card cannot go live (its
 * first activation) until it is. Only while e-mail delivery is on: an account cannot be asked to click a link that
 * was never sent (PC, test servers). Paused cards resume without it (they already went live).
 */
export const mustConfirmEmail = (m: { emailVerifiedAt: Date | null }) => emailConfigured() && !m.emailVerifiedAt;

/** `failed`: the latest confirmation e-mail did not leave the provider (lastVerifySendFailed), so say so, not «أرسلنا». */
export const CONFIRM_EMAIL_FIRST = (email: string, failed = false) =>
  failed
    ? `أكّد بريدك الإلكتروني أولًا لتفعيل البطاقة: تعذّر إرسال رابط التأكيد إلى ${email}. اطلب رابطًا جديدًا من أعلى لوحة التحكم.`
    : `أكّد بريدك الإلكتروني أولًا لتفعيل البطاقة: أرسلنا رابط التأكيد إلى ${email}. إن لم يصلك فاطلب رابطًا جديدًا من أعلى لوحة التحكم.`;

export async function sendEmail(p: {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** OutboxLog row owner; account e-mails always belong to a merchant. */
  merchantId: string;
  /** e.g. "auth:verify", "auth:reset", "staff:invite" (also sent to the provider as a tag / category) */
  source: string;
  /** what OutboxLog stores as the body (no token links). */
  logBody: string;
}): Promise<EmailStatus> {
  const rk = resendKey();
  const sk = sendgridKey();
  let status: EmailStatus = "logged";
  let detail = "";
  // a daily sending budget under the provider's free quota (Resend: 100 a day): a sign-up flood then degrades to
  // «failed» rows and one Telegram line to the owner instead of silently eating every real confirmation and reset
  // e-mail of the day (review 2026-12-21, SEC2-2)
  if ((rk || sk) && !hit("email:day", EMAIL_DAILY_BUDGET, 24 * 36e5).ok) {
    status = "failed";
    detail = " [daily budget]";
    if (hit("email:day:alert", 1, 24 * 36e5).ok) void notifyOwner(`⚠️ صِلة: بلغ البريد حد ${EMAIL_DAILY_BUDGET} رسالة خلال 24 ساعة؛ لا يُرسل شيء حتى تنتهي المدة (قد تكون تسجيلات مزعجة: راجع /admin/signups).`).catch(() => null);
  } else if (rk || sk) {
    try {
      const r = rk ? await viaResend(rk, p) : await viaSendgrid(sk, p);
      status = r.ok ? "sent" : "failed";
      detail = (rk ? " resend" : " sendgrid") + (r.ok ? (r.id ? ` ${r.id}` : "") : r.detail);
    } catch (e) {
      status = "failed";
      detail = ` [${e instanceof Error ? e.name : "error"}]`;
    }
  }
  try {
    await db.outboxLog.create({ data: { merchantId: p.merchantId, channel: "email", to: p.to, subject: p.subject, body: p.logBody, source: p.source, status } });
  } catch (e) {
    console.error("[email] outbox log failed", e instanceof Error ? e.message : e);
  }
  // the link is printed only in development, where this echo stands in for the inbox
  if (process.env.NODE_ENV === "development" && status === "logged") console.log(`[email:logged] → ${p.to} | ${p.subject}\n${p.text}`);
  else console.log(`[email:${status}${detail}] → ${maskRecipient(p.to)} | ${p.source}`);
  return status;
}

/* ---------- the account e-mails ---------- */

type Who = { id: string; email: string; name: string };

/** Whether the latest confirmation e-mail to this merchant failed at the provider: the dashboard strip then says so. */
export async function lastVerifySendFailed(merchantId: string): Promise<boolean> {
  const row = await db.outboxLog.findFirst({ where: { merchantId, channel: "email", source: "auth:verify" }, orderBy: { createdAt: "desc" }, select: { status: true } });
  return row?.status === "failed";
}

/** A new confirmation link for the merchant's e-mail (the previous link stops working). */
export async function sendVerificationEmail(m: Who) {
  const raw = await createVerifyToken(m.id);
  const c = verifyEmail({ name: m.name, url: publicUrl(`/verify-email?token=${raw}`), hours: VERIFY_TTL_HOURS });
  return sendEmail({ to: m.email, ...c, merchantId: m.id, source: "auth:verify", logBody: "رابط تأكيد البريد الإلكتروني (الرابط لا يُحفظ هنا)." });
}

/** A password reset link (30 minutes, the previous link stops working). */
export async function sendResetEmail(m: Who) {
  const raw = await createResetToken(m.id);
  const c = resetPasswordEmail({ name: m.name, url: publicUrl(`/reset-password?token=${raw}`), minutes: Math.round(RESET_TTL_MS / 60e3) });
  return sendEmail({ to: m.email, ...c, merchantId: m.id, source: "auth:reset", logBody: "رابط تعيين كلمة مرور جديدة (الرابط لا يُحفظ هنا)." });
}

/** The staff member's welcome: scanner link and their sign-in e-mail, never a password. */
export async function sendStaffInviteEmail(p: { merchantId: string; business: string; name: string; email: string }) {
  const c = staffInviteEmail({ name: p.name, business: p.business, email: p.email, url: publicUrl("/scanner") });
  return sendEmail({ to: p.email, ...c, merchantId: p.merchantId, source: "staff:invite", logBody: c.text });
}
