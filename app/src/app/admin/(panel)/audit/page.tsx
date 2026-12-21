import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { dt, paging } from "@/components/admin/fmt";
import { AdminPager } from "@/components/admin/Pager";

export const metadata: Metadata = { title: "سجل الإدارة" };

const ACTIONS: Record<string, string> = {
  login: "دخول",
  login_failed: "محاولة دخول فاشلة",
  plan: "تغيير باقة",
  trial: "التجربة",
  suspend: "إيقاف",
  unsuspend: "إعادة تفعيل",
  reset_link: "رابط كلمة مرور",
  lead: "طلب اتصال",
  open_as: "فتح لوحة التاجر",
  password: "تعيين كلمة مرور",
  edit: "تعديل بيانات",
  staff: "موظف",
  signout_all: "إنهاء كل الجلسات",
  email_verified: "تأكيد البريد يدويًا",
  "2fa_reset": "إيقاف التحقق بخطوتين",
  delete: "حذف حساب",
  prune: "حذف تلقائي لحساب فارغ",
};

export default async function Audit({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, size, skip } = paging(sp, 50);
  const [total, rows] = await Promise.all([db.adminAudit.count(), db.adminAudit.findMany({ orderBy: { createdAt: "desc" }, skip, take: size })]);
  const ids = [...new Set(rows.map((r) => r.target).filter(Boolean))];
  const merchants = ids.length ? await db.merchant.findMany({ where: { id: { in: ids } }, select: { id: true, companyName: true, name: true } }) : [];
  const name = new Map(merchants.map((m) => [m.id, m.companyName || m.name]));

  return (
    <>
      <h1 className="h1">سجل الإدارة</h1>
      <p className="sub">كل دخول إلى هذه الصفحات وكل تغيير قمت به، مع عنوان الجهاز. لا يُعدَّل ولا يُحذف من هنا.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>الوقت</th><th>الإجراء</th><th>على</th><th>التفاصيل</th><th>العنوان</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="en text-xs text-mut">{dt(r.createdAt)}</td>
                <td><span className={`bd ${r.action === "login_failed" ? "bd-red" : "bd-gr"}`}>{ACTIONS[r.action] ?? r.action}</span></td>
                <td className="text-[12.5px]">
                  {name.has(r.target) ? <Link href={`/admin/merchants/${r.target}`} className="text-navy hover:underline">{name.get(r.target)}</Link> : r.target ? <bdi className="en text-xs">{r.target}</bdi> : "—"}
                </td>
                <td className="max-w-80 truncate text-xs" title={r.detail}>{r.detail || "—"}</td>
                <td className="en text-xs text-mut">{r.ip || "—"}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="py-8 text-center text-mut">لا شيء بعد</td></tr>}
          </tbody>
        </table>
      </div>
      <AdminPager base="/admin/audit" qs="" page={page} size={size} total={total} />
    </>
  );
}
