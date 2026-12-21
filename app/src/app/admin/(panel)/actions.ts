"use server";

/**
 * Platform-owner actions on /admin. Every one checks the admin session itself (a "use server" function is a public
 * endpoint), writes an AdminAudit row, and redirects back with a short ?done= notice.
 */
import { revalidatePath } from "next/cache";
import { passwordProblem } from "@/lib/passwordPolicy";
import { PASSWORD_LATIN_MSG, PASSWORD_SPACE_MSG } from "@/lib/latin";
import { editAuditDetail, planMerchantEdit } from "@/lib/adminEdit";
import { maskEmail } from "@/lib/phone";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { adminAudit, requireAdmin, startImpersonation, stopImpersonation } from "@/lib/admin";
import { clearLoginGuard, createResetToken, hashPassword, RESET_TTL_MS, retireAuthTokens } from "@/lib/auth";
import { PLAN } from "@/config/plans";
import { fmtDateRiyadh, isLocked, monthsText } from "@/lib/access";
import { endOfRiyadhDayAfter } from "@/lib/cardModel";
import { activate, closeOpenRequests, createCode, monthsValue, resyncHolders, wouldEndOpenAccount } from "@/lib/subscriptions";
import { publicUrl } from "@/lib/publicUrl";
import { voidWalletPasses } from "@/lib/wallet/sync";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

async function merchantOr404(id: string) {
  const m = await db.merchant.findUnique({ where: { id }, select: { id: true, plan: true, trial: true, trialEndsAt: true, paidUntil: true, suspendedAt: true, email: true, phone: true, twoFactor: true } });
  if (!m) redirect("/admin/merchants?done=missing");
  return m;
}

const back = (id: string, done: string): never => {
  revalidatePath(`/admin/merchants/${id}`);
  revalidatePath("/admin", "layout");
  redirect(`/admin/merchants/${id}?done=${done}`);
};

/** Months from a form field (`monthsValue`): 1–36, or 0 = no end date only where `allowOpen`; NaN for an empty or invalid field. */
const monthsField = (fd: FormData, allowOpen: boolean) => monthsValue(str(fd, "months", 4), allowOpen);

/**
 * Activate a subscription after the merchant paid (outside Silah): `months` are added to the time the merchant
 * already has; 0 = active with no end date (showcase, partners). Closes the merchant's open subscribe request.
 */
export async function activateMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const from = str(fd, "from") === "subs" ? "subs" : "merchant";
  // «بلا انتهاء» (0) is a deliberate choice on the merchant page only; on /admin/subscriptions the field holds the months
  // the merchant asked for, and an emptied field is a mistake, never a lifetime subscription (review 2026-12-21, ADM-1)
  const months = monthsField(fd, from !== "subs");
  const fail = (): never => (from === "subs" ? subsBack("bad") : back(id, "bad"));
  if (Number.isNaN(months)) fail();
  const m = await merchantOr404(id);
  // an account with no end date keeps it: months would give it one (review 2026-12-19B, L27)
  if (wouldEndOpenAccount(m, months)) {
    if (from === "subs") subsBack("no_end");
    back(id, "no_end");
  }
  const { paidUntil, before } = await activate(id, PLAN.id, months || null);
  await closeOpenRequests(id);
  await adminAudit("activate", id, `${months ? monthsText(months) : "no end"} → ${fmtDateRiyadh(paidUntil)} (was ${before.trial ? "trial" : "paid"} until ${fmtDateRiyadh(before.trial ? before.trialEndsAt : before.paidUntil)})`);
  if (from === "subs") subsBack("activated");
  back(id, "activated");
}

/**
 * Delete a merchant and everything it owns (round 20: the merchant's «اطلب حذف حسابي», confirmed by phone). The owner
 * types the merchant's e-mail to confirm. Wallet passes are voided first (Apple keeps a void pass, Google objects are
 * expired), like deleting a card; then the row goes and the database cascades to cards, customers, transactions, staff.
 * The audit row keeps the id, a masked e-mail and the counts, never the address itself: the site promises «يُحذف الحساب
 * وكل بياناته نهائيًا» (review 2026-12-19B, L35; owner decision 8).
 */
