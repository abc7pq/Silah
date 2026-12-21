import { after, NextResponse } from "next/server";
import { passwordProblem } from "@/lib/passwordPolicy";
import { emailProblem } from "@/lib/latin";
import { db } from "@/lib/db";
import { hashPassword, loginMerchant } from "@/lib/auth";
import { TRIAL_DAYS, TRIAL_PLAN } from "@/config/plans";
import { clientIp, hit, hitIp, tooMany } from "@/lib/rateLimit";
import { POLICY_VERSION } from "@/lib/consent";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";
import { cleanName, storedPhone } from "@/lib/phone";
import { cleanBusinessType } from "@/config/cardTypes";
import { sendVerificationEmail } from "@/lib/email";
import { endOfRiyadhDayAfter } from "@/lib/cardModel";

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  // account-creation spam guard: 20 sign-ups per address (behind the proxy) per hour, and 30 an hour for the whole
  // platform (review 2026-12-21, SEC2-2: a flood from a few addresses used up the day's e-mail quota for everyone)
  const limit = hitIp(req, "signup", 20, 60 * 60e3);
  if (!limit.ok) {
    const { body, init } = tooMany(limit.retryAfterSec);
    return NextResponse.json(body, init);
  }
  const b = await jsonBody(req);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(b.password ?? "").slice(0, 200);
  const name = cleanName(String(b.name ?? "")).slice(0, 120);
  // business name / type from the sign-up form (optional for API callers); the onboarding modal is prefilled from these
  // cleaned like a person's name: no bidi overrides or invisible-only text (review 2026-12-21C, INPUT-8)
  const companyName = cleanName(String(b.companyName ?? "")).slice(0, 120);
  const businessType = cleanBusinessType(b.businessType);
  // optional: lets the owner call before the trial ends (the FAQ promises it)
  const phone = storedPhone(String(b.phone ?? "").slice(0, 30));
  if (phone === null) return NextResponse.json({ error: "رقم الجوال غير صحيح، مثل 05X XXX XXXX", field: "phone" }, { status: 400 });
  const emailBad = emailProblem(email);
  if (emailBad) return NextResponse.json({ error: emailBad, field: "email" }, { status: 400 });
  const weak = passwordProblem(password, email);
  if (weak) return NextResponse.json({ error: weak, field: "password" }, { status: 400 });
  if (!name) return NextResponse.json({ error: "أدخل اسمك" }, { status: 400 });
  // the Terms and the privacy policy must be accepted (checkbox on /signup); the time and text version are recorded
  if (b.acceptTerms !== true && b.acceptTerms !== "on" && b.acceptTerms !== "true")
    return NextResponse.json({ error: "يجب الموافقة على الشروط والأحكام وسياسة الخصوصية لإنشاء الحساب", field: "acceptTerms" }, { status: 400 });
  if (await db.merchant.findUnique({ where: { email } }))
    return NextResponse.json({ error: "هذا البريد مسجّل مسبقًا، سجّل الدخول" }, { status: 409 });
  // platform-wide ceiling (round 40, SEC2-2): counted only for a request that passed validation (invalid posts cannot
  // use it up, review R40-C6) and only behind the proxy; loopback (dev, the e2e suite) is exempt like every per-address limit
  if (clientIp(req)) {
    const global = hit("signup:global", 30, 60 * 60e3);
    if (!global.ok) {
      const { body, init } = tooMany(global.retryAfterSec);
      return NextResponse.json(body, init);
    }
  }
  let m;
  try {
    m = await db.merchant.create({
      data: {
        email,
        name,
        companyName,
        businessType,
        phone,
        passwordHash: await hashPassword(password),
        plan: TRIAL_PLAN,
        trial: true,
        // the end of the printed Riyadh day, like a paid end (review 2026-12-21C, TIME-4): the dashboard shows only the date
        trialEndsAt: endOfRiyadhDayAfter(new Date(), TRIAL_DAYS),
        termsAcceptedAt: new Date(),
        termsVersion: POLICY_VERSION,
        // no default automation (round 16): the old «توصيل البطاقة» flow was only e-mail / SMS steps, which are log-only
      },
    });
  } catch (e) {
    // two sign-ups with the same e-mail at the same moment: the second hits the unique index, same answer as above
    if ((e as { code?: string }).code === "P2002") return NextResponse.json({ error: "هذا البريد مسجّل مسبقًا، سجّل الدخول" }, { status: 409 });
    throw e;
  }
  await loginMerchant(m.id, m.sessionVersion);
  // round 18: the confirmation link goes out after the answer (the dashboard opens at once; cards go live after it)
  const who = { id: m.id, email: m.email, name: m.name };
  after(() => sendVerificationEmail(who).catch((e) => console.error("[auth:verify] send failed", e instanceof Error ? e.message : e)));
  return NextResponse.json({ ok: true });
}
