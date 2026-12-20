"use server";

/**
 * Server actions shared by the cards › promotions page and the settings pages.
 * Every other area has its own actions module next to its page (customers/, managers/, locations/, messages/). Keep this file to what those pages import: an exported "use server"
 * function is a callable endpoint even when no page uses it, so unused actions are removed, not kept.
 */
import { revalidatePath } from "next/cache";
import { passwordProblem } from "@/lib/passwordPolicy";
import { PASSWORD_LATIN_MSG, PASSWORD_SPACE_MSG } from "@/lib/latin";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { after } from "next/server";
import { requireMerchant, hashPassword, verifyPassword, refreshMerchantSession } from "@/lib/auth";
import { notifyOwner } from "@/lib/notifyOwner";
import { jsonObject } from "@/lib/jsonObject";
import { storedPhone } from "@/lib/phone";
import { cleanBusinessType } from "@/config/cardTypes";
import { pendingPromotionJobsOf } from "@/lib/scheduler";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

async function mergeSettings(merchantId: string, patch: Record<string, unknown>) {
  const m = await db.merchant.findUniqueOrThrow({ where: { id: merchantId } });
  let cur: Record<string, unknown> = {};
  try {
    cur = JSON.parse(m.settings || "{}");
  } catch {}
  await db.merchant.update({ where: { id: merchantId }, data: { settings: JSON.stringify({ ...cur, ...patch }) } });
}

/* ---------- Promotions (list on /dashboard/cards/promotions; created from the card builder) ---------- */
export async function promotionStatus(fd: FormData) {
  const m = await requireMerchant();
  const p = await db.promotion.findFirst({ where: { id: str(fd, "id"), merchantId: m.id } });
  if (!p) return;
  // deleting takes the promotion's pending push jobs with it (round 34, L12)
  if (str(fd, "op") === "delete") await db.$transaction([db.promotion.delete({ where: { id: p.id } }), db.scheduledJob.deleteMany({ where: pendingPromotionJobsOf(m.id, [p.id]) })]);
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
  // only the RFM segments are saved here (round 16 removed the birthday-rule, notification and «services» pages)
  if (section === "rfm") {
    let segs: unknown = [];
    try {
      segs = JSON.parse(String(fd.get("segs") ?? "[]"));
    } catch {}
    patch.rfm = Array.isArray(segs) ? segs : [];
  }
  await mergeSettings(m.id, patch);
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

/** «تسجيل الخروج من كل الأجهزة الأخرى» (review 2026-12-12): bumps sessionVersion, so every other dashboard and owner
 *  scanner session ends; this browser gets a fresh session at the new version. */
export async function signOutOtherDevices() {
  const m = await requireMerchant();
  // round 19: remembered browsers (two-step sign-in) must pass the code step again too
  const u = await db.merchant.update({ where: { id: m.id }, data: { sessionVersion: { increment: 1 }, twoFactorVersion: { increment: 1 } }, select: { sessionVersion: true } });
  await refreshMerchantSession(m.id, u.sessionVersion);
  redirect("/dashboard/settings/personal?signedOut=1");
}

/**
 * «اطلب حذف حسابي» (round 20, replaces the «قريبًا» note): records the request on the merchant (settings.deleteRequestedAt)
 * and alerts the platform owner, who confirms with the merchant and deletes the account from /admin. Once a day at most.
 */
export async function requestAccountDeletion() {
  const m = await requireMerchant();
  const settings = jsonObject(m.settings);
  const last = Date.parse(String(settings.deleteRequestedAt ?? ""));
  if (!(Number.isFinite(last) && Date.now() - last < 864e5)) {
    await db.merchant.update({ where: { id: m.id }, data: { settings: JSON.stringify({ ...settings, deleteRequestedAt: new Date().toISOString() }) } });
    after(() => notifyOwner(`🗑️ طلب حذف حساب\n${m.companyName || m.name} (${m.email})\nتواصل معه للتأكد، ثم احذف الحساب من /admin/merchants/${m.id}`));
  }
  redirect("/dashboard/settings/personal?deleteRequested=1");
}

export async function savePersonal(fd: FormData) {
  const m = await requireMerchant();
  const data: Record<string, unknown> = {
    name: str(fd, "name", 80) || m.name,
    companyName: str(fd, "companyName", 120),
    businessType: cleanBusinessType(str(fd, "businessType", 60)),
  };
  const phone = storedPhone(str(fd, "phone", 30));
  if (phone === null) redirect("/dashboard/settings/personal?error=phone");
  if (phone !== m.phone) {
    // round 19: the number that receives sign-in codes cannot change while SMS two-step sign-in is on
    if (m.twoFactor === "sms") redirect("/dashboard/settings/personal?error=phone2fa");
    data.phoneVerifiedAt = null;
  }
  data.phone = phone;
  const pw = String(fd.get("password") ?? "");
  if (pw) {
    if (pw.length < 8 || pw !== String(fd.get("password2") ?? "")) redirect("/dashboard/settings/personal?error=password");
    const weak = passwordProblem(pw, m.email);
    if (weak) redirect(`/dashboard/settings/personal?error=${weak === PASSWORD_LATIN_MSG ? "latin" : weak === PASSWORD_SPACE_MSG ? "space" : "weak"}`);
    if (!(await verifyPassword(String(fd.get("current") ?? ""), m.passwordHash))) redirect("/dashboard/settings/personal?error=current");
    data.passwordHash = await hashPassword(pw);
    // a new password ends every other session (other browsers, the owner's scanner sign-ins); this one is re-issued below
    data.sessionVersion = { increment: 1 };
  }
  const updated = await db.merchant.update({ where: { id: m.id }, data, select: { sessionVersion: true } });
  if (pw) await refreshMerchantSession(m.id, updated.sessionVersion);
  await mergeSettings(m.id, {
    personal: { lastName: str(fd, "lastName") },
  });
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/settings/personal?saved=1");
}

// Plans are no longer switched by the merchant (that let anyone take any plan for free): the merchant sends a
// subscribe request and the platform owner activates the account (src/app/billing/actions.ts, lib/subscriptions.ts).
