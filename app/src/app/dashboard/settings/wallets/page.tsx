import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { origin } from "@/lib/origin";
import { fmtDate } from "@/lib/cardModel";
import { Main, PageHead } from "@/components/dash/ui";
import { WalletTester } from "@/components/dash/WalletTester";
import { WalletPreflight } from "@/components/dash/WalletPreflight";
import { APPLE_ENV, GOOGLE_ENV, appleStatus, googleStatus, walletOriginProblem } from "@/lib/wallet/env";
import { isWalletAdmin } from "@/lib/wallet/preflight";
import { arRelative } from "@/components/customer/lib";

export const dynamic = "force-dynamic";

const ENV_HELP: Record<string, string> = {
  APPLE_PASS_TYPE_ID: "معرّف نوع البطاقة من Apple Developer (مثل pass.sa.silah.loyalty)",
  APPLE_TEAM_ID: "معرّف الفريق (10 أحرف) من حساب Apple Developer",
  APPLE_PASS_CERT: "شهادة Pass Type ID بصيغة PEM (نص، أو base64، أو مسار ملف)",
  APPLE_PASS_KEY: "المفتاح الخاص للشهادة بصيغة PEM (كلمة مروره في APPLE_PASS_KEY_PASSWORD إن وُجدت)",
  APPLE_WWDR_CERT: "شهادة Apple WWDR الوسيطة (G4) بصيغة PEM",
  GOOGLE_WALLET_ISSUER_ID: "رقم المُصدر من Google Pay & Wallet Console",
  GOOGLE_WALLET_SERVICE_ACCOUNT: "ملف JSON لحساب الخدمة (نص، أو base64، أو مسار ملف) بعد منحه صلاحية المُصدر",
};