export async function deleteMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const m = await merchantOr404(id);
  if (str(fd, "confirm").toLowerCase() !== m.email.toLowerCase()) back(id, "delete_confirm");
  const [cards, customers] = await Promise.all([db.card.findMany({ where: { merchantId: id }, select: { id: true } }), db.customer.count({ where: { merchantId: id } })]);
  let voided = 0;
  // googleJobs: false → the Google objects are voided now, by id (the merchant's scheduled jobs are cascaded away; round 35, M19)
  for (const c of cards) voided += await voidWalletPasses({ cardId: c.id }, 8000, { googleJobs: false }).catch(() => 0);
  await db.merchant.delete({ where: { id } });
  // earlier rows about this account named its staff («staff <name>»): the names go with the account, the rows stay
  await db.adminAudit.updateMany({ where: { target: id, action: { in: ["staff", "password"] } }, data: { detail: "" } }).catch(() => {});
  await adminAudit("delete", id, `${maskEmail(m.email)} · ${cards.length} cards · ${customers} customers · ${voided} wallet passes voided`);
  revalidatePath("/admin", "layout");
  redirect("/admin/merchants?done=deleted");
}

/** End the subscription now (refund, cancellation): the usual grace days follow, then the account locks. */
export async function endSubscription(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const m = await merchantOr404(id);
  if (m.trial) back(id, "bad");
  await db.merchant.update({ where: { id }, data: { paidUntil: new Date() } });
  await adminAudit("subscription", id, "ended now");
  back(id, "sub_end");
}

/* ---------- subscribe requests and activation codes (/admin/subscriptions) ---------- */

const subsBack = (done: string): never => {
  revalidatePath("/admin", "layout");
  redirect(`/admin/subscriptions?done=${done}`);
};

const REQUEST_STATUSES = ["new", "contacted", "paid", "declined"];

export async function setRequestStatus(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const status = str(fd, "status");
  if (!REQUEST_STATUSES.includes(status)) subsBack("bad");
  const r = await db.subscriptionRequest.findUnique({ where: { id }, select: { id: true, merchantId: true } });
  if (!r) subsBack("missing");
  await db.subscriptionRequest.update({
    where: { id },
    data: { status, handledAt: status === "new" ? null : new Date(), ...(fd.has("adminNote") ? { adminNote: str(fd, "adminNote", 1000) } : {}) },
  });
  await adminAudit("sub_request", r!.merchantId, `${id} → ${status}`);
  subsBack("req");
}

/**
 * A one-time activation code, shown once to the admin (only its hash is stored). Bound to a merchant when made from
 * their request or page, so it works on that account only; unbound codes work on any account.
 */
export async function createActivationCode(input: { plan?: string; months: number; merchantId?: string; requestId?: string; note?: string }): Promise<{ code: string; expiresAt: string; summary: string } | { error: string }> {
  await requireAdmin();
  const months = Math.floor(Number(input.months));
  if (!(months >= 1 && months <= 36)) return { error: "اختر المدة (1–36 شهرًا)" };
  const merchantId = String(input.merchantId || "") || null;
  if (merchantId && !(await db.merchant.findUnique({ where: { id: merchantId }, select: { id: true } }))) return { error: "التاجر غير موجود" };
  const c = await createCode({ plan: PLAN.id, months, merchantId, requestId: String(input.requestId || "") || null, note: String(input.note || "") });
  await adminAudit("code", merchantId ?? "", `created …${c.code.slice(-4)} · ${months} mo${merchantId ? "" : " · any account"}`);
  revalidatePath("/admin/subscriptions");
  return { code: c.code, expiresAt: fmtDateRiyadh(c.expiresAt), summary: `${PLAN.name} · ${monthsText(months)}` };
}

