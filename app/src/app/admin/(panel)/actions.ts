"use server";

/**
 * Platform-owner actions on /admin. Every one checks the admin session itself (a "use server" function is a public
 * endpoint), writes an AdminAudit row, and redirects back with a short ?done= notice.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { adminAudit, requireAdmin, startImpersonation, stopImpersonation } from "@/lib/admin";
import { clearLoginGuard, createResetToken, hashPassword, RESET_TTL_MS } from "@/lib/auth";
import { PLANS, getPlan } from "@/config/plans";
import { publicUrl } from "@/lib/publicUrl";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const DAY = 864e5;

async function merchantOr404(id: string) {
  const m = await db.merchant.findUnique({ where: { id }, select: { id: true, plan: true, trial: true, trialEndsAt: true, suspendedAt: true, email: true } });
  if (!m) redirect("/admin/merchants?done=missing");
  return m;
}

const back = (id: string, done: string): never => {
  revalidatePath(`/admin/merchants/${id}`);
  revalidatePath("/admin", "layout");
  redirect(`/admin/merchants/${id}?done=${done}`);
};

/** Put the merchant on a plan as a paying customer (ends the free trial). */
export async function setPlan(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const plan = str(fd, "plan");
  if (!PLANS.some((p) => p.id === plan)) back(id, "bad");
  const m = await merchantOr404(id);
  await db.merchant.update({ where: { id }, data: { plan, trial: false } });
  await adminAudit("plan", id, `${m.trial ? "trial" : m.plan} → ${plan} (${getPlan(plan).nameEn})`);
  back(id, "plan");
}

/** Add days to the trial (from its current end, or from now when it already ended). Also puts a paying merchant back on trial. */
export async function extendTrial(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const days = Math.floor(Number(str(fd, "days", 4)));
  if (!Number.isFinite(days) || days < 1 || days > 365) back(id, "bad");
  const m = await merchantOr404(id);
  const from = Math.max(Date.now(), m.trial && m.trialEndsAt ? m.trialEndsAt.getTime() : 0);
  const until = new Date(from + days * DAY);
  await db.merchant.update({ where: { id }, data: { trial: true, trialEndsAt: until } });
  await adminAudit("trial", id, `+${days} days → ${until.toISOString()}`);
  back(id, "trial");
}

/** End the trial now (the merchant drops to their chosen plan's limits). */
export async function endTrial(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await merchantOr404(id);
  await db.merchant.update({ where: { id }, data: { trialEndsAt: new Date() } });
  await adminAudit("trial", id, "ended now");
  back(id, "trial_end");
}

/**
 * Suspend: the dashboard and scanner refuse the account and every signed-in session (owner and staff) ends now.
 * Customer cards, wallet passes and the join page keep working, so the merchant's customers are not affected.
 */
export async function suspendMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const reason = str(fd, "reason", 300);
  await merchantOr404(id);
  await db.$transaction([
    db.merchant.update({ where: { id }, data: { suspendedAt: new Date(), suspendReason: reason, sessionVersion: { increment: 1 } } }),
    db.manager.updateMany({ where: { merchantId: id }, data: { sessionVersion: { increment: 1 } } }),
  ]);
  await adminAudit("suspend", id, reason);
  back(id, "suspended");
}

export async function unsuspendMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await merchantOr404(id);
  await db.merchant.update({ where: { id }, data: { suspendedAt: null, suspendReason: "" } });
  await adminAudit("unsuspend", id);
  back(id, "unsuspended");
}

/**
 * A one-time password reset link for the merchant, shown to the admin to send by WhatsApp / phone (Silah does not
 * deliver e-mail yet). Only the hash is stored; earlier unused links of the merchant stop working.
 */
export async function createResetLink(id: string): Promise<{ url: string; minutes: number } | { error: string }> {
  await requireAdmin();
  const m = await db.merchant.findUnique({ where: { id }, select: { id: true } });
  if (!m) return { error: "التاجر غير موجود" };
  const raw = await createResetToken(id);
  await adminAudit("reset_link", id);
  return { url: publicUrl(`/reset-password?token=${raw}`), minutes: Math.round(RESET_TTL_MS / 60e3) };
}

/* ---------- leads («اتصلوا بي») ---------- */

const leadsBack = (done: string, fd: FormData): never => {
  revalidatePath("/admin", "layout");
  const qs = str(fd, "qs", 300);
  redirect(`/admin/leads?${qs ? `${qs}&` : ""}done=${done}`);
};

