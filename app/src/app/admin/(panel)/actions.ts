"use server";

/**
 * Platform-owner actions on /admin. Every one checks the admin session itself (a "use server" function is a public
 * endpoint), writes an AdminAudit row, and redirects back with a short ?done= notice.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { adminAudit, requireAdmin } from "@/lib/admin";
import { createResetToken, RESET_TTL_MS } from "@/lib/auth";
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