export async function revokeCode(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const r = await db.activationCode.updateMany({ where: { id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!r.count) subsBack("missing");
  await adminAudit("code", "", `revoked ${id}`);
  subsBack("revoked");
}

/** Add days to the trial (from its current end, or from now when it already ended). Not for a subscriber: putting
 *  them back on trial would drop their paid end date when the trial ends — activate more months instead. */
export async function extendTrial(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const days = Math.floor(Number(str(fd, "days", 4)));
  if (!Number.isFinite(days) || days < 1 || days > 365) back(id, "bad");
  const m = await merchantOr404(id);
  if (!m.trial) back(id, "bad");
  const from = Math.max(Date.now(), m.trialEndsAt ? m.trialEndsAt.getTime() : 0);
  // «تنتهي التجربة في DD/MM» means the whole of that Riyadh day, like a paid end (review 2026-12-21C, TIME-4)
  const until = endOfRiyadhDayAfter(new Date(from), days);
  await db.merchant.update({ where: { id }, data: { trial: true, trialEndsAt: until } });
  // a trial extended past a lock opens the account again: its passes get their branch locations back (LC-5)
  if (isLocked(m)) resyncHolders(id);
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
 * Suspend: the dashboard and scanner refuse the account and every signed-in session (owner and staff) ends now; no
 * message goes to its customers (round 28) and its join links issue no new card (round 37, decision 6: `joinClosed`).
 * Customer cards and wallet passes keep working, so the merchant's existing customers are not affected.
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
  const m = await merchantOr404(id);
  await db.merchant.update({ where: { id }, data: { suspendedAt: null, suspendReason: "" } });
  // best effort: the account's passes are rebuilt with what it has now (review 2026-12-21C, LC-5)
  if (m.suspendedAt && !isLocked(m)) resyncHolders(id);
  await adminAudit("unsuspend", id);
  back(id, "unsuspended");
}

/**
 * A one-time password reset link for the merchant, shown to the admin to send by WhatsApp / phone (the fallback
 * when e-mail delivery is off, or the merchant cannot reach their mailbox). Only the hash is stored; earlier unused
 * links of the merchant stop working.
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
  const pwBad = passwordProblem(pw);
  if (pwBad) back(id, pwBad === PASSWORD_LATIN_MSG ? "pw_latin" : pwBad === PASSWORD_SPACE_MSG ? "pw_space" : "pw_weak");
  const m = await merchantOr404(id);
  // a reset link issued before stops working (review 2026-12-21C, AUTHZ-1)
  await db.$transaction([db.merchant.update({ where: { id }, data: { passwordHash: await hashPassword(pw), sessionVersion: { increment: 1 } } }), retireAuthTokens(id, ["reset"])]);
  clearLoginGuard(m.email);
  await adminAudit("password", id, "owner");
  back(id, "pw");
}

/**
 * Edit the owner's contact details. The e-mail must stay unique (it is the sign-in name). The rules (phone stored in
 * international form, a changed phone or e-mail loses its confirmation, no phone change while SMS two-step sign-in is
 * on) are `planMerchantEdit` (lib/adminEdit; round 37, review 2026-12-19B M15 + L28).
 */
export async function updateMerchant(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const m = await merchantOr404(id);
  const plan = planMerchantEdit(m, { email: str(fd, "email"), name: str(fd, "name", 120), companyName: str(fd, "companyName", 120), phone: str(fd, "phone", 30) });
  if (!plan.ok) return back(id, plan.code);
  if (plan.emailChanged && (await db.merchant.findUnique({ where: { email: plan.data.email }, select: { id: true } }))) back(id, "email_taken");
  // a changed e-mail retires the links sent to the old mailbox, in the same transaction (review 2026-12-21C, AUTHZ-1)
  await db.$transaction([db.merchant.update({ where: { id }, data: plan.data }), ...(plan.retireTokens.length ? [retireAuthTokens(id, plan.retireTokens)] : [])]);
  await adminAudit("edit", id, `${editAuditDetail(plan)}${plan.retireTokens.length ? " · links retired" : ""}`);
  back(id, plan.emailChanged || plan.phoneChanged ? "edited_reset" : "edited");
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
  const pwBad = passwordProblem(pw);
  if (pwBad) back(mgr.merchantId, pwBad === PASSWORD_LATIN_MSG ? "pw_latin" : pwBad === PASSWORD_SPACE_MSG ? "pw_space" : "pw_weak");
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

/** Confirm a merchant's e-mail by hand (round 18), e.g. when the confirmation e-mail never arrives and the admin has
 *  checked the address another way. Audited. */
export async function markEmailVerified(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await merchantOr404(id);
  await db.merchant.updateMany({ where: { id, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
  await adminAudit("email_verified", id);
  back(id, "email_verified");
}

/** Turn off a merchant's two-step sign-in (round 19), for an owner who lost the phone and the backup codes, after the
 *  admin has checked who is asking. Ends every session of the owner; audited. */
export async function resetTwoFactor(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await merchantOr404(id);
  // a reset link issued while the second step guarded the account would now sign straight in: retired (review 2026-12-21C, AUTHZ-1)
  await db.$transaction([
    db.merchant.update({
      where: { id },
      data: { twoFactor: "", totpSecret: "", totpLastStep: 0, backupCodes: "[]", twoFactorVersion: { increment: 1 }, sessionVersion: { increment: 1 } },
    }),
    retireAuthTokens(id, ["reset"]),
  ]);
  await adminAudit("2fa_reset", id);
  back(id, "2fa_reset");
}

/** End every session of the owner and all staff of a merchant. */
export async function signOutEverywhere(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  await merchantOr404(id);
  await db.$transaction([
    db.merchant.update({ where: { id }, data: { sessionVersion: { increment: 1 }, twoFactorVersion: { increment: 1 } } }),
    db.manager.updateMany({ where: { merchantId: id }, data: { sessionVersion: { increment: 1 } } }),
  ]);
  await adminAudit("signout_all", id);
  back(id, "signed_out");
}