export async function markLead(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const handled = str(fd, "handled") === "1";
  const note = str(fd, "note", 1000);
  const lead = await db.lead.findUnique({ where: { id }, select: { id: true } });
  if (!lead) leadsBack("missing", fd);
  await db.lead.update({ where: { id }, data: { handledAt: handled ? new Date() : null, ...(fd.has("note") ? { note } : {}) } });
  await adminAudit("lead", id, handled ? "handled" : "reopened");
  leadsBack(handled ? "handled" : "reopened", fd);
}

export async function saveLeadNote(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const note = str(fd, "note", 1000);
  await db.lead.updateMany({ where: { id }, data: { note } });
  await adminAudit("lead", id, "note");
  leadsBack("note", fd);
}

/* ---------- full control (round 12b) ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Open the merchant's dashboard in this browser as them (2 hours). A suspended account cannot be opened. */
export async function openAsMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const m = await db.merchant.findUnique({ where: { id }, select: { id: true, sessionVersion: true, suspendedAt: true } });
  if (!m) redirect("/admin/merchants?done=missing");
  if (m.suspendedAt) back(id, "suspended_open");
  await startImpersonation(m);
  await adminAudit("open_as", id);
  redirect("/dashboard");
}

/** Leave the merchant's dashboard (called from the banner there) and return to their admin page. */
export async function leaveMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await stopImpersonation();
  redirect(id ? `/admin/merchants/${id}` : "/admin/merchants");
}

/** Set the owner's password. Every signed-in session of the owner ends (staff are not affected). */
export async function setMerchantPassword(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const pw = String(fd.get("password") ?? "");
  if (pw.length < 8 || pw.length > 200) back(id, "pw_short");
  const m = await merchantOr404(id);
  await db.merchant.update({ where: { id }, data: { passwordHash: await hashPassword(pw), sessionVersion: { increment: 1 } } });
  clearLoginGuard(m.email);
  await adminAudit("password", id, "owner");
  back(id, "pw");
}

/** Edit the owner's contact details. The e-mail must stay unique (it is the sign-in name). */
export async function updateMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const email = str(fd, "email").toLowerCase();
  const data = { email, name: str(fd, "name", 120), companyName: str(fd, "companyName", 120), phone: str(fd, "phone", 30) };
  if (!EMAIL_RE.test(email)) back(id, "bad_email");
  const m = await merchantOr404(id);
  if (email !== m.email && (await db.merchant.findUnique({ where: { email }, select: { id: true } }))) back(id, "email_taken");
  await db.merchant.update({ where: { id }, data });
  await adminAudit("edit", id, email !== m.email ? `e-mail changed` : "details");
  back(id, "edited");
}

async function managerOf(fd: FormData) {
  const mid = str(fd, "mid");
  const id = str(fd, "manager");
  const mgr = await db.manager.findFirst({ where: { id, merchantId: mid }, select: { id: true, email: true, merchantId: true, name: true } });
  if (!mgr) back(mid, "missing");
  return mgr!;
}

export async function setManagerPassword(fd: FormData) {
  await requireAdmin();
  const mgr = await managerOf(fd);
  const pw = String(fd.get("password") ?? "");
  if (pw.length < 8 || pw.length > 200) back(mgr.merchantId, "pw_short");
  await db.manager.update({ where: { id: mgr.id }, data: { passwordHash: await hashPassword(pw), sessionVersion: { increment: 1 } } });
  clearLoginGuard(mgr.email);
  await adminAudit("password", mgr.merchantId, `staff ${mgr.name}`);
  back(mgr.merchantId, "pw");
}

/** Activate / deactivate a staff member (a deactivated one cannot use the scanner; sessions end). */
export async function toggleManager(fd: FormData) {
  await requireAdmin();
  const mgr = await managerOf(fd);
  const active = str(fd, "active") === "1";
  await db.manager.update({ where: { id: mgr.id }, data: { active, ...(active ? {} : { sessionVersion: { increment: 1 } }) } });
  await adminAudit("staff", mgr.merchantId, `${mgr.name} ${active ? "activated" : "deactivated"}`);
  back(mgr.merchantId, active ? "staff_on" : "staff_off");
}

/** End every session of the owner and all staff of a merchant. */
export async function signOutEverywhere(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await merchantOr404(id);
  await db.$transaction([
    db.merchant.update({ where: { id }, data: { sessionVersion: { increment: 1 } } }),
    db.manager.updateMany({ where: { merchantId: id }, data: { sessionVersion: { increment: 1 } } }),
  ]);
  await adminAudit("signout_all", id);
  back(id, "signed_out");
}
