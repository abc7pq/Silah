// Per-manager permissions (Business plan: «صلاحيات مخصصة لكل موظف»). Pure module: safe in client components.
// Stored on Manager.permissions as a JSON array of PermissionKey. "" (the column default) means every permission, so
// managers created before round 5 keep working unchanged. On plans without `staff_roles` the stored list is ignored
// and every manager has every permission (the owner cannot narrow them there).
// Round 6: «إصدار البطاقات» ("issue") and «إرسال الإشعارات» ("push") were removed: the scanner has neither feature (nor
// does the reference). Lists stored before that may still contain them; parsePermissions drops unknown keys, so they
// are harmless, and a list that held every remaining key now reads as "every permission".

export type PermissionKey = "earn" | "redeem" | "customers" | "reports";

export const PERMISSIONS: { key: PermissionKey; label: string; hint: string }[] = [
  { key: "earn", label: "إضافة الأختام والنقاط", hint: "إضافة ختم أو نقاط أو زيارة أو رصيد عند الشراء" },
  { key: "redeem", label: "صرف المكافآت", hint: "صرف مكافأة أو خصم أو استخدام قسيمة أو هدية" },
  { key: "customers", label: "رؤية بيانات العملاء", hint: "الاسم الكامل ورقم الجوال والبريد والبحث بها" },
  { key: "reports", label: "عرض التقارير", hint: "عدّاد عمليات اليوم ومكافآته في الماسح" },
];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

/** Parse the stored column. "" or invalid JSON → every permission. */
export function parsePermissions(raw: string | null | undefined): PermissionKey[] {
  if (!raw) return [...ALL_PERMISSIONS];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? ALL_PERMISSIONS.filter((k) => v.includes(k)) : [...ALL_PERMISSIONS];
  } catch {
    return [...ALL_PERMISSIONS];
  }
}

/** Serialise for storage; the full set is stored as "" so a later new permission is granted by default. */
export function serializePermissions(keys: PermissionKey[]): string {
  const set = ALL_PERMISSIONS.filter((k) => keys.includes(k));
  return set.length === ALL_PERMISSIONS.length ? "" : JSON.stringify(set);
}

/** Effective permissions: the stored list only counts when the plan includes `staff_roles`. */
export function effectivePermissions(raw: string | null | undefined, planHasStaffRoles: boolean): PermissionKey[] {
  return planHasStaffRoles ? parsePermissions(raw) : [...ALL_PERMISSIONS];
}

export const permissionLabel = (k: PermissionKey) => PERMISSIONS.find((p) => p.key === k)?.label ?? k;

/** Arabic refusal shown in the scanner and returned by the API. */
export const deniedMessage = (k: PermissionKey) => `ليست لديك صلاحية «${permissionLabel(k)}». اطلب من صاحب الحساب تفعيلها لك.`;
