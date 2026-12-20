import Link from "next/link";
import { EMAIL_BAD_MSG, PASSWORD_LATIN_MSG, PASSWORD_SPACE_MSG } from "@/lib/latin";

/** Previous / next links that keep the current filters (`qs` without page). */
export function AdminPager({ base, qs, page, size, total }: { base: string; qs: string; page: number; size: number; total: number }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const href = (p: number) => `${base}?${qs ? `${qs}&` : ""}page=${p}`;
  return (
    <nav aria-label="التنقل بين الصفحات" className="mt-3 flex items-center justify-between text-xs text-mut">
      <span>
        <bdi className="en">{total === 0 ? 0 : (page - 1) * size + 1}–{Math.min(total, page * size)}</bdi> من <bdi className="en">{total}</bdi>
      </span>
      <span className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className="btn btn-white">السابق</Link>}
        {page < pages && <Link href={href(page + 1)} className="btn btn-white">التالي</Link>}
      </span>
    </nav>
  );
}

const NOTICES: Record<string, string> = {
  plan: "تم تغيير الباقة (تاريخ الانتهاء كما هو).",
  activated: "تم تفعيل الاشتراك.",
  sub_end: "تم إنهاء الاشتراك: يعمل الحساب 3 أيام مهلة ثم يتوقف.",
  req: "تم تحديث الطلب.",
  revoked: "تم إلغاء الرمز.",
  trial: "تم تمديد التجربة.",
  trial_end: "تم إنهاء التجربة.",
  suspended: "تم إيقاف الحساب وإنهاء كل جلساته.",
  unsuspended: "تم إعادة تفعيل الحساب.",
  handled: "تم تعليم الطلب كمُعالج.",
  reopened: "أعيد فتح الطلب.",
  note: "تم حفظ الملاحظة.",
  pw: "تم تعيين كلمة المرور الجديدة وإنهاء جلسات صاحبها.",
  edited: "تم حفظ البيانات.",
  edited_reset: "تم حفظ البيانات. ما تغيّر من البريد أو الجوال لم يعد مؤكَّدًا حتى يؤكده التاجر من جديد (أو تؤكد البريد يدويًا).",
  bad_phone: "رقم الجوال غير صحيح، مثل 05X XXX XXXX، لم يتغير شيء.",
  phone_2fa: "جوال هذا التاجر يستقبل رموز الدخول (التحقق بخطوتين برسالة نصية)، لم يتغير شيء. إن كان الطلب منه فعلًا، أوقف التحقق بخطوتين من «إيقافه (إعادة ضبط)» أولًا ثم غيّر الرقم.",
  staff_on: "تم تفعيل الموظف.",
  staff_off: "تم إيقاف الموظف وإنهاء جلساته.",
  signed_out: "تم إنهاء كل الجلسات (المالك والموظفين).",
  email_verified: "تم تأكيد بريد التاجر يدويًا.",
  "2fa_reset": "تم إيقاف التحقق بخطوتين لهذا التاجر، وأُنهيت جلساته.",
  pw_short: "كلمة المرور 8 أحرف على الأقل، لم يتغير شيء.",
  pw_weak: "كلمة المرور سهلة التخمين (شائعة أو متتالية)، لم يتغير شيء.",
  pw_latin: `${PASSWORD_LATIN_MSG}، لم يتغير شيء.`,
  pw_space: `${PASSWORD_SPACE_MSG}، لم يتغير شيء.`,
  bad_email: `${EMAIL_BAD_MSG}، لم يتغير شيء.`,
  email_taken: "هذا البريد مستخدم لحساب آخر، لم يتغير شيء.",
  suspended_open: "الحساب موقوف: أعد تفعيله أولًا لفتح لوحته.",
  no_end: "الحساب بلا تاريخ انتهاء، لم يتغير شيء. من صفحة التاجر اختر «بلا انتهاء»، أو أنهِ الاشتراك أولًا إن أردت تاريخًا.",
  bad: "قيمة غير صحيحة، لم يتغير شيء.",
  missing: "العنصر غير موجود.",
  deleted: "تم حذف الحساب وكل بياناته.",
  delete_confirm: "البريد المكتوب لا يطابق بريد التاجر، لم يُحذف شيء.",
};

export function Notice({ done }: { done: string }) {
  const text = NOTICES[done];
  if (!text) return null;
  const bad = ["bad", "delete_confirm", "missing", "pw_short", "pw_weak", "pw_latin", "pw_space", "bad_email", "email_taken", "bad_phone", "phone_2fa", "suspended_open", "no_end"].includes(done);
  return (
    <p role="status" className={`mb-4 rounded-lg px-3 py-2 text-sm ${bad ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}>
      {text}
    </p>
  );
}
