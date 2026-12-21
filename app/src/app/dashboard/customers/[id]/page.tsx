import Link from "next/link";
import { walletState } from "@/lib/wallet/state";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { devProbe } from "@/lib/devProbe";
import { fieldLabel } from "@/components/customers/query";
import { origin } from "@/lib/origin";
import { Main } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { awaitingActivation, configFromRow, expiryNotice, fmtDate, fmtNum, fmtSar } from "@/lib/cardModel";
import { loadStampLife } from "@/components/customer/server";
import { merchantRfm, rfmSegment, SEG_COLOR } from "@/lib/rfm";
import { customFieldLabels, initials, isInternalKey } from "@/components/customers/query";
import { Stars } from "@/components/customers/Modal";
import { CopyLink, CustomerPush, DeleteCustomer } from "@/components/customers/ProfileClient";
import { ContactActions } from "@/components/customers/Phone";
import { sourceLabel, sourceTooltip } from "@/lib/sources";
import { adjustStat, issueOneCard, restoreCustomerCard, updateCustomer } from "../actions";
import { ActivateLink } from "@/components/customers/ActivateLink";
import { inkOf } from "@/components/ui/color";
import { arCount } from "@/components/dashboard/plural";
import { CONSENT_KIND_LABEL, CONSENT_SOURCE_LABEL, listConsents } from "@/lib/consent";
import { customerFootprint } from "./data";
import { NumberInput } from "@/components/ui/NumberInput";
import { referralCfg } from "@/components/customer/lib";
import { SKIPPED_HINT } from "@/lib/sendGuard";

const KIND: Record<string, string> = {
  issue: "تثبيت البطاقة",
  stamp: "إضافة ختم",
  points: "إضافة نقاط",
  redeem: "استبدال مكافأة",
  cashback: "إضافة استرداد نقدي",
  spend: "عملية شراء",
  visit: "تسجيل زيارة",
  topup: "شحن الرصيد",
  adjust: "تعديل يدوي",
  referral: "مكافأة إحالة",
};
const DEVICE: Record<string, string> = { scanner: "الماسح", kiosk: "الكشك", dashboard: "لوحة التحكم", customer: "العميل" };
const VIA: Record<string, string> = { apple: "Apple Wallet", google: "Google Wallet", pwa: "تطبيق ويب" };
const TABS = [
  ["profile", "الملف"],
  ["push", "إرسال إشعار"],
  ["info", "المعلومات"],
  ["feedback", "التقييمات"],
  ["privacy", "الخصوصية والبيانات"],
] as const;

function ago(d: Date | null | undefined) {
  if (!d) return "—";
  const s = (Date.now() - +new Date(d)) / 1000;
  const rtf = new Intl.RelativeTimeFormat("ar-u-nu-latn", { numeric: "auto" });
  if (s < 60) return "الآن";
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  if (s < 86400 * 30) return rtf.format(-Math.round(s / 86400), "day");
  if (s < 86400 * 365) return rtf.format(-Math.round(s / (86400 * 30)), "month");
  return rtf.format(-Math.round(s / (86400 * 365)), "year");
}
/** dd/mm/yyyy HH:MM in Asia/Riyadh (UTC+3) whatever the server's time zone. */
const dt = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  const x = new Date(+d + 3 * 3600 * 1000);
  return `${p(x.getUTCDate())}/${p(x.getUTCMonth() + 1)}/${x.getUTCFullYear()} ${p(x.getUTCHours())}:${p(x.getUTCMinutes())}`;
};

/** Idempotency key for an adjust form: one per render, so a double submit is applied once (adjustStat dedupes on it). */
const newRequestId = () => globalThis.crypto.randomUUID();

