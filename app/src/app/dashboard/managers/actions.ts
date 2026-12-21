"use server";

import { revalidatePath } from "next/cache";
import { passwordProblem } from "@/lib/passwordPolicy";
import { emailProblem } from "@/lib/latin";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireMerchant, hashPassword } from "@/lib/auth";
import { checkLimit, hasFeature, withMerchantLock } from "@/lib/limits";
import { ALL_PERMISSIONS, serializePermissions, type PermissionKey } from "@/lib/permissions";
import { origin } from "@/lib/origin";
import { cleanName, storedPhone } from "@/lib/phone";
import { emailConfigured, sendStaffInviteEmail } from "@/lib/email";
import { hit } from "@/lib/rateLimit";

export type ManagerInput = {
  id?: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  password2: string;
  locationId: string;
  notes: string;
  /** Business plan («صلاحيات مخصصة لكل موظف»); ignored on other plans, where every manager has every permission. */
  permissions?: PermissionKey[];
};

export type MgrResult = { ok: true; id: string; invite?: string; phone?: string; emailed?: boolean } | { ok: false; error: string; field?: keyof ManagerInput };

export async function saveManager(input: ManagerInput): Promise<MgrResult> {
  const m = await requireMerchant();
  // no bidi overrides or invisible-only names in the staff report and alerts (review 2026-12-21C, INPUT-8)
  const name = cleanName(String(input.name ?? "")).slice(0, 80);
  const email = String(input.email ?? "").trim().toLowerCase().slice(0, 120);
  const phone = String(input.phone ?? "").trim().slice(0, 30);
  const notes = String(input.notes ?? "").trim().slice(0, 200);
  const pw = String(input.password ?? "");
  const pw2 = String(input.password2 ?? "");
  if (!name) return { ok: false, error: "أدخل الاسم الكامل.", field: "name" };
  // an existing staff row keeps its stored e-mail without re-validation (the Latin rule applies to new or changed addresses)
  const same = input.id ? await db.manager.findFirst({ where: { id: String(input.id), merchantId: m.id, email }, select: { id: true } }) : null;
  const emailBad = same ? null : emailProblem(email);
  if (emailBad) return { ok: false, error: emailBad, field: "email" };
  const stored = storedPhone(phone);
  if (!stored) return { ok: false, error: "أدخل رقم جوال صحيحًا، مثل 05X XXX XXXX", field: "phone" };
  const isNew = !input.id;
  if (isNew || pw) {
    const weak = passwordProblem(pw, email);
    if (weak) return { ok: false, error: weak + ".", field: "password" };
    if (pw !== pw2) return { ok: false, error: "كلمتا المرور غير متطابقتين.", field: "password2" };
  }
  let locationId: string | null = String(input.locationId ?? "") || null;
  if (locationId && !(await db.location.findFirst({ where: { id: locationId, merchantId: m.id }, select: { id: true } }))) locationId = null;

  const clash = await db.manager.findUnique({ where: { email } });
  // staff e-mails are unique across Silah: a neutral answer, so it never tells one business that an address is staff
  // at another (review 2026-12-12); within this business the list shows it anyway
  if (clash && clash.id !== input.id)
    return { ok: false, error: clash.merchantId === m.id ? "هذا البريد مستخدم لموظف آخر في نشاطك." : "تعذّر استخدام هذا البريد. جرّب بريدًا آخر.", field: "email" };

  // per-manager permissions only on plans with staff_roles; otherwise the stored value is left as it is
  const roles = hasFeature(m, "staff_roles");
  const perms = roles && Array.isArray(input.permissions) ? serializePermissions(ALL_PERMISSIONS.filter((k) => input.permissions!.includes(k))) : null;

  let id = input.id ?? "";
  try {
    if (isNew) {
      // hashed before the lock is taken: the lock is held only for the count and the insert
      const passwordHash = await hashPassword(pw);
      // count and insert under the merchant's "scanners" lock (round 26): two saves at once cannot both pass the count
      const r = await withMerchantLock(m.id, "scanners", async (tx): Promise<{ error: string } | { id: string }> => {
        const over = checkLimit(m, "scanners", await tx.manager.count({ where: { merchantId: m.id } }));
        if (over) return { error: over };
        // "" (all permissions) is the column default, so it is only written when the owner narrowed it
        return { id: (await tx.manager.create({ data: { merchantId: m.id, name, email, phone: stored, notes, locationId, passwordHash, ...(perms ? { permissions: perms } : {}) } })).id };
      });
      if ("error" in r) return { ok: false, error: r.error };
      id = r.id;
    } else {
      const r = await db.manager.updateMany({
        where: { id, merchantId: m.id },
        // a new password ends this manager's open scanner sessions (tokens carry Manager.sessionVersion)
        data: { name, email, phone: stored, notes, locationId, ...(pw ? { passwordHash: await hashPassword(pw), sessionVersion: { increment: 1 } } : {}), ...(perms !== null ? { permissions: perms } : {}) },
      });
      if (!r.count) return { ok: false, error: "الموظف غير موجود." };
    }
  } catch (e) {
    // a double submit, or the same e-mail saved twice at once: Manager.email is @unique — the same answer as the check above
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "تعذّر استخدام هذا البريد. جرّب بريدًا آخر.", field: "email" };
    throw e;
  }

  // a new staff member's login message comes back for the owner to copy or send on WhatsApp (round 16), and since
  // round 18 it is also e-mailed to the staff member when e-mail delivery is on. The password is never in either: the
  // owner tells it in person
  const invite = isNew
    ? `مرحبًا ${name}، أضافك ${m.companyName || "صاحب النشاط"} موظفًا في ماسح صِلة.\nافتح: ${await origin()}/scanner\nالبريد: ${email}\nكلمة المرور: يعطيك إياها صاحب النشاط.`
    : undefined;
  // the invite e-mail goes out only from an account whose own e-mail is confirmed, at most 10 a day per account: an
  // unconfirmed trial account could otherwise relay merchant-written text to any address (review 2026-12-21, SEC2-3)
  const mayEmail = isNew && emailConfigured() && !!m.emailVerifiedAt && hit(`staff-invite:${m.id}`, 10, 24 * 36e5).ok;
  const emailed = mayEmail ? (await sendStaffInviteEmail({ merchantId: m.id, business: m.companyName, name, email })) === "sent" : false;
  revalidatePath("/dashboard/managers");
  return { ok: true, id, invite, phone: stored, emailed };
}

export async function setManagerActive(id: string, active: boolean): Promise<MgrResult> {
  const m = await requireMerchant();
  // deactivating signs the manager out of every scanner at once (tokens carry Manager.sessionVersion)
  const r = await db.manager.updateMany({ where: { id, merchantId: m.id }, data: { active: !!active, ...(active ? {} : { sessionVersion: { increment: 1 } }) } });
  revalidatePath("/dashboard/managers");
  return r.count ? { ok: true, id } : { ok: false, error: "الموظف غير موجود." };
}

export async function deleteManager(id: string): Promise<MgrResult> {
  const m = await requireMerchant();
  const r = await db.manager.deleteMany({ where: { id, merchantId: m.id } });
  revalidatePath("/dashboard/managers");
  return r.count ? { ok: true, id } : { ok: false, error: "الموظف غير موجود." };
}
