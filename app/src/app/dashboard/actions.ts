"use server";

/**
 * Server actions shared by the cards › promotions page and the settings pages.
 * Every other area has its own actions module next to its page (customers/, managers/, locations/, messages/,
 * settings/actions.ts for webhooks). Keep this file to what those pages import: an exported "use server"
 * function is a callable endpoint even when no page uses it, so unused actions are removed, not kept.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { requireMerchant, hashPassword, verifyPassword, refreshMerchantSession } from "@/lib/auth";
import { PLANS } from "@/config/plans";
import { hasFeature } from "@/lib/limits";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

async function mergeSettings(merchantId: string, patch: Record<string, unknown>) {
  const m = await db.merchant.findUniqueOrThrow({ where: { id: merchantId } });
  let cur: Record<string, unknown> = {};
  try {
    cur = JSON.parse(m.settings || "{}");
  } catch {}
  await db.merchant.update({ where: { id: merchantId }, data: { settings: JSON.stringify({ ...cur, ...patch }) } });
}

/* ---------- Promotions (quick form on /dashboard/cards/promotions) ---------- */
export async function savePromotion(fd: FormData) {
  const m = await requireMerchant();
  const s = str(fd, "startsAt");
  const e = str(fd, "endsAt");
  // the quick form posts datetime-local strings; anything else (or an end before the start) is a bad request, not a 500 from Prisma
  const startsAt = s ? new Date(s) : new Date();
  const endsAt = e ? new Date(e) : null;
  if (isNaN(+startsAt) || (endsAt && isNaN(+endsAt))) redirect("/dashboard/cards/promotions?error=date");
  if (endsAt && +endsAt < +startsAt) redirect("/dashboard/cards/promotions?error=range");
  await db.promotion.create({
    data: {
      merchantId: m.id,
      name: str(fd, "name", 80) || "عرض",
      description: str(fd, "description"),
      status: "active",
      startsAt,
      endsAt,
    },
  });
  revalidatePath("/dashboard/cards/promotions");
  redirect("/dashboard/cards/promotions");
}

export async function promotionStatus(fd: FormData) {
  const m = await requireMerchant();
  const p = await db.promotion.findFirst({ where: { id: str(fd, "id"), merchantId: m.id } });
  if (!p) return;
  if (str(fd, "op") === "delete") await db.promotion.delete({ where: { id: p.id } });
  else await db.promotion.update({ where: { id: p.id }, data: { status: p.status === "active" ? "paused" : "active" } });
  revalidatePath("/dashboard/cards/promotions");
}

/* ---------- Settings ---------- */
export async function saveSettingsPatch(fd: FormData) {
  const m = await requireMerchant();
  const section = str(fd, "section");
  // only a same-origin dashboard path (letters, digits, "-" and "_" segments): never an absolute URL, "//host" or "\"
  const backPath = str(fd, "back").split(/[?#]/)[0];
  const back = /^\/dashboard(\/[\w-]+)*\/?$/.test(backPath) ? backPath : "/dashboard/settings";
  const patch: Record<string, unknown> = {};
  if (section === "birthday") patch.birthdayRule = str(fd, "birthdayRule");
  if (section === "notifications")
    patch.notifications = { weeklyEmail: fd.get("weeklyEmail") === "on", weeklyTelegram: fd.get("weeklyTelegram") === "on", transactional: fd.get("transactional") === "on" };
  if (section === "rfm") {
    let segs: unknown = [];
    try {
      segs = JSON.parse(String(fd.get("segs") ?? "[]"));
    } catch {}
    patch.rfm = Array.isArray(segs) ? segs : [];
  }
  if (section === "service") {
    let cur: Record<string, { connected?: boolean }> = {};
    try {
      cur = JSON.parse(m.settings || "{}").services ?? {};
    } catch {}
    const key = str(fd, "service");
    patch.services = { ...cur, [key]: { connected: !cur[key]?.connected, at: new Date().toISOString() } };
  }
  await mergeSettings(m.id, patch);
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

export async function savePersonal(fd: FormData) {
  const m = await requireMerchant();
  const data: Record<string, unknown> = {
    name: str(fd, "name", 80) || m.name,
    companyName: str(fd, "companyName", 120),
    phone: str(fd, "phone", 30),
    businessType: str(fd, "businessType", 60),
  };
  const pw = String(fd.get("password") ?? "");
  if (pw) {
    if (pw.length < 8 || pw !== String(fd.get("password2") ?? "")) redirect("/dashboard/settings/personal?error=password");
    if (!(await verifyPassword(String(fd.get("current") ?? ""), m.passwordHash))) redirect("/dashboard/settings/personal?error=current");
    data.passwordHash = await hashPassword(pw);
    // a new password ends every other session (other browsers, the owner's scanner sign-ins); this one is re-issued below
    data.sessionVersion = { increment: 1 };
  }
  const updated = await db.merchant.update({ where: { id: m.id }, data, select: { sessionVersion: true } });
  if (pw) await refreshMerchantSession(m.id, updated.sessionVersion);
  await mergeSettings(m.id, {
    personal: { lastName: str(fd, "lastName"), dateFormat: str(fd, "dateFormat"), country: str(fd, "country"), language: str(fd, "language"), timezone: str(fd, "timezone"), currency: str(fd, "currency") },
  });
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings/personal?saved=1");
}

/** No real payments: "subscribing" just records the chosen plan + billing period (a setting) and ends the trial. */
export async function choosePlan(fd: FormData) {
  const m = await requireMerchant();
  const plan = PLANS.find((p) => p.id === str(fd, "plan"));
  if (!plan) redirect("/dashboard/settings");
  await db.merchant.update({ where: { id: m.id }, data: { plan: plan.id, trial: false } });
  await mergeSettings(m.id, { billing: str(fd, "period") === "yearly" ? "yearly" : "monthly" });
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings?saved=plan");
}

export async function regenerateApiKey() {
  const m = await requireMerchant();
  // «واجهة API» is a Business feature: no key changes on other plans (the page shows the lock)
  if (!hasFeature(m, "api")) redirect("/dashboard/settings/integrations?locked=api");
  await db.merchant.update({ where: { id: m.id }, data: { apiKey: "sk_" + randomBytes(12).toString("hex") } });
  revalidatePath("/dashboard/settings/integrations");
}