function Tile({ label, value, sub, adjust }: { label: string; value: React.ReactNode; sub?: string; adjust?: { id: string; field: string } }) {
  return (
    <div className="box flex flex-col justify-between gap-2">
      <div>
        <div className="kl">{label}</div>
        <div className="mt-1 text-lg font-bold text-navy">{value}</div>
        {sub && <div className="text-[11px] text-mut">{sub}</div>}
      </div>
      {adjust && (
        <form action={adjustStat} className="flex items-center gap-1.5" data-testid={`adjust-${adjust.field}`} aria-label={`تعديل ${label}`}>
          <input type="hidden" name="id" value={adjust.id} />
          <input type="hidden" name="field" value={adjust.field} />
          <input type="hidden" name="requestId" value={newRequestId()} />
          <button name="dir" value="-1" className="grid h-11 w-11 place-items-center rounded-lg border border-line text-mut hover:border-navy hover:text-navy md:h-8 md:w-8" aria-label={`إنقاص ${label}`}>
            <Icon name="minus" size={13} />
          </button>
          <NumberInput name="amount" decimal defaultValue={1} className="h-11 w-16 rounded-lg border border-line text-center text-sm md:h-8 md:w-14 md:text-xs" aria-label={`مقدار تعديل ${label}`} />
          <button name="dir" value="1" className="grid h-11 w-11 place-items-center rounded-lg border border-line text-mut hover:border-navy hover:text-navy md:h-8 md:w-8" aria-label={`زيادة ${label}`}>
            <Icon name="plus" size={13} />
          </button>
        </form>
      )}
    </div>
  );
}

/** true when the date is before "now" (module-level so the page render stays pure). */
const isPast = (d: Date) => +d < Date.now();

