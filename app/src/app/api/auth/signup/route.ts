import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { passwordProblem } from "@/lib/passwordPolicy";
import { db } from "@/lib/db";
import { hashPassword, loginMerchant } from "@/lib/auth";
import { TRIAL_DAYS, TRIAL_PLAN } from "@/config/plans";
import { defaultDeliveryGraph, validateGraph } from "@/lib/automations";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { POLICY_VERSION } from "@/lib/consent";
import { crossSiteResponse, isSameOriginRequest } from "@/lib/origin";
import { jsonBody } from "@/lib/http";
import { cleanName } from "@/lib/phone";

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return crossSiteResponse();
  // account-creation spam guard: 20 sign-ups per address (behind the proxy) per hour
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
  const companyName = String(b.companyName ?? "").trim().slice(0, 120);
  const businessType = String(b.businessType ?? "").trim().slice(0, 60);
  if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "البريد الإلكتروني غير صحيح" }, { status: 400 });
  const weak = passwordProblem(password, email);
  if (weak) return NextResponse.json({ error: weak, field: "password" }, { status: 400 });
  if (!name) return NextResponse.json({ error: "أدخل اسمك" }, { status: 400 });
  // the Terms and the privacy policy must be accepted (checkbox on /signup); the time and text version are recorded
  if (b.acceptTerms !== true && b.acceptTerms !== "on" && b.acceptTerms !== "true")
    return NextResponse.json({ error: "يجب الموافقة على الشروط والأحكام وسياسة الخصوصية لإنشاء الحساب", field: "acceptTerms" }, { status: 400 });
  const delivery = defaultDeliveryGraph();
  const deliveryCheck = validateGraph(delivery);
  if (await db.merchant.findUnique({ where: { email } }))
    return NextResponse.json({ error: "هذا البريد مسجّل مسبقًا، سجّل الدخول" }, { status: 409 });
  let m;
  try {
    m = await db.merchant.create({
      data: {
        email,
        name,
        companyName,
        businessType,
        passwordHash: await hashPassword(password),
        plan: TRIAL_PLAN,
        trial: true,
        trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 864e5),
        apiKey: "sk_" + randomBytes(12).toString("hex"),
        termsAcceptedAt: new Date(),
        termsVersion: POLICY_VERSION,
        // default "Card Delivery" flow (see src/lib/automations.ts)
        automations: { create: { name: "توصيل البطاقة", graph: JSON.stringify(delivery), triggers: deliveryCheck.triggers, status: deliveryCheck.status } },
      },
    });
  } catch (e) {
    // two sign-ups with the same e-mail at the same moment: the second hits the unique index, same answer as above
    if ((e as { code?: string }).code === "P2002") return NextResponse.json({ error: "هذا البريد مسجّل مسبقًا، سجّل الدخول" }, { status: 409 });
    throw e;
  }
  await loginMerchant(m.id, m.sessionVersion);
  return NextResponse.json({ ok: true });
}
