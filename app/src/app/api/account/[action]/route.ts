import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { COOKIE_SECURE, currentMerchant, purposeKey, refreshMerchantSession, verifyPassword } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";
import { latinDigits } from "@/lib/digits";
import { checkSmsCode, isSaudiMobile, sendSmsCode, smsConfigured } from "@/lib/sms";
import { rememberDevice, sealTotpSecret, smsUsable } from "@/lib/twoFactor";
import { makeBackupCodes, seal, unseal } from "@/lib/twoFactorCore";
import { newTotpSecret, otpauthUrl, verifyTotp, totpStep } from "@/lib/totp";

/**
 * Account security for the business owner (round 19), on «الإعدادات الشخصية»:
 *   phone-send / phone-confirm   confirm the account's Saudi mobile with an SMS code (Twilio Verify)
 *   totp-start / totp-confirm    turn on two-step sign-in with an authenticator app (QR, then one code)
 *   sms-enable                   turn it on with SMS codes to the confirmed mobile
 *   disable                      turn it off
 *   backup-codes                 replace the 10 backup codes
 * Turning on, off and new backup codes need the current password. Turning on shows the backup codes once and keeps
 * this browser remembered; turning off bumps twoFactorVersion (remembered browsers forget) and ends the other sessions.
 */
const SETUP_COOKIE = "silah_2fa_setup";
const setupKey = () => purposeKey("totp-setup");

const err = (error: string, status = 400, field?: string) => NextResponse.json({ error, ...(field ? { field } : {}) }, { status });

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  const m = await currentMerchant();
  if (!m) return err("سجّل الدخول أولًا", 401);
  const action = (await ctx.params).action;
  const b = await jsonBody(req);
  const passwordOk = async () => !!b.password && hit(`acct-pw:${m.id}`, 10, 15 * 60e3).ok && (await verifyPassword(String(b.password).slice(0, 200), m.passwordHash));

  // an Arabic keypad types «١٢٣٤٥٦»: codes are read in Latin digits, as at sign-in (review 2026-12-19, M9)
  const code = latinDigits(String(b.code ?? "")).replace(/\s+/g, "");
  switch (action) {
    case "phone-send": {
      if (!smsConfigured()) return err("رسائل التحقق غير مفعّلة بعد.", 503);
      if (!isSaudiMobile(m.phone)) return err("أضف رقم جوال سعوديًا (05X XXX XXXX) في الحقل أعلاه واحفظه أولًا.");
      if (m.phoneVerifiedAt) return NextResponse.json({ ok: true, already: true });
      if (!hit(`phone-send:${m.id}`, 5, 60 * 60e3).ok || !hit(`sms-to:${m.phone}`, 3, 10 * 60e3).ok) return err("أرسلنا عدة رموز مؤخرًا. انتظر قليلًا ثم حاول مرة أخرى.", 429);
      const r = await sendSmsCode(m.phone, m.id, "sms:phone");
      return r === "sent" ? NextResponse.json({ ok: true }) : err("تعذّر إرسال الرسالة الآن. حاول بعد قليل.", 502);
    }
    case "phone-confirm": {
      if (!hit(`phone-try:${m.id}`, 10, 15 * 60e3).ok) return err("محاولات كثيرة. انتظر 15 دقيقة.", 429);
      if (!(await checkSmsCode(m.phone, code))) return err("الرمز غير صحيح أو انتهت صلاحيته.", 400, "code");
      // only the number the code went to: a phone changed in between stays unconfirmed
      await db.merchant.updateMany({ where: { id: m.id, phone: m.phone }, data: { phoneVerifiedAt: new Date() } });
      return NextResponse.json({ ok: true });
    }
    case "totp-start": {
      if (m.twoFactor) return err("التحقق بخطوتين مفعّل. أوقفه أولًا لتغيير الطريقة.");
      const secret = newTotpSecret();
      (await cookies()).set(SETUP_COOKIE, seal(setupKey(), JSON.stringify({ id: m.id, secret, exp: Date.now() + 15 * 60e3 })), {
        httpOnly: true, sameSite: "strict", secure: COOKIE_SECURE, path: "/api/account", maxAge: 15 * 60,
      });
      const url = otpauthUrl(secret, m.email, "صلة") // the app shows «صلة» (owner: Arabic first);
      const qr = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0E3B43", light: "#FFFFFF" } });
      return NextResponse.json({ ok: true, secret: secret.replace(/(.{4})/g, "$1 ").trim(), qr });
    }
    case "totp-confirm": {
      if (m.twoFactor) return err("التحقق بخطوتين مفعّل مسبقًا.");
      if (!(await passwordOk())) return err("كلمة المرور غير صحيحة.", 400, "password");
      const raw = unseal(setupKey(), (await cookies()).get(SETUP_COOKIE)?.value ?? "");
      const setup = raw ? (JSON.parse(raw) as { id: string; secret: string; exp: number }) : null;
      if (!setup || setup.id !== m.id || setup.exp < Date.now()) return err("انتهت مهلة الإعداد. ابدأ من جديد.", 400);
      const step = verifyTotp(setup.secret, code);
      if (step === null) return err("الرمز غير صحيح. تأكد من ضبط الوقت في جوالك وأدخل الرمز الحالي.", 400, "code");
      const { codes, stored } = makeBackupCodes();
      const u = await db.merchant.update({
        where: { id: m.id },
        data: { twoFactor: "totp", totpSecret: sealTotpSecret(setup.secret), totpLastStep: Math.max(step, totpStep() - 1), backupCodes: stored },
        select: { id: true, twoFactorVersion: true },
      });
      (await cookies()).set(SETUP_COOKIE, "", { path: "/api/account", maxAge: 0 });
      await rememberDevice(u);
      return NextResponse.json({ ok: true, backupCodes: codes });
    }
    case "sms-enable": {
      if (m.twoFactor) return err("التحقق بخطوتين مفعّل مسبقًا.");
      if (!smsUsable(m)) return err("أكّد رقم جوالك السعودي أولًا.");
      if (!(await passwordOk())) return err("كلمة المرور غير صحيحة.", 400, "password");
      const { codes, stored } = makeBackupCodes();
      const u = await db.merchant.update({ where: { id: m.id }, data: { twoFactor: "sms", totpSecret: "", backupCodes: stored }, select: { id: true, twoFactorVersion: true } });
      await rememberDevice(u);
      return NextResponse.json({ ok: true, backupCodes: codes });
    }
    case "disable": {
      if (!m.twoFactor) return NextResponse.json({ ok: true });
      if (!(await passwordOk())) return err("كلمة المرور غير صحيحة.", 400, "password");
      const u = await db.merchant.update({
        where: { id: m.id },
        data: { twoFactor: "", totpSecret: "", totpLastStep: 0, backupCodes: "[]", twoFactorVersion: { increment: 1 }, sessionVersion: { increment: 1 } },
        select: { sessionVersion: true },
      });
      await refreshMerchantSession(m.id, u.sessionVersion);
      return NextResponse.json({ ok: true });
    }
    case "backup-codes": {
      if (!m.twoFactor) return err("فعّل التحقق بخطوتين أولًا.");
      if (!(await passwordOk())) return err("كلمة المرور غير صحيحة.", 400, "password");
      const { codes, stored } = makeBackupCodes();
      await db.merchant.update({ where: { id: m.id }, data: { backupCodes: stored } });
      return NextResponse.json({ ok: true, backupCodes: codes });
    }
    default:
      return err("not found", 404);
  }
}