function Badge({ tone, children }: { tone: "ok" | "warn" | "bad"; children: React.ReactNode }) {
  const cls = tone === "ok" ? "bg-ok-soft text-ok" : tone === "warn" ? "bg-amber/15 text-amber-800" : "bg-bad-soft text-bad";
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${cls}`}>{children}</span>;
}

export default async function WalletsPage() {
  const m = await requireMerchant();
  const [apple, google, o] = [appleStatus(), googleStatus(), await origin()];
  // certificate subject / issuer, issuer id and service-account e-mail are platform configuration, not the merchant's:
  // shown only to the operator e-mails in WALLET_ADMIN_EMAILS (round 8), once confirmed (round 26); everyone else sees
  // the status badges
  const admin = isWalletAdmin(m);
  const originProblem = walletOriginProblem(o);
  const [via, devices, logs, samples] = await Promise.all([
    db.customerCard.groupBy({ by: ["installedVia"], where: { card: { merchantId: m.id }, status: "active" }, _count: true }),
    db.appleDeviceRegistration.count({ where: { customerCard: { card: { merchantId: m.id } } } }),
    db.walletSyncLog.findMany({ where: { customerCard: { card: { merchantId: m.id } } }, orderBy: { createdAt: "desc" }, take: 12, include: { customerCard: { select: { code: true } } } }),
    db.customerCard.findMany({ where: { card: { merchantId: m.id }, status: "active" }, orderBy: { createdAt: "desc" }, take: 6, include: { card: { select: { name: true } }, customer: { select: { name: true } } } }),
  ]);
  const count = (k: string) => via.find((v) => v.installedVia === k)?._count ?? 0;
  const appleTone = apple.ready ? (apple.devChain ? "warn" : "ok") : "bad";
  const googleTone = google.ready ? (google.devKey ? "warn" : "ok") : "bad";

  return (
    <Main>
      <PageHead title="المحافظ الرقمية" sub="بطاقات حقيقية في Apple Wallet وGoogle Wallet: تُوقَّع على الخادم، وتتحدّث على الجوال بعد كل مسح، وتستقبل الإشعارات.">
      </PageHead>

      {originProblem && (
        <div className="mb-3.5 rounded-lg bg-amber/15 px-3.5 py-2.5 text-[13px] leading-6 text-amber-800" role="note" data-origin-problem>
          {originProblem}
        </div>
      )}

      <div className="grid gap-3.5 md:grid-cols-2 [&>*]:min-w-0">
        {/* Apple */}
        <section className="box" data-wallet-status="apple">
          <div className="flex items-center justify-between gap-2">
            <h2 className="h2">Apple Wallet</h2>
            <Badge tone={appleTone}>{apple.ready ? (apple.devChain ? "شهادة تجريبية" : "مفعّل") : "غير مفعّل"}</Badge>
          </div>
          {apple.ready && apple.cert && admin && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              <dt className="kl">Pass Type ID</dt>
              <dd className="en truncate">{apple.passTypeId}</dd>
              <dt className="kl">الفريق</dt>
              <dd className="en">{apple.teamId}</dd>
              <dt className="kl">الشهادة</dt>
              <dd className="en truncate">{apple.cert.subject}</dd>
              <dt className="kl">المُصدر</dt>
              <dd className="en truncate">{apple.cert.issuer}</dd>
              <dt className="kl">تنتهي</dt>
              <dd className="en">{fmtDate(apple.cert.notAfter)}</dd>
            </dl>
          )}
          {apple.devChain && apple.ready && (
            <p className="mt-3 rounded-lg bg-amber/10 px-3 py-2 text-[12.5px] leading-6 text-amber-800">
              هذه سلسلة شهادات ذاتية التوقيع للتطوير: كل خطوات التوليد والتوقيع وخدمة التحديث تعمل محليًا، لكن iPhone الحقيقي يرفض البطاقة. استبدلها بشهادة من Apple Developer لتصبح البطاقات قابلة للإضافة فعلا.
            </p>
          )}
          {apple.cert?.mismatch.length ? (
            <ul className="mt-3 list-disc ps-5 text-[12.5px] leading-6 text-bad">
              {apple.cert.mismatch.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : null}
          {apple.cert?.expired && <p className="mt-2 text-[12.5px] text-bad">انتهت صلاحية الشهادة؛ جدّدها من Apple Developer.</p>}
          {apple.error && <p className="mt-2 text-[12.5px] text-bad">{apple.error}</p>}
          {!apple.ready && !apple.error && (
            <>
              <p className="sub mt-2">تحتاج حساب Apple Developer (مدفوع) وشهادة Pass Type ID. أضف المتغيرات التالية إلى <span className="en">.env.local</span> ثم أعد تشغيل الخادم:</p>
              <ul className="mt-2 space-y-1 text-[12.5px] leading-6">
                {APPLE_ENV.map((k) => (
                  <li key={k} className={apple.missing.includes(k) ? "text-bad" : "text-ok"}>
                    <code className="en rounded bg-slate-100 px-1.5 py-0.5 text-[12px]">{k}</code> — {ENV_HELP[k]}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
            <span>
              <span className="kl">بطاقات في Apple Wallet</span> <b className="en">{count("apple")}</b>
            </span>
            <span>
              <span className="kl">أجهزة مسجّلة للتحديث</span> <b className="en">{devices}</b>
            </span>
          </div>
        </section>

        {/* Google */}
        <section className="box" data-wallet-status="google">
          <div className="flex items-center justify-between gap-2">
            <h2 className="h2">Google Wallet</h2>
            <Badge tone={googleTone}>{google.ready ? (google.devKey ? "مفتاح تجريبي" : "مفعّل") : "غير مفعّل"}</Badge>
          </div>
          {google.ready && admin && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              <dt className="kl">Issuer ID</dt>
              <dd className="en">{google.issuerId}</dd>
              <dt className="kl">حساب الخدمة</dt>
              <dd className="en truncate">{google.clientEmail}</dd>
              <dt className="kl">استدعاء الحفظ/الحذف</dt>
              <dd className={o.startsWith("https://") ? "en truncate" : "text-bad"}>{o.startsWith("https://") ? `${o}/api/wallet/google/callback` : "يحتاج أصل https (NEXT_PUBLIC_APP_URL) حتى تبلّغنا Google بالحفظ والحذف"}</dd>
            </dl>
          )}
          {google.devKey && google.ready && (
            <p className="mt-3 rounded-lg bg-amber/10 px-3 py-2 text-[12.5px] leading-6 text-amber-800">
              مفتاح تجريبي (ليس حساب خدمة Google): روابط الحفظ تُوقَّع محليًا لكن Google ترفضها. استبدله بملف JSON لحساب خدمة مرتبط بحساب مُصدر حقيقي.
            </p>
          )}
          {google.error && <p className="mt-2 text-[12.5px] text-bad">{google.error}</p>}
          {!google.ready && !google.error && (
            <>
              <p className="sub mt-2">تحتاج حساب مُصدر (مجاني) في Google Pay & Wallet Console وحساب خدمة في Google Cloud. أضف المتغيرات التالية ثم أعد تشغيل الخادم:</p>
              <ul className="mt-2 space-y-1 text-[12.5px] leading-6">
                {GOOGLE_ENV.map((k) => (
                  <li key={k} className={google.missing.includes(k) ? "text-bad" : "text-ok"}>
                    <code className="en rounded bg-slate-100 px-1.5 py-0.5 text-[12px]">{k}</code> — {ENV_HELP[k]}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
            <span>
              <span className="kl">بطاقات في Google Wallet</span> <b className="en">{count("google")}</b>
            </span>
            <span>
              <span className="kl">تطبيق ويب (PWA)</span> <b className="en">{count("pwa")}</b>
            </span>
          </div>
        </section>
      </div>

      {/* platform set-up (commands, env names, file checks): the operator only (QA 2026-12-08 R4); merchants see the status badges above */}
      {admin && (
        <>
          <h2 className="h2 mb-2.5 mt-5">جاهزية الربط</h2>
          <div className="box">
            <WalletPreflight />
            <p className="sub mt-3">
              عند وصول الملفات من Apple وGoogle، أمر واحد يركّبها ويتحقق منها: <code className="en rounded bg-slate-100 px-1.5 py-0.5 text-[12px]">npm run wallet:install -- --apple-cert pass.cer --apple-key pass-key.pem --wwdr AppleWWDRCAG4.cer --google service-account.json --issuer &lt;ID&gt; --origin https://…</code> ثم إعادة تشغيل الخادم. التفاصيل في <span className="en">docs/WALLETS.md</span>.
            </p>
          </div>
        </>
      )}

      <h2 className="h2 mb-2.5 mt-5">كيف تعمل</h2>
      <div className="box text-[13px] leading-7">
        عميل iPhone يضيف البطاقة إلى Apple Wallet، وعميل أندرويد إلى Google Wallet، وتتحدّث البطاقة تلقائيًا بعد كل مسح دون أي إعداد منك.
        والعميل الذي لا يستخدم المحفظة يفتح بطاقته من رابطها أو يضيفها إلى الشاشة الرئيسية.
      </div>
      {/* the technical notes are for the platform owner only (review 2026-12-12: merchants saw APNs, .pkpass, «موقّعًا بشهادتك») */}
      {admin && (
        <>
        <h2 className="h2 mb-2.5 mt-5">كيف تعمل (تقنيًا)</h2>
        <div className="box text-[13px] leading-7">
          <ol className="list-decimal space-y-1 ps-5">
            <li>
              على صفحة الانضمام يرى عميل iPhone زر «إضافة إلى Apple Wallet» وعميل أندرويد زر «إضافة إلى Google Wallet» (عند تفعيلهما هنا؛ وإلا يُثبّت البطاقة كتطبيق ويب).
            </li>
            <li>
              Apple: يولّد الخادم ملف <span className="en">.pkpass</span> موقّعًا بشهادتك، ويسجّل الجوال نفسه في خدمة التحديث <span className="en">/api/wallet/apple</span>. بعد كل مسح نرسل إشعار APNs فيحدّث Wallet البطاقة ويعرض «الأختام: 5 من 10» على شاشة القفل.
            </li>
            <li>
              Google: يُنشأ صنف البطاقة وكائن العميل عبر Wallet API، ويُفتح رابط «حفظ في Google Wallet» موقّع بحساب الخدمة. بعد كل مسح يُحدَّث الكائن، وتُرسل رسائل الإشعارات كرسائل على البطاقة. وعند حفظ البطاقة أو حذفها من Google Wallet تبلّغنا Google باستدعاء موقّع، فتُحسب «مثبّتة عبر Google» بدقة.
            </li>
            <li>الصور (الشعار، الأيقونة، شريط الأختام) تُرسم على الخادم من تصميم البطاقة، فتطابق البطاقة في التطبيق.</li>
          </ol>
        </div>
        </>
      )}

      {(apple.ready || google.ready) && (
        <>
          <h2 className="h2 mb-2.5 mt-5">تجربة</h2>
          <div className="grid gap-3.5 md:grid-cols-2 [&>*]:min-w-0">
            <div className="box">
              <div className="kl mb-2">تنزيل بطاقة عميل كما ستظهر في المحفظة</div>
              {samples.length ? (
                <ul className="space-y-1.5 text-[13px]">
                  {samples.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-1.5 last:border-0">
                      <span className="min-w-0 truncate">
                        <bdi>{s.customer.name}</bdi> · <bdi>{s.card.name}</bdi> <span className="en text-mut">{s.code}</span>
                      </span>
                      <span className="flex gap-2">
                        {apple.ready && (
                          <a className="btn btn-gh text-xs" href={`/api/pass/${s.code}/apple`}>
                            .pkpass
                          </a>
                        )}
                        {google.ready && (
                          <a className="btn btn-gh text-xs" href={`/api/pass/${s.code}/google?json=1`} target="_blank" rel="noreferrer">
                            رابط Google
                          </a>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sub">أصدر بطاقة لعميل أولا (من صفحة الانضمام أو من «العملاء»).</p>
              )}
            </div>
            <div className="box">
              <div className="kl mb-2">مزامنة يدوية (إشعار APNs + تحديث Google)</div>
              {samples.length ? <WalletTester serials={samples.map((s) => ({ serial: s.code, label: `${s.customer.name} · ${s.card.name}` }))} /> : <p className="sub">لا توجد بطاقات بعد.</p>}
            </div>
          </div>
        </>
      )}

      <h2 className="h2 mb-2.5 mt-5">آخر العمليات</h2>
      <div className="box">
        {logs.length ? (
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-start text-mut">
                <th className="py-1 text-start font-medium">الوقت</th>
                <th className="py-1 text-start font-medium">البطاقة</th>
                <th className="py-1 text-start font-medium">المزوّد</th>
                <th className="py-1 text-start font-medium">العملية</th>
                <th className="py-1 text-start font-medium">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-t border-line">
                  <td className="py-1.5 text-mut">{arRelative(l.createdAt)}</td>
                  <td className="en py-1.5">{l.customerCard.code}</td>
                  <td className="py-1.5">{l.provider === "apple" ? "Apple" : "Google"}</td>
                  <td className="en py-1.5">{l.action}</td>
                  <td className={`py-1.5 ${l.ok ? "text-ok" : "text-bad"}`}>
                    {l.ok ? "نجح" : "فشل"} {l.status ? <span className="en">({l.status})</span> : null} <span className="text-mut">{l.detail}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="sub">لا توجد عمليات بعد: تظهر هنا عمليات توليد البطاقات وتسجيل الأجهزة وإشعارات التحديث.</p>
        )}
      </div>
    </Main>
  );
}