export default async function Customer({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; card?: string; ok?: string; error?: string; activate?: string }>;
}) {
  const m = await requireMerchant();
  await devProbe("customers");
  const sp = await searchParams;
  const tab = TABS.some(([t]) => t === sp.tab) ? sp.tab! : "profile";
  const c = await db.customer.findFirst({
    where: { id: (await params).id, merchantId: m.id },
    include: { cards: { include: { card: true, _count: { select: { appleDevices: true } } }, orderBy: { createdAt: "asc" } }, feedbacks: { orderBy: { createdAt: "desc" } } },
  });
  if (!c) notFound();
  const cc = c.cards.find((x) => x.id === sp.card) ?? c.cards[0] ?? null;
  // where each card is, from the evidence (registered iPhones / a confirmed Google save), not the one-word summary (round 35)
  const wsOf = (x: { installedVia: string; extra: string; _count: { appleDevices: number } }) => walletState({ installedVia: x.installedVia, extra: x.extra, appleDevices: x._count.appleDevices });
  const ws = cc ? wsOf(cc) : null;
  // «من دعا من»: who brought this card's holder (referredById) and whom they brought (cards with referredById = this card)
  const REF_LIST = 50;
  const [txs, earned, lastStamp, lastRedeemTx, promos, allCards, labels, base, pushes, referredBy, referrals, referralCount] = await Promise.all([
    cc ? db.transaction.findMany({ where: { customerCardId: cc.id }, orderBy: { createdAt: "desc" }, take: 50, include: { manager: true } }) : [],
    cc ? db.transaction.aggregate({ where: { customerCardId: cc.id, kind: "stamp" }, _sum: { amount: true } }) : null,
    cc ? db.transaction.findFirst({ where: { customerCardId: cc.id, kind: "stamp" }, orderBy: { createdAt: "desc" } }) : null,
    cc ? db.transaction.findFirst({ where: { customerCardId: cc.id, kind: "redeem" }, orderBy: { createdAt: "desc" } }) : null,
    cc ? db.promotion.findMany({ where: { merchantId: m.id, status: "active", OR: [{ cardId: cc.cardId }, { cardId: null }] }, select: { name: true } }) : [],
    db.card.findMany({ where: { merchantId: m.id }, select: { id: true, name: true, status: true } }),
    customFieldLabels(m.id),
    origin(),
    db.pushMessage.findMany({ where: { merchantId: m.id, audience: `customer:${c.id}` }, orderBy: { createdAt: "desc" }, take: 20 }),
    cc?.referredById
      ? db.customerCard.findFirst({ where: { id: cc.referredById, card: { merchantId: m.id } }, select: { createdAt: true, customer: { select: { id: true, name: true } } } })
      : null,
    cc
      ? db.customerCard.findMany({
          where: { referredById: cc.id, card: { merchantId: m.id } },
          orderBy: { createdAt: "desc" },
          take: REF_LIST,
          select: { id: true, createdAt: true, visits: true, customer: { select: { id: true, name: true } } },
        })
      : [],
    cc ? db.customerCard.count({ where: { referredById: cc.id, card: { merchantId: m.id } } }) : 0,
  ]);
  const visits = c.cards.reduce((s, x) => s + x.visits, 0);
  const last = c.cards.map((x) => x.lastVisitAt).filter(Boolean).sort((a, b) => +b! - +a!)[0] ?? null;
  const seg = rfmSegment(visits, last ?? c.createdAt, merchantRfm(m.settings));
  const rating = c.feedbacks.length ? c.feedbacks.reduce((s, f) => s + f.rating, 0) / c.feedbacks.length : null;
  const extra = (() => {
    try {
      return JSON.parse(c.extra || "{}") as Record<string, string>;
    } catch {
      return {};
    }
  })();
  const custom = Object.entries(extra).filter(([k]) => !isInternalKey(k));
  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ tab: tab === "profile" ? undefined : tab, card: sp.card, ...p }).filter(([, v]) => v) as [string, string][]).toString();
    return `/dashboard/customers/${c.id}${q ? `?${q}` : ""}`;
  };
  const type = cc?.card.type;
  const ccfg = cc ? configFromRow(cc.card) : null;
  const life = cc && ccfg ? await loadStampLife(cc, ccfg) : null;
  const lifeSub = life && ccfg ? [expiryNotice(ccfg, life), life.expired > 0 ? `انتهت صلاحية ${fmtNum(life.expired)} من الأختام (عمر الختم ${ccfg.settings.stampLifeDays} يومًا)` : ""].filter(Boolean).join(" · ") || `عمر الختم ${ccfg.settings.stampLifeDays} يومًا` : undefined;
  const balanceTile =
    !cc ? null
    : type === "reward" ? { label: "رصيد النقاط", field: "points", value: fmtNum(cc.points) }
    : type === "cashback" || type === "gift" ? { label: "الرصيد", field: "balance", value: fmtSar(cc.balance) }
    : { label: type === "multipass" ? "الزيارات المتاحة" : "رصيد الأختام", field: "stamps", value: fmtNum(life ? life.active : cc.stamps), sub: lifeSub };
  // a pending membership is stored with expiresAt = createdAt: a marker, not an expiry (review 2026-12-21C, TIME-2)
  const pending = !!cc && awaitingActivation(cc.card.type, cc.expiresAt, cc.createdAt);
  const expired = cc?.expiresAt && isPast(cc.expiresAt);
  const status = !cc ? "—" : cc.status === "removed" ? "محذوفة من الجوال" : pending ? "بانتظار التفعيل" : expired ? "منتهية" : "نشطة";
  const [utmSource = "", utmMedium = "", utmCampaign = ""] = (cc?.utm || c.utm || "").split("|");
  const utmTip = sourceTooltip(utmSource, utmMedium, utmCampaign);
  const notIssued = allCards.filter((k) => !c.cards.some((x) => x.cardId === k.id));

  return (
    <Main>
      <Link href="/dashboard/customers" className="inline-flex min-h-11 items-center gap-1 text-sm text-mut hover:text-navy md:min-h-0"><Icon name="prev" size={16} />قاعدة العملاء</Link>
      <div className="mb-3 mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="box flex min-w-0 max-w-full items-center gap-3 py-3" data-testid="profile-head">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-navy text-sm font-bold text-amber" aria-hidden="true">{initials(c.name)}</span>
          <div className="min-w-0">
            {/* long names wrap (never overflow); dir=auto keeps a Latin name's own direction */}
            <h1 className="h1 break-words leading-tight [overflow-wrap:anywhere]" dir="auto">{c.name}</h1>
            <div className="kl">مسجّل منذ {fmtDate(c.createdAt)} · {ago(c.createdAt)}</div>
            <div className="mt-2">
              <ContactActions phone={c.phone} name={c.name} />
            </div>
          </div>
          <span className="ms-2 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: `${SEG_COLOR[seg] ?? "#64748B"}1A`, color: inkOf(SEG_COLOR[seg] ?? "#64748B") }}>{seg}</span>
        </div>
      </div>
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-line" data-testid="profile-tabs" aria-label="أقسام ملف العميل">
        {TABS.map(([t, l]) => (
          <Link key={t} href={href({ tab: t === "profile" ? undefined : t, ok: undefined, error: undefined })} aria-current={tab === t ? "page" : undefined} className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-4 py-2.5 text-sm ${tab === t ? "border-amber font-semibold text-navy" : "border-transparent text-mut hover:text-navy"}`}>
            {l}
            {t === "feedback" && c.feedbacks.length > 0 && <span className="ms-1 text-xs text-mut">(<bdi className="en">{c.feedbacks.length}</bdi>)</span>}
          </Link>
        ))}
      </nav>
      {sp.ok && <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">{sp.ok}</div>}
      {sp.error && <div className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{sp.error}<ActivateLink cardId={sp.activate} /></div>}

      {tab === "profile" && (
        <>
          <div className="mb-3.5 flex flex-wrap items-center gap-2">
            {c.cards.map((x) => (
              <Link key={x.id} href={href({ card: x.id })} className={`chip ${cc?.id === x.id ? "chip-on" : ""}`}>
                <Icon name="card" size={14} /> {x.card.name}
              </Link>
            ))}
            {notIssued.length > 0 && (
              <form action={issueOneCard} className="flex items-center gap-1.5">
                <input type="hidden" name="customerId" value={c.id} />
                <select name="cardId" className="inp w-auto py-1.5 text-xs" aria-label="بطاقة للإصدار">
                  {notIssued.map((k) => <option key={k.id} value={k.id} disabled={k.status === "paused"}>{k.name}{k.status === "active" ? "" : k.status === "paused" ? " (موقوفة مؤقتًا)" : " (تجريبية)"}</option>)}
                </select>
                <button className="btn btn-white py-1.5 text-xs"><Icon name="plus" size={13} /> إصدار بطاقة</button>
              </form>
            )}
          </div>
          {!cc ? (
            <div className="box grid place-items-center gap-2 py-10 text-center text-mut">
              <Icon name="card" size={26} />
              لا توجد بطاقات لهذا العميل بعد. أصدر له بطاقة من الأعلى.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4 [&>*]:min-w-0" data-testid="stat-tiles">
                <Tile label="قيمة العميل على المدى الطويل"value={fmtSar(cc.totalSpend)} />
                {/* counts scanner stamps only; a manual +/− is an adjustment, not a visit (QA 2026-12-08) */}
                <Tile label="أختام الزيارات" value={fmtNum(earned?._sum.amount ?? 0)} sub="بدون التعديلات اليدوية" />
                <Tile label="إجمالي الزيارات" value={fmtNum(cc.visits)} sub={cc.lastVisitAt ? `آخر زيارة ${ago(cc.lastVisitAt)}` : "لا زيارات بعد"} />
                <Tile label="المكافآت المكتسبة" value={fmtNum(cc.rewardsAvailable + cc.rewardsRedeemed)} />
                <Tile label="المكافآت المتاحة" value={fmtNum(cc.rewardsAvailable)} adjust={{ id: cc.id, field: "rewardsAvailable" }} />
                <Tile label="المكافآت المستخدمة" value={fmtNum(cc.rewardsRedeemed)} />
                {balanceTile && <Tile label={balanceTile.label} value={balanceTile.value} sub={"sub" in balanceTile ? balanceTile.sub : undefined} adjust={{ id: cc.id, field: balanceTile.field }} />}
                <Tile label="أختام الإحالة" value={fmtNum(cc.referralStamps)} adjust={{ id: cc.id, field: "referralStamps" }} />
                <Tile label="آخر ختم" value={lastStamp ? fmtDate(lastStamp.createdAt) : "—"} sub={lastStamp ? ago(lastStamp.createdAt) : undefined} />
                <Tile label="آخر مكافأة مكتسبة" value={cc.lastRewardAt ? fmtDate(cc.lastRewardAt) : "—"} />
                <Tile label="آخر مكافأة مستخدمة" value={fmtDate(cc.lastRedeemAt ?? lastRedeemTx?.createdAt)} />
                <Tile label="الشريحة" value={<span style={{ color: inkOf(SEG_COLOR[seg] ?? "#64748B") }}>{seg}</span>} />
                <Tile label="التقييم" value={rating === null ? "—" : <span className="flex items-center gap-1.5"><Stars value={rating} size={16} /><span className="en text-sm">{rating.toFixed(1)}</span></span>} />
                <Tile label="الحالة" value={status} />
                <Tile label="الرقم التسلسلي" value={<span className="en text-base" dir="ltr">{cc.code}</span>} />
                <Tile label="الجهاز" value={[c.device && c.device !== "—" ? c.device : "", ws!.apple && ws!.google ? "Apple Wallet · Google Wallet" : (VIA[ws!.via] ?? "")].filter(Boolean).join(" · ") || "غير مثبتة"} sub={cc.installedAt && ws!.via ? `ثُبّتت ${ago(cc.installedAt)}` : undefined} />
                {!pending && <Tile label="تاريخ الانتهاء" value={cc.expiresAt ? fmtDate(cc.expiresAt) : "بدون انتهاء"} />}
                <Tile
                  label="المصدر"
                  value={
                    utmSource ? (
                      <span className="text-sm" title={utmTip} data-testid="profile-source">
                        {sourceLabel(utmSource)}
                        <span className="sr-only"> ({utmTip})</span>
                      </span>
                    ) : "—"
                  }
                  sub={[utmMedium && `الوسيط: ${utmMedium}`, utmCampaign && `الحملة: ${utmCampaign}`].filter(Boolean).join(" · ") || undefined}
                />
                <Tile label="تاريخ الإصدار" value={fmtDate(cc.createdAt)} />
                <Tile label="العروض" value={promos.length ? <span className="text-sm">{promos.map((p) => p.name).join("، ")}</span> : "لا توجد عروض نشطة"} />
                {custom.map(([k, v]) => <Tile key={k} label={fieldLabel(labels, k)} value={<span className="text-sm">{v || "—"}</span>} />)}
              </div>
              {cc.status === "removed" && (
                // review 2026-12-21C, LC-1: the customer can restore a removed card only from the phone that held it; a
                // lost or wiped phone (or a cleared in-app browser) left its balance stranded. The merchant checks the
                // person at the counter, restores it here, then sends them the card link below.
                <form action={restoreCustomerCard} className="box mt-3 flex flex-wrap items-center gap-3" data-testid="restore-card">
                  <input type="hidden" name="id" value={cc.id} />
                  <p className="min-w-0 flex-1 text-sm leading-relaxed text-mut">
                    أزال العميل هذه البطاقة من جواله، ورصيدها محفوظ. إذا تأكدت أنه صاحب رقم الجوال، استعد البطاقة ثم أرسل له «رابط تثبيت البطاقة» ليفتحه على جواله.
                  </p>
                  <button className="btn btn-white shrink-0 whitespace-nowrap py-2 text-sm">استعادة البطاقة</button>
                </form>
              )}
              <div className="mt-3 grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
                <CopyLink label="رابط تثبيت البطاقة" url={`${base}/app/${cc.code}`} />
                <CopyLink label="رابط الإحالة" url={`${base}/join/${cc.card.slug}${cc.refCode ? `?ref=${cc.refCode}` : ""}`} />
              </div>

              <section className="box mt-3" data-testid="referral-box" aria-labelledby="referral-h">
                <h2 id="referral-h" className="h2 mb-2">الإحالة</h2>
                <p className="text-sm" data-testid="referred-by">
                  <span className="text-mut">جاء عن طريق: </span>
                  {referredBy ? (
                    <>
                      <Link href={`/dashboard/customers/${referredBy.customer.id}`} dir="auto" className="font-semibold text-navy hover:underline">{referredBy.customer.name || "عميل بلا اسم"}</Link>
                      <span className="text-mut"> · انضم {fmtDate(cc.createdAt)}</span>
                    </>
                  ) : (
                    "انضم مباشرة، لا عن طريق عميل آخر"
                  )}
                </p>
                <p className="mt-3 text-sm text-mut">
                  دعا {referralCount ? arCount(referralCount, ["عميلًا واحدًا", "عميلين", "عملاء", "عميلًا"]) : "—"}
                  {referralCount > REF_LIST ? ` (آخر ${REF_LIST} أدناه)` : ""}
                </p>
                {referrals.length > 0 ? (
                  <ul className="mt-1" data-testid="referrals-list">
                    {referrals.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2 text-sm last:border-0">
                        <Link href={`/dashboard/customers/${r.customer.id}`} dir="auto" className="min-w-0 flex-1 truncate text-start hover:underline max-md:min-h-11 max-md:leading-[44px]">{r.customer.name || "عميل بلا اسم"}</Link>
                        <span className="text-xs text-mut">انضم {fmtDate(r.createdAt)}</span>
                        {r.visits > 0 ? <span className="bd bd-ok">زار</span> : <span className="bd bd-gr">لم يزر بعد</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs text-mut">
                    {referralCfg(configFromRow(cc.card)).enabled ? "لم يدعُ أحدًا بعد. شارك رابط الإحالة أعلاه معه." : "برنامج الإحالة غير مفعّل لهذه البطاقة."}
                  </p>
                )}
              </section>

              <h2 className="h2 mb-2 mt-6">آخر العمليات — {cc.card.name}</h2>
              <div className="overflow-x-auto rounded-xl">
                <table className="tbl" data-testid="tx-table">
                  <thead>
                    <tr><th>التاريخ والوقت</th><th>الجهاز</th><th>الحدث</th><th>الكمية</th><th>الرصيد</th><th>مبلغ الشراء</th><th>الموظف</th><th>جهاز الشحن</th><th>التعليق</th><th>التفاصيل</th></tr>
                  </thead>
                  <tbody>
                    {txs.length === 0 && <tr><td colSpan={10} className="py-8 text-center text-mut">لا توجد عمليات على هذه البطاقة بعد.</td></tr>}
                    {txs.map((t) => (
                      <tr key={t.id}>
                        <td className="en" dir="ltr" style={{ textAlign: "right" }}>{dt(t.createdAt)}</td>
                        <td>{VIA[ws!.via] ?? (c.device && c.device !== "—" ? c.device : "—")}</td>
                        <td>
                          {KIND[t.kind] ?? "عملية"}
                          {t.isNew && t.kind !== "issue" ? <span className="bd bd-ok ms-1">أول زيارة</span> : null}
                        </td>
                        <td className="en">{t.amount ? (t.kind === "adjust" && t.amount > 0 ? "+" : "") + fmtNum(t.amount) : "—"}</td>
                        <td className="en">{t.balance || t.device === "dashboard" ? fmtNum(t.balance) : "—"}</td>
                        <td>{t.purchase ? fmtSar(t.purchase) : "—"}</td>
                        <td>{t.manager?.name ?? (t.device === "dashboard" ? "المالك" : "—")}</td>
                        <td>{DEVICE[t.device.split(":")[0]] ?? (t.managerId ? "الماسح" : "—")}</td>
                        <td className="max-w-[220px] truncate text-mut" title={t.note}>{t.note || "—"}{t.test && <span className="bd bd-am ms-1">تجريبية</span>}</td>
                        <td>
                          <details className="text-xs">
                            <summary className="cursor-pointer text-info max-md:flex max-md:min-h-11 max-md:items-center">عرض</summary>
                            <div className="mt-1 space-y-0.5 text-mut">
                              <div>المعرّف: <span className="en">{t.id.slice(-8)}</span></div>
                              <div>النوع: <span className="en">{t.kind}</span></div>
                              {t.isNew && <div>عميل جديد</div>}
                            </div>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {tab === "push" && (
        <>
          <CustomerPush
            customerId={c.id}
            brand={m.companyName || "صِلة"}
            cards={c.cards.map((x) => ({ cardId: x.cardId, name: x.card.name, installed: wsOf(x).via !== "" && x.status !== "removed", push: x.pushOptIn }))}
          />
          <h2 className="h2 mb-2 mt-6">الإشعارات المرسلة لهذا العميل</h2>
          <div className="overflow-x-auto rounded-xl">
            <table className="tbl">
              <thead><tr><th>التاريخ</th><th>الرسالة</th><th>البطاقة</th><th>الحالة</th></tr></thead>
              <tbody>
                {pushes.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-mut">لم تُرسل إشعارات لهذا العميل بعد.</td></tr>}
                {pushes.map((p) => (
                  <tr key={p.id}>
                    <td className="en" dir="ltr" style={{ textAlign: "right" }}>{dt(p.createdAt)}</td>
                    <td className="max-w-[360px] whitespace-normal">{p.message}</td>
                    <td>{allCards.find((k) => k.id === p.cardId)?.name ?? "—"}</td>
                    <td>{p.status === "scheduled" || p.status === "sending" ? <span className="bd bd-am">مجدول {p.scheduledAt ? dt(p.scheduledAt) : ""}</span> : p.status === "skipped" ? <span className="bd bd-gr" title={SKIPPED_HINT}>لم تُرسل</span> : <span className="bd bd-ok">أُرسل</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "info" && (
        <div className="box max-w-3xl">
          <form action={updateCustomer} className="grid gap-x-4 sm:grid-cols-2" data-testid="info-form">
            <input type="hidden" name="id" value={c.id} />
            <div><label className="lb" htmlFor="pf-name">الاسم *</label><input id="pf-name" dir="auto" name="name" required defaultValue={c.name} className="inp" /></div>
            <div><label className="lb" htmlFor="pf-phone">الجوال *</label><input id="pf-phone" type="tel" name="phone" required defaultValue={c.phone} className="inp en text-end" dir="ltr" /></div>
            <div><label className="lb" htmlFor="pf-email">البريد</label><input id="pf-email" name="email" type="email" defaultValue={c.email} className="inp en" dir="ltr" /></div>
            <div><label className="lb" htmlFor="pf-bday">تاريخ الميلاد</label><input id="pf-bday" name="birthday" defaultValue={c.birthday} placeholder="14/03 أو 14/03/1995" className="inp en" /></div>
            <div>
              <label className="lb" htmlFor="pf-gender">الجنس</label>
              <select id="pf-gender" name="gender" defaultValue={c.gender} className="inp"><option value="">غير محدد</option><option value="m">ذكر</option><option value="f">أنثى</option></select>
            </div>
            {custom.map(([k, v]) => (
              <div key={k}><label className="lb" htmlFor={`pf-x-${k}`}>{fieldLabel(labels, k)}</label><input id={`pf-x-${k}`} name={`x_${k}`} defaultValue={v} dir="auto" className="inp" /></div>
            ))}
            <label className="mt-4 flex min-h-11 items-center gap-2 text-sm sm:col-span-2 md:min-h-0">
              <input type="checkbox" name="marketing" defaultChecked={c.marketing} className="h-4 w-4 accent-navy" /> موافق على استلام الرسائل التسويقية
            </label>
            <div className="mt-5 flex flex-wrap gap-2 sm:col-span-2">
              <button className="btn">حفظ</button>
            </div>
          </form>
          <div className="mt-4 border-t border-line pt-4">
            <Link href={href({ tab: "privacy", ok: undefined, error: undefined })} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-info underline md:min-h-0">
              <Icon name="lock" size={14} /> تصدير بيانات العميل أو حذفها، وسجل الموافقات
            </Link>
          </div>
        </div>
      )}

      {tab === "privacy" && <PrivacyTab merchantId={m.id} c={c} />}

      {tab === "feedback" && (
        <div className="overflow-x-auto rounded-xl">
          <table className="tbl">
            <thead><tr><th>التاريخ</th><th>التقييم</th><th>التعليق</th><th>البطاقة</th></tr></thead>
            <tbody>
              {c.feedbacks.length === 0 && <tr><td colSpan={4} className="py-10 text-center text-mut">لم يقيّم هذا العميل بعد.</td></tr>}
              {c.feedbacks.map((f) => (
                <tr key={f.id} className={f.rating <= 2 ? "bg-bad-soft/40" : ""}>
                  <td>{fmtDate(f.createdAt)}</td>
                  <td><Stars value={f.rating} /></td>
                  <td className="quote whitespace-normal">{f.comment ? <>«{f.comment}»</> : "—"}</td>
                  <td>{f.cardName || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Main>
  );
}

/** «الخصوصية والبيانات»: PDPL tools for one customer — export (access), consent history, deletion (erasure). */
async function PrivacyTab({ merchantId, c }: { merchantId: string; c: { id: string; name: string; phone: string; marketing: boolean } }) {
  const [consents, fp] = await Promise.all([listConsents(merchantId, c.id), customerFootprint(merchantId, [c.id])]);
  const n = fp.counts;
  const devices = n.subscriptions + n.walletDevices;
  const items = [
    "الملف الشخصي: الاسم والجوال والبريد وتاريخ الميلاد والجنس والحقول الإضافية",
    n.cards ? `${arCount(n.cards, ["بطاقة واحدة", "بطاقتان", "بطاقات", "بطاقة"])} مع أرصدتها` : "",
    n.transactions ? `سجل العمليات: ${arCount(n.transactions, ["عملية واحدة", "عمليتان", "عمليات", "عملية"])}` : "",
    n.feedback ? `التقييمات: ${arCount(n.feedback, ["تقييم واحد", "تقييمان", "تقييمات", "تقييمًا"])}` : "",
    n.consents ? `سجل الموافقات: ${arCount(n.consents, ["سجل واحد", "سجلان", "سجلات", "سجلا"])}` : "",
    devices ? `اشتراكات الإشعارات وأجهزة المحفظة: ${arCount(devices, ["جهاز واحد", "جهازان", "أجهزة", "جهازًا"])}` : "",
    n.messages ? `الرسائل والإشعارات المسجلة له: ${arCount(n.messages, ["رسالة واحدة", "رسالتان", "رسائل", "رسالة"])}` : "",
  ].filter(Boolean);
  const exportHref = `/dashboard/customers/${c.id}/export`;
  return (
    <div className="grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4" data-testid="privacy-tab">
      <section className="box" aria-labelledby="pv-export">
        <h2 id="pv-export" className="h2">تصدير بيانات العميل</h2>
        <p className="sub mt-1 leading-7">ملف بكل ما تحفظه صِلة عن هذا العميل: الملف الشخصي، والبطاقات وأرصدتها وسجل عملياتها، والتقييمات، والموافقات، وأجهزة الإشعارات، والرسائل المرسلة إليه. استخدمه للرد على طلب العميل الاطلاع على بياناته.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={exportHref} download className="btn" data-testid="export-json"><Icon name="download" size={15} /> تصدير بيانات العميل (JSON)</a>
          <a href={`${exportHref}?format=csv`} download className="btn btn-white" data-testid="export-csv"><Icon name="download" size={15} /> CSV</a>
        </div>
      </section>

      <section className="box" aria-labelledby="pv-consents">
        <h2 id="pv-consents" className="h2">الموافقات</h2>
        <p className="sub mt-1">
          الرسائل التسويقية الآن: <span className={c.marketing ? "font-semibold text-ok" : "font-semibold text-mut"}>{c.marketing ? "مفعّلة" : "موقوفة"}</span>
        </p>
        {consents.length === 0 ? (
          <p className="mt-3 rounded-lg bg-canvas px-3 py-3 text-sm text-mut" data-testid="consents-empty">لا توجد سجلات موافقة محفوظة (انضم قبل تفعيل السجل).</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl">
            <table className="tbl" data-testid="consents-table">
              <thead><tr><th>الموافقة</th><th>الحالة</th><th>المصدر</th><th>التاريخ والوقت (الرياض)</th><th>إصدار النص</th></tr></thead>
              <tbody>
                {consents.map((r) => (
                  <tr key={r.id}>
                    <td>{CONSENT_KIND_LABEL[r.kind] ?? r.kind}</td>
                    {/* a non-granted join_form row can only be a legacy one (the optional box left unticked before 2026-12-20) */}
                    <td>{r.granted ? <span className="bd bd-ok">موافقة</span> : <span className="bd bd-am">{r.source === "join_form" ? "لم يوافق" : "سحب الموافقة"}</span>}</td>
                    <td>{CONSENT_SOURCE_LABEL[r.source] ?? (r.source || "—")}</td>
                    <td className="en" dir="ltr" style={{ textAlign: "right" }}>{dt(r.createdAt)}</td>
                    <td className="en">{r.version || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="box" aria-labelledby="pv-delete">
        <h2 id="pv-delete" className="h2">حذف بيانات العميل</h2>
        <p className="sub mt-1 leading-7">يحذف العميل وكل بياناته نهائيًا، مثلا عندما يطلب ذلك. لا يمكن التراجع عن الحذف.</p>
        <div className="mt-3">
          <DeleteCustomer id={c.id} name={c.name} phone={c.phone} items={items} />
        </div>
      </section>
    </div>
  );
}
