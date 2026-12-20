import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { effectivePlan } from "@/lib/limits";
import { dt, merchantStatus, num, one } from "@/components/admin/fmt";
import { Notice } from "@/components/admin/Pager";
import { ResetLink } from "@/components/admin/ResetLink";
import { activateMerchant, createResetLink, endSubscription, endTrial, extendTrial, markEmailVerified, openAsMerchant, resetTwoFactor, setManagerPassword, setMerchantPassword, deleteMerchant, signOutEverywhere, suspendMerchant, toggleManager, unsuspendMerchant, updateMerchant } from "../../actions";
import { accessOf, fmtDateRiyadh, monthsText } from "@/lib/access";
import { CodeMaker } from "@/components/admin/CodeMaker";
import { PASSWORD_HINT } from "@/lib/latin";
import { jsonObject } from "@/lib/jsonObject";

export const metadata: Metadata = { title: "تاجر" };

const CARD_STATUS: Record<string, [string, string]> = { active: ["مفعّلة", "bd-ok"], inactive: ["غير مفعّلة", "bd-gr"], paused: ["متوقفة", "bd-am"] };

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2 text-sm last:border-b-0">
      <span className="text-mut">{k}</span>
      <span className="text-end">{children}</span>
    </div>
  );
}

export default async function MerchantPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const m = await db.merchant.findUnique({ where: { id } });
  if (!m) notFound();
  const [cards, customers, issued, scans, managers, locations, lastScan, sends, audit, requests] = await Promise.all([
    db.card.findMany({ where: { merchantId: id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, type: true, status: true, slug: true, _count: { select: { customerCards: true } } } }),
    db.customer.count({ where: { merchantId: id } }),
    db.customerCard.count({ where: { card: { merchantId: id } } }),
    db.transaction.count({ where: { merchantId: id, test: false, kind: { not: "issue" } } }),
    db.manager.count({ where: { merchantId: id } }),
    db.location.count({ where: { merchantId: id } }),
    db.transaction.findFirst({ where: { merchantId: id, test: false }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.outboxLog.findMany({ where: { merchantId: id }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, channel: true, to: true, subject: true, status: true, createdAt: true } }),
    db.adminAudit.findMany({ where: { target: id }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.subscriptionRequest.findMany({ where: { merchantId: id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const staff = await db.manager.findMany({ where: { merchantId: id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, phone: true, active: true, location: { select: { name: true } } } });
  const st = merchantStatus(m);
  const eff = effectivePlan(m);
  const acc = accessOf(m);
  const accText =
    acc.state === "trial" ? `تجربة حتى ${fmtDateRiyadh(acc.endsAt)}`
    : acc.state === "paid" ? (acc.endsAt ? `مشترك حتى ${fmtDateRiyadh(acc.endsAt)}` : "مشترك بلا تاريخ انتهاء")
    : acc.state === "grace" ? `${acc.was === "trial" ? "انتهت التجربة" : "انتهى الاشتراك"} في ${fmtDateRiyadh(acc.endedAt)} · يتوقف في ${fmtDateRiyadh(acc.lockAt)}`
    : `متوقف منذ انتهاء ${acc.was === "trial" ? "التجربة" : "الاشتراك"}${acc.endedAt ? ` (${fmtDateRiyadh(acc.endedAt)})` : ""}`;
  const REQ: Record<string, string> = { new: "جديد", contacted: "تم التواصل", paid: "مدفوع", declined: "مرفوض" };
  const create = createResetLink.bind(null, id);

  return (
    <>
      <Link href="/admin/merchants" className="text-xs text-sea underline">→ كل التجار</Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="h1">{m.companyName || m.name || m.email}</h1>
        <span className={`bd ${st.tone}`}>{st.label}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <p className="sub en !mt-0">{m.email}</p>
        {!m.suspendedAt && (
          <form action={openAsMerchant}>
            <input type="hidden" name="id" value={m.id} />
            <button className="btn btn-am">فتح لوحة التاجر كأنك هو</button>
          </form>
        )}
      </div>
      <div className="mt-4"><Notice done={one(sp.done)} /></div>
      {m.suspendedAt && (
        <p className="mb-4 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">
          موقوف منذ <bdi className="en">{dt(m.suspendedAt)}</bdi>{m.suspendReason ? ` · السبب: ${m.suspendReason}` : ""}
          {" · رسائله للعملاء متوقفة (المجدولة منها تُرسل بعد إعادة التفعيل)، وروابط الانضمام لا تُصدر بطاقات جديدة؛ بطاقات عملائه الحالية تعمل"}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="box">
          <h2 className="h2 mb-2">البيانات</h2>
          <Row k="الاسم">{m.name || "—"}</Row>
          <Row k="النشاط">{m.companyName || "—"}{m.businessType ? ` · ${m.businessType}` : ""}</Row>
          <Row k="الجوال">{m.phone ? <a className="en text-sea underline" href={`tel:${m.phone}`}>{m.phone}</a> : "—"}</Row>
          <Row k="تاريخ التسجيل"><bdi className="en">{dt(m.createdAt)}</bdi></Row>
          <Row k="البريد مؤكَّد">
            {m.emailVerifiedAt ? (
              <>نعم <bdi className="en text-xs text-mut">{dt(m.emailVerifiedAt)}</bdi></>
            ) : (
              <form action={markEmailVerified} className="inline">
                <input type="hidden" name="id" value={m.id} />
                لا <button className="ms-2 text-xs text-sea underline" title="بعد التحقق من البريد بطريقة أخرى">تأكيده يدويًا</button>
              </form>
            )}
          </Row>
          <Row k="الجوال مؤكَّد">{m.phoneVerifiedAt ? <>نعم <bdi className="en text-xs text-mut">{dt(m.phoneVerifiedAt)}</bdi></> : "لا"}</Row>
          <Row k="التحقق بخطوتين">
            {m.twoFactor ? (
              <form action={resetTwoFactor} className="inline">
                <input type="hidden" name="id" value={m.id} />
                {m.twoFactor === "totp" ? "تطبيق المصادقة" : "رسالة نصية"}{" "}
                <button className="ms-2 text-xs text-bad underline" title="لمن فقد جواله ورموزه الاحتياطية، بعد التأكد من هويته">إيقافه (إعادة ضبط)</button>
              </form>
            ) : (
              "غير مفعّل"
            )}
          </Row>
          <Row k="أكمل الإعداد الأولي">{m.onboarded ? "نعم" : "لا"}</Row>
          <Row k="آخر عملية"><bdi className="en">{dt(lastScan?.createdAt)}</bdi></Row>
          <Row k="المعرّف"><bdi className="en text-xs">{m.id}</bdi></Row>
        </section>
        <section className="box">
          <h2 className="h2 mb-2">الاستخدام</h2>
          <Row k="البطاقات">{num(cards.length)}</Row>
          <Row k="العملاء">{num(customers)}</Row>
          <Row k="بطاقات صادرة">{num(issued)}</Row>
          <Row k="العمليات">{num(scans)}</Row>
          <Row k="الموظفون">{num(managers)}</Row>
          <Row k="الفروع">{num(locations)}</Row>
        </section>
      </div>

      <section className="box mt-4">
        <h2 className="h2">تعديل البيانات</h2>
        <form action={updateMerchant} className="mt-1 grid gap-x-3 md:grid-cols-4">
          <input type="hidden" name="id" value={m.id} />
          <div><label className="lb" htmlFor="ed-email">البريد (اسم الدخول)</label><input id="ed-email" name="email" type="email" dir="ltr" defaultValue={m.email} required className="inp en" aria-describedby="ed-email-h" /><p id="ed-email-h" className="mt-1 text-xs leading-5 text-mut">بحروف إنجليزية. تغييره يلغي تأكيده حتى يؤكده التاجر أو تؤكده يدويًا.</p></div>
          <div><label className="lb" htmlFor="ed-name">الاسم</label><input id="ed-name" name="name" defaultValue={m.name} className="inp" /></div>
          <div><label className="lb" htmlFor="ed-co">النشاط</label><input id="ed-co" name="companyName" defaultValue={m.companyName} className="inp" /></div>
          <div><label className="lb" htmlFor="ed-ph">الجوال</label><input id="ed-ph" name="phone" type="tel" inputMode="tel" dir="ltr" defaultValue={m.phone} placeholder="05X XXX XXXX" className="inp en" aria-describedby="ed-ph-h" /><p id="ed-ph-h" className="mt-1 text-xs leading-5 text-mut">يُحفظ بالصيغة الدولية (<bdi className="en" dir="ltr">+9665…</bdi>). تغييره يلغي تأكيده{m.twoFactor === "sms" ? "، ولا يُغيَّر ما دام التحقق بخطوتين برسالة نصية مفعّلًا" : ""}.</p></div>
          <div className="mt-3 md:col-span-4"><button className="btn">حفظ البيانات</button></div>
        </form>
      </section>

      <section className="box mt-4" data-testid="admin-subscription">
        <h2 className="h2">الاشتراك</h2>
        <p className="sub">
          {accText} · {eff.features.length ? "كل المزايا تعمل" : "الحساب متوقف"}
        </p>
        <div className="mt-3 grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-navy">تفعيل بعد الدفع</h3>
            <p className="sub !mt-0.5">تُضاف المدة إلى ما تبقى للتاجر (من التجربة أو الاشتراك الحالي). «بلا انتهاء» للحسابات الخاصة فقط.</p>
            <form action={activateMerchant} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={m.id} />
              <div>
                <label className="lb" htmlFor="ac-months">المدة</label>
                <select id="ac-months" name="months" defaultValue={String(requests[0]?.months ?? 12)} className="inp">
                  {[1, 3, 6, 12, 24].map((n) => <option key={n} value={n}>{monthsText(n)}</option>)}
                  <option value="0">بلا انتهاء</option>
                </select>
              </div>
              <button className="btn btn-am">تفعيل الآن</button>
            </form>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-navy">أو أرسل له رمز تفعيل</h3>
            <p className="sub !mt-0.5">يُدخله التاجر في الإعدادات ← الاشتراك. يعمل على هذا الحساب فقط.</p>
            <div className="mt-2"><CodeMaker merchantId={m.id} months={requests[0]?.months ?? 12} compact /></div>
          </div>
        </div>
        <div className="mt-5 grid gap-4 border-t border-line pt-4 md:grid-cols-2">
          {m.trial ? (
            <div className="flex flex-wrap items-end gap-2">
              <form action={extendTrial} className="flex items-end gap-2">
                <input type="hidden" name="id" value={m.id} />
                <div>
                  <label className="lb" htmlFor="td">تمديد التجربة (أيام)</label>
                  <input id="td" name="days" type="number" min={1} max={365} defaultValue={7} className="inp en w-24" />
                </div>
                <button className="btn btn-white">تمديد</button>
              </form>
              {acc.state === "trial" && (
                <form action={endTrial}>
                  <input type="hidden" name="id" value={m.id} />
                  <button className="btn btn-white">إنهاء التجربة الآن</button>
                </form>
              )}
            </div>
          ) : (
            <>
              {(acc.state === "paid" || acc.state === "grace") && (
                <details>
                  <summary className="cursor-pointer text-sm text-bad">إنهاء الاشتراك الآن…</summary>
                  <p className="sub">للإلغاء أو الاسترداد: ينتهي الاشتراك الآن، ثم مهلة 3 أيام، ثم يتوقف الحساب.</p>
                  <form action={endSubscription} className="mt-2">
                    <input type="hidden" name="id" value={m.id} />
                    <button className="btn btn-danger">تأكيد إنهاء الاشتراك</button>
                  </form>
                </details>
              )}
            </>
          )}
        </div>
        {requests.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="text-sm font-semibold text-navy">طلبات الاشتراك</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              {requests.map((r) => (
                <li key={r.id}>
                  <bdi className="en text-mut">{dt(r.createdAt)}</bdi> · {monthsText(r.months)} · <span className="font-semibold">{REQ[r.status] ?? r.status}</span>
                  {r.adminNote ? <span className="text-mut"> · {r.adminNote}</span> : null}
                </li>
              ))}
            </ul>
            <Link href="/admin/subscriptions" className="text-xs text-sea underline">كل الطلبات</Link>
          </div>
        )}
      </section>

      <section className="box mt-4">
        <h2 className="h2">كلمة المرور</h2>
        <p className="sub mb-3">كلمات المرور محفوظة مشفّرة ولا يمكن لأحد قراءتها. عيّن كلمة جديدة وأبلغ التاجر بها، أو أنشئ رابطًا يختار هو منه كلمته. أيٌّ منهما يُنهي جلساته المفتوحة.</p>
        <form action={setMerchantPassword} className="mb-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={m.id} />
          <div>
            <label className="lb" htmlFor="npw">كلمة مرور جديدة للمالك ({PASSWORD_HINT})</label>
            <input id="npw" name="password" type="text" minLength={8} maxLength={200} required dir="ltr" lang="en" autoComplete="off" className="inp en w-72" />
          </div>
          <button className="btn">تعيين كلمة المرور</button>
        </form>
        <ResetLink create={create} />
        <form action={signOutEverywhere} className="mt-4">
          <input type="hidden" name="id" value={m.id} />
          <button className="btn btn-white">إنهاء كل الجلسات (المالك والموظفين)</button>
        </form>
      </section>

      <section className="box mt-4">
        <h2 className="h2">إيقاف الحساب</h2>
        {m.suspendedAt ? (
          <form action={unsuspendMerchant} className="mt-3">
            <input type="hidden" name="id" value={m.id} />
            <button className="btn">إعادة تفعيل الحساب</button>
          </form>
        ) : (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm text-bad">إيقاف هذا الحساب…</summary>
            <p className="sub">يُمنع الدخول إلى لوحة التحكم والماسح، وتنتهي جلسات المالك والموظفين فورًا، وتتوقف رسائله للعملاء (التلقائية والمجدولة والعروض)، وتتوقف روابط الانضمام عن إصدار بطاقات جديدة. بطاقات العملاء الحالية ومحافظهم تبقى تعمل.</p>
            <form action={suspendMerchant} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={m.id} />
              <div className="min-w-60 flex-1">
                <label className="lb" htmlFor="sr">السبب (يظهر هنا فقط)</label>
                <input id="sr" name="reason" maxLength={300} className="inp" />
              </div>
              <button className="btn btn-danger">تأكيد الإيقاف</button>
            </form>
          </details>
        )}
      </section>

      <section className="box mt-4" data-testid="admin-delete">
        <h2 className="h2">حذف الحساب</h2>
        {typeof jsonObject(m.settings).deleteRequestedAt === "string" && (
          <p className="mt-1 rounded-lg bg-amber-soft px-3 py-2 text-sm text-navy">طلب التاجر حذف حسابه في {fmtDateRiyadh(new Date(String(jsonObject(m.settings).deleteRequestedAt)))}. تواصل معه للتأكد قبل الحذف.</p>
        )}
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-bad">حذف هذا الحساب نهائيًا…</summary>
          <p className="sub">يُحذف التاجر وكل ما يملكه: البطاقات والعملاء والعمليات والموظفون والمواقع، وتتوقف بطاقات عملائه في المحافظ. لا يمكن التراجع.</p>
          <form action={deleteMerchant} className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={m.id} />
            <div className="min-w-60 flex-1">
              <label className="lb" htmlFor="del-confirm">اكتب بريد التاجر للتأكيد</label>
              <input id="del-confirm" name="confirm" dir="ltr" autoComplete="off" required className="inp en" placeholder={m.email} />
            </div>
            <button className="btn btn-danger">احذف نهائيًا</button>
          </form>
        </details>
      </section>

      <section className="mt-6">
        <h2 className="h2 mb-2">الموظفون</h2>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>الاسم</th><th>البريد / الجوال</th><th>الفرع</th><th>الحالة</th><th>كلمة مرور جديدة</th><th></th></tr></thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td className="font-semibold">{s.name}</td>
                  <td><div className="en text-[12.5px]">{s.email}</div>{s.phone && <div className="en text-[11.5px] text-mut">{s.phone}</div>}</td>
                  <td className="text-xs">{s.location?.name ?? "—"}</td>
                  <td>{s.active ? <span className="bd bd-ok">نشط</span> : <span className="bd bd-gr">موقوف</span>}</td>
                  <td>
                    <form action={setManagerPassword} className="flex items-center gap-1.5">
                      <input type="hidden" name="mid" value={m.id} />
                      <input type="hidden" name="manager" value={s.id} />
                      <input name="password" type="text" minLength={8} maxLength={200} required dir="ltr" lang="en" autoComplete="off" aria-label={`كلمة مرور جديدة لـ ${s.name}`} className="inp en !w-40 !py-1.5 text-xs" />
                      <button className="btn btn-gh !py-1.5">تعيين</button>
                    </form>
                  </td>
                  <td>
                    <form action={toggleManager}>
                      <input type="hidden" name="mid" value={m.id} />
                      <input type="hidden" name="manager" value={s.id} />
                      <input type="hidden" name="active" value={s.active ? "0" : "1"} />
                      <button className={s.active ? "btn btn-danger !py-1.5" : "btn btn-white !py-1.5"}>{s.active ? "إيقاف" : "تفعيل"}</button>
                    </form>
                  </td>
                </tr>
              ))}
              {!staff.length && <tr><td colSpan={6} className="text-center text-mut">لا موظفين</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="h2">البطاقات</h2>
          <Link href={`/admin/customers?m=${m.id}`} className="text-xs text-sea underline">عملاء هذا التاجر</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>الاسم</th><th>النوع</th><th>الحالة</th><th>صادرة</th><th>رابط الانضمام</th></tr></thead>
            <tbody>
              {cards.map((c) => {
                const [l, t] = CARD_STATUS[c.status] ?? [c.status, "bd-gr"];
                return (
                  <tr key={c.id}>
                    <td className="font-semibold">{c.name}</td>
                    <td className="en text-xs">{c.type}</td>
                    <td><span className={`bd ${t}`}>{l}</span></td>
                    <td className="en">{num(c._count.customerCards)}</td>
                    <td><a href={`/join/${c.slug}`} target="_blank" rel="noreferrer" className="en text-xs text-sea underline">/join/{c.slug}</a></td>
                  </tr>
                );
              })}
              {!cards.length && <tr><td colSpan={5} className="text-center text-mut">لا بطاقات</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="h2">آخر الرسائل</h2>
            <Link href={`/admin/sends?m=${m.id}`} className="text-xs text-sea underline">الكل</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>القناة</th><th>إلى</th><th>الحالة</th><th>الوقت</th></tr></thead>
              <tbody>
                {sends.map((s) => (
                  <tr key={s.id}>
                    <td className="en text-xs">{s.channel}</td>
                    <td className="en max-w-48 truncate text-xs">{s.to || "—"}</td>
                    <td className="en text-xs">{s.status}</td>
                    <td className="en text-xs text-mut">{dt(s.createdAt)}</td>
                  </tr>
                ))}
                {!sends.length && <tr><td colSpan={4} className="text-center text-mut">لا شيء</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2 className="h2 mb-2">ما فعلته الإدارة هنا</h2>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>الإجراء</th><th>التفاصيل</th><th>الوقت</th></tr></thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td className="en text-xs">{a.action}</td>
                    <td className="max-w-64 truncate text-xs">{a.detail || "—"}</td>
                    <td className="en text-xs text-mut">{dt(a.createdAt)}</td>
                  </tr>
                ))}
                {!audit.length && <tr><td colSpan={3} className="text-center text-mut">لا شيء بعد</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
