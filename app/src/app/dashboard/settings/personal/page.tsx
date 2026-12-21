import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { BUSINESS_TYPES } from "@/config/cardTypes";
import { formatPhone } from "@/lib/phone";
import { requestAccountDeletion, savePersonal, signOutOtherDevices } from "../../actions";
import { jsonObject } from "@/lib/jsonObject";
import { SecuritySection } from "@/components/dashboard/SecuritySection";
import { isSaudiMobile, smsConfigured } from "@/lib/sms";
import { backupCodesLeft } from "@/lib/twoFactorCore";
import { PASSWORD_HINT, PASSWORD_LATIN_MSG, PASSWORD_SPACE_MSG } from "@/lib/latin";
import { fmtDateRiyadh } from "@/lib/access";

export default async function Personal({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; signedOut?: string; backupLeft?: string; deleteRequested?: string }> }) {
  const m = await requireMerchant();
  const sp = await searchParams;
  const ms = jsonObject(m.settings);
  const p = (ms.personal ?? {}) as Record<string, string>;
  const deleteRequestedAt = typeof ms.deleteRequestedAt === "string" ? ms.deleteRequestedAt : "";
  return (
    <Main>
      <h1 className="h1 mb-3.5">الإعدادات الشخصية</h1>
      {sp.saved && <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">تم الحفظ.</div>}
      {sp.error && <div className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{sp.error === "phone" ? "رقم الجوال غير صحيح، مثل 05X XXX XXXX. لم تُحفظ التغييرات." : sp.error === "phone2fa" ? "رقم الجوال يستقبل رموز الدخول (التحقق بخطوتين برسالة نصية). أوقف التحقق بخطوتين أولًا لتغيير الرقم. لم تُحفظ التغييرات." : sp.error === "current" ? "كلمة المرور الحالية غير صحيحة." : sp.error === "current_limit" ? "محاولات كثيرة لكلمة المرور الحالية. انتظر 15 دقيقة ثم حاول مرة أخرى." : sp.error === "weak" ? "كلمة المرور الجديدة سهلة التخمين. اختر كلمة أخرى تمزج حروفًا وأرقامًا." : sp.error === "latin" ? `${PASSWORD_LATIN_MSG}. لم تُحفظ التغييرات.` : sp.error === "space" ? `${PASSWORD_SPACE_MSG}. لم تُحفظ التغييرات.` : "كلمة المرور الجديدة 8 أحرف على الأقل ويجب أن تتطابق."}</div>}
      <form action={savePersonal} className="grid gap-3.5 lg:grid-cols-[260px_1fr]">
        <div className="box text-center">
          <div className="mx-auto my-2.5 grid h-[180px] w-[180px] place-items-center rounded-full bg-line text-mut"><Icon name="mgr" size={48} /></div>
          <b>{m.name}</b>
          <div className="sub en">{m.email}</div>
        </div>
        <div className="box">
          <div className="grid gap-2.5 md:grid-cols-2">
            <div><label className="lb" htmlFor="pf-1">الاسم الأول *</label><input id="pf-1" name="name" required defaultValue={m.name} className="inp" /></div>
            <div><label className="lb" htmlFor="pf-2">اسم العائلة</label><input id="pf-2" name="lastName" defaultValue={p.lastName} className="inp" /></div>
            <div><label className="lb" htmlFor="pf-3">اسم الشركة</label><input id="pf-3" name="companyName" defaultValue={m.companyName} className="inp" /></div>
            <div><label className="lb" htmlFor="pf-4">فئة النشاط</label><select id="pf-4" name="businessType" defaultValue={m.businessType} className="inp"><option value="">—</option>{BUSINESS_TYPES.map((b) => <option key={b}>{b}</option>)}</select></div>
            <div><label className="lb" htmlFor="pf-5">البريد *</label><input id="pf-5" disabled defaultValue={m.email} className="inp en text-end" dir="ltr" aria-describedby="pf-5-why" /><p id="pf-5-why" className="mt-1 text-[11px] text-mut">البريد هو اسم الدخول ولا يمكن تغييره من هنا — تواصل مع الدعم لتغييره.</p></div>
            <div><label className="lb" htmlFor="pf-6">الجوال <span className="font-normal text-mut">(للتواصل معك)</span></label><input id="pf-6" name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={formatPhone(m.phone)} placeholder="05X XXX XXXX" className="inp en text-end" dir="ltr" /></div>
            {/* round 16: country, language, time zone, currency and date format were saved but nothing used them */}
          </div>
          <h2 className="h2 mt-5">تغيير كلمة المرور</h2>
          <div className="grid gap-2.5 md:grid-cols-3">
            {/* tells password managers whose password this is, so they don't fill the e-mail into «الجوال» (QA 2026-12-08) */}
            <input type="email" name="username" autoComplete="username" value={m.email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
            <input name="current" type="password" autoComplete="current-password" placeholder="كلمة المرور الحالية" aria-label="كلمة المرور الحالية" className="inp en text-end" />
            <input name="password" type="password" autoComplete="new-password" placeholder="كلمة المرور الجديدة" aria-label="كلمة المرور الجديدة" className="inp en text-end" />
            <input name="password2" type="password" autoComplete="new-password" placeholder="تأكيد كلمة المرور" aria-label="تأكيد كلمة المرور" className="inp en text-end" />
          </div>
          <p className="mt-1.5 text-[12.5px] text-mut">{PASSWORD_HINT}.</p>
          <div className="mt-3.5">
            <button className="btn">حفظ</button>
          </div>
        </div>
      </form>
      {sp.backupLeft !== undefined && (
        <div className="mt-3.5 rounded-lg bg-amber-soft/60 px-3 py-2 text-sm text-navy" role="status">
          دخلت برمز احتياطي، وبقي لديك {Number(sp.backupLeft) || 0} من 10. {Number(sp.backupLeft) <= 3 ? "أنشئ رموزًا جديدة من قسم «الأمان» أدناه." : ""}
        </div>
      )}
      <SecuritySection
        phone={formatPhone(m.phone)}
        saudi={isSaudiMobile(m.phone)}
        phoneVerified={!!m.phoneVerifiedAt}
        smsOn={smsConfigured()}
        twoFactor={m.twoFactor === "totp" || m.twoFactor === "sms" ? m.twoFactor : ""}
        backupLeft={backupCodesLeft(m.backupCodes)}
      />
      <section className="box mt-3.5" aria-labelledby="del-h" data-testid="delete-account">
        <h2 id="del-h" className="h2">حذف الحساب</h2>
        {sp.deleteRequested || deleteRequestedAt ? (
          <p className="mt-1 rounded-lg bg-amber-soft px-3 py-2 text-sm text-navy" role="status" data-testid="delete-requested">
            وصلنا طلب حذف حسابك{deleteRequestedAt ? ` (${fmtDateRiyadh(new Date(deleteRequestedAt))})` : ""}. سنتواصل معك للتأكد قبل الحذف، فالحذف نهائي ولا يمكن التراجع عنه.
          </p>
        ) : (
          <details className="mt-1">
            <summary className="cursor-pointer text-sm text-bad max-md:min-h-11 max-md:leading-[44px]">أريد حذف حسابي…</summary>
            <p className="sub mt-1">يُحذف الحساب وكل بياناته نهائيًا: البطاقات والعملاء والعمليات والموظفون، وتتوقف بطاقات عملائك في محافظهم. صدّر بيانات عملائك أولًا إن احتجتها. نتواصل معك للتأكد قبل الحذف.</p>
            <form action={requestAccountDeletion} className="mt-2">
              <button className="btn btn-danger" data-testid="delete-request">اطلب حذف حسابي</button>
            </form>
          </details>
        )}
      </section>
      <form action={signOutOtherDevices} className="box mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="h2">الأجهزة الأخرى</h2>
          <p className="sub mt-1">ينهي دخولك في كل المتصفحات والأجهزة الأخرى (ومنها الماسح بحساب المالك)، ويبقيك مسجّلا هنا. حسابات الموظفين لا تتأثر.</p>
          {sp.signedOut && <p className="mt-1 text-sm text-ok" role="status">تم تسجيل الخروج من الأجهزة الأخرى.</p>}
        </div>
        <button className="btn btn-gh">تسجيل الخروج من كل الأجهزة الأخرى</button>
      </form>
    </Main>
  );
}
