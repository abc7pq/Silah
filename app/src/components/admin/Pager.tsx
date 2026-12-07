import Link from "next/link";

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
  plan: "تم تغيير الباقة.",
  trial: "تم تمديد التجربة.",
  trial_end: "تم إنهاء التجربة.",
  suspended: "تم إيقاف الحساب وإنهاء كل جلساته.",
  unsuspended: "تم إعادة تفعيل الحساب.",
  handled: "تم تعليم الطلب كمُعالج.",
  reopened: "أعيد فتح الطلب.",
  note: "تم حفظ الملاحظة.",
  bad: "قيمة غير صحيحة، لم يتغير شيء.",
  missing: "العنصر غير موجود.",
};

export function Notice({ done }: { done: string }) {
  const text = NOTICES[done];
  if (!text) return null;
  const bad = done === "bad" || done === "missing";
  return (
    <p role="status" className={`mb-4 rounded-lg px-3 py-2 text-sm ${bad ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}>
      {text}
    </p>
  );
}
