import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { awaitingActivation, configFromRow, fmtDate, fmtNum, stampsPhrase, type CardState } from "@/lib/cardModel";
import { formatScanCode } from "@/lib/scanCode";
import { passViewFor } from "@/components/customer/view";
import { Icon } from "@/components/Icon";
import { MiniPass, validUntil } from "@/components/customer/Pass";
import { fmtHijri } from "@/lib/hijri";
import { RemovedState } from "@/components/customer/Removed";
import { LiveRefresh } from "@/components/customer/CardClient";
import { InstallActions, RemoveCard, ShareCard, StandaloneTracker } from "@/components/customer/AppClient";
import { WalletButtons } from "@/components/customer/WalletButtons";
import { MarketingToggle } from "./MarketingToggle";
import { walletAvailability } from "@/lib/wallet/env";
import { walletState } from "@/lib/wallet/state";
import { ensureRefCode } from "@/lib/scanner";
import { loadPass, loadStampLife, parseExtra, passVersion } from "@/components/customer/server";
import { maskEmail, maskPhone } from "@/lib/phone";
import { arRelative, cardInfoRows, deviceFromUA, fieldKind, referralCfg, termsText, unitPhrase } from "@/components/customer/lib";

const KIND: Record<string, string> = {
  issue: "إصدار البطاقة",
  stamp: "أختام",
  points: "نقاط",
  redeem: "استخدام مكافأة / رصيد",
  cashback: "استرداد نقدي",
  spend: "عملية شراء",
  visit: "زيارة",
  topup: "شحن رصيد",
  adjust: "تعديل",
};

/** Back of the card: everything about the card and the customer's own data. */
/** Counted days: «يوم واحد»، «يومان»، «5 أيام»، «30 يومًا»، «100 يوم». */
function daysPhrase(n: number, num: (n: number) => string) {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  const k = n % 100;
  if (k >= 3 && k <= 10) return `${num(n)} أيام`;
  if (n >= 100 && k <= 2) return `${num(n)} يوم`;
  return `${num(n)} يومًا`;
}

export default async function CardDetailsPage({ params }: { params: Promise<{ serial: string }> }) {
  const cc = await loadPass((await params).serial);
  if (!cc) notFound();
  const cfg = configFromRow(cc.card);
  const brand = cfg.info.companyName || cc.card.merchant.companyName || cc.card.name;
  if (cc.status === "removed") return <RemovedState brand={brand} slug={cc.card.slug} cardName={cc.card.name} />;

  const device = deviceFromUA((await headers()).get("user-agent"));
  const st: CardState = { ...cc, stampLife: await loadStampLife(cc, cfg) };
  const v = passViewFor(cfg, st);
  const awaiting = awaitingActivation(cfg.type, cc.expiresAt, cc.createdAt);
  const expired = !awaiting && !!cc.expiresAt && cc.expiresAt < new Date();
  const ws = walletState({ installedVia: cc.installedVia, extra: cc.extra, appleDevices: cc._count.appleDevices });
  const lastTx = cc.transactions[0]?.createdAt;
  const updated = lastTx && lastTx > cc.createdAt ? lastTx : cc.createdAt;
  const ref = referralCfg(cfg);
  const extra = parseExtra(cc.customer.extra);

  // accrued values (per card type)
  const stats: [string, string][] = [];
  if (cfg.type === "stamp") {
    const total = Math.max(1, cfg.design.stampCount);
    stats.push(["الأختام المجمّعة", `${fmtNum(v.activeStamps ?? cc.stamps % total, cfg)} من ${fmtNum(total, cfg)}`]);
    if (v.notice) stats.push(["أختام تنتهي قريبًا", v.notice]);
    if (v.expiredStamps) stats.push(["أختام انتهت صلاحيتها", stampsPhrase(v.expiredStamps)]);
    if (st.stampLife?.lifeDays) stats.push(["صلاحية الختم", `${daysPhrase(st.stampLife.lifeDays, (n) => fmtNum(n, cfg))} من تاريخ كسبه`]);
    stats.push(["المكافآت المكتسبة", fmtNum(cc.rewardsAvailable + cc.rewardsRedeemed, cfg)]);
    stats.push(["المكافآت غير المستخدمة", fmtNum(cc.rewardsAvailable, cfg)]);
  } else {
    v.fields.forEach((f) => stats.push([f.label, f.value]));
    stats.push(["المكافآت المستخدمة", fmtNum(cc.rewardsRedeemed, cfg)]);
  }
  if (cc.referralStamps > 0) stats.push(["مكافآت الإحالة", unitPhrase(cfg, cc.referralStamps)]);

  // customer's own field values
  const mine = cfg.formFields.map((f) => {
    const k = fieldKind(f);
    let val = "";
    if (k === "name") val = cc.customer.name;
    // masked: whoever holds the serial (a screenshot of the barcode, the printed number) opens this page (QA 2026-12-08 H2)
    else if (k === "phone") val = maskPhone(cc.customer.phone);
    else if (k === "email") val = maskEmail(cc.customer.email);
    else if (k === "dob") val = extra.dob || extra[f.key] || cc.customer.birthday;
    else val = extra[f.key] ?? "";
    if ((k === "first" || k === "last") && !val) val = k === "first" ? cc.customer.name.split(" ")[0] : cc.customer.name.split(" ").slice(1).join(" ");
    return { label: f.label, kind: k, value: val };
  });

  const bonus =
    ref.enabled && (ref.referrer > 0 || ref.newcomer > 0) && (cfg.type === "stamp" || cfg.type === "reward")
      ? `دعوة الأصدقاء: تحصل على ${unitPhrase(cfg, ref.referrer)} ويحصل صديقك على ${unitPhrase(cfg, ref.newcomer)} ${ref.onIssue ? "عند إصدار بطاقته" : "بعد أول زيارة له"}.`
      : `شارك بطاقة ⁨${brand}⁩ مع أصدقائك عبر رابطك الخاص.`;

  const links = cardInfoRows(cfg, brand).filter((r) => r.href);
  // «التثبيت عبر رابط مشارك» (settings.installViaLink) off: no share section at all — /api/issue refuses a join that
  // carries a ref code for this card, so a link would only lead the friend to a 403. Default (unset) = on.
  const shareOn = cfg.settings.installViaLink !== false;
  // the share link carries the public referral code, never the serial (the serial opens and controls this card)
  const refCode = shareOn ? await ensureRefCode(cc) : "";

  return (
    <main className="mx-auto max-w-md px-4 pb-[calc(56px+env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))]">
      <LiveRefresh serial={cc.code} v={passVersion(cc)} />
      <StandaloneTracker serial={cc.code} installed={ws.via !== ""} />
      <div className="mb-4 flex items-center justify-between">
        <Link href={`/app/${cc.code}`} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white/10 px-4 text-[13px] font-medium">
          <Icon name="prev" size={16} /> رجوع
        </Link>
        <h1 className="text-[14px] font-semibold text-white/85">تفاصيل البطاقة</h1>
      </div>

      <div className="mx-auto max-w-[300px]">
        <MiniPass cfg={cfg} state={st} brand={brand} />
      </div>
      {cfg.info.description && <p dir="auto" className="mt-4 text-center text-[14.5px] leading-7 text-white/90">{cfg.info.description}</p>}
      <p className="mt-1 text-center text-[12px] text-white/65" data-updated>
        آخر تحديث {arRelative(updated)}
      </p>

      {shareOn && (
        <Block title="مشاركة البطاقة">
          <ShareCard path={`/join/${cc.card.slug}${refCode ? `?ref=${refCode}` : ""}`} brand={brand} bonus={bonus} />
        </Block>
      )}

      <Block>
        <Row k="صالحة حتى" v={awaiting ? "بانتظار التفعيل" : validUntil(cc.expiresAt, { ...cfg, settings: { ...cfg.settings, language: "ar" } })} en={!awaiting && !!cc.expiresAt} />
        {cfg.settings.hijriDates && cc.expiresAt && !awaiting && <Row k="بالتقويم الهجري" v={fmtHijri(cc.expiresAt)} />}
        {expired && <Row k="حالة البطاقة" v="منتهية الصلاحية: لا يمكن استخدامها للكسب أو الصرف." tone="bad" />}
        {stats.map(([k, val]) => (
          <Row key={k} k={k} v={val} />
        ))}
      </Block>

      <Block>
        {cfg.info.howToEarn && <Row k="طريقة الكسب" v={cfg.info.howToEarn} multi />}
        {cfg.info.rewardDetails && <Row k="تفاصيل المكافأة" v={cfg.info.rewardDetails} multi />}
        {!cfg.info.howToEarn && !cfg.info.rewardDetails && <Row k="طريقة الكسب" v="اسأل الموظف عن طريقة جمع المكافآت في هذا البرنامج." multi />}
        <Row k="الشروط" v={termsText(cfg)} multi />
      </Block>

      <Block title="بياناتي">
        {mine.map((m) =>
          m.kind === "photo" && m.value.startsWith("data:image/") ? (
            <div key={m.label} className="border-b border-white/[.07] py-2.5 last:border-0">
              <div className="text-[11.5px] text-white/65">{m.label}</div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.value} alt="" className="mt-1 h-14 w-14 rounded-xl object-cover" />
            </div>
          ) : (
            <Row key={m.label} k={m.label} v={m.value || "—"} en={["phone", "email", "url", "number", "dob", "date"].includes(m.kind) && !!m.value} />
          ),
        )}
        <MarketingToggle serial={cc.code} initial={cc.customer.marketing} />
      </Block>

      <Block>
        <Row k="اسم البطاقة" v={cc.card.name} />
        <Row k="النشاط التجاري" v={brand} />
        <Row k="رقم البطاقة" v={cc.scanCode ? formatScanCode(cc.scanCode) : cc.code} en />
        <Row k="تاريخ الإصدار" v={fmtDate(cc.createdAt, cfg)} en />
      </Block>

      {links.length > 0 && (
        <Block title="تواصل معنا">
          {links.map((l) => (
            <a key={l.label + l.value} href={l.href} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-between border-b border-white/[.07] py-2 text-[13.5px] text-sky-300 last:border-0">
              {l.label}
              <Icon name="link" size={15} />
            </a>
          ))}
        </Block>
      )}

      <Block title="آخر العمليات">
        {cc.transactions.length ? (
          cc.transactions.map((t) => (
            <div key={t.id} className="flex items-center justify-between border-b border-white/[.07] py-2 text-[13px] last:border-0">
              <span>
                {KIND[t.kind] ?? "عملية"} {t.amount ? <span className="en text-white/65">({fmtNum(t.amount, cfg)})</span> : null}
                {t.test && <span className="ms-1.5 rounded-full bg-amber/15 px-1.5 py-0.5 text-[10.5px] text-amber-200">تجريبية</span>}
              </span>
              <span className="text-[11.5px] text-white/65">{arRelative(t.createdAt)}</span>
            </div>
          ))
        ) : (
          <p className="py-2 text-[13px] text-white/65">لا توجد عمليات بعد.</p>
        )}
      </Block>

      <div className="mt-5 space-y-2">
        {!expired && <WalletButtons serial={cc.code} device={device} avail={walletAvailability(cfg)} wallet={ws} />}
        {/* the home-screen buttons are for the web card: a card in Apple / Google Wallet is already installed there */}
        {!ws.inWallet && <InstallActions serial={cc.code} device={device} installed={ws.web} />}
        <Link href={`/app/${cc.code}`} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-[14px] font-medium">
          رجوع إلى البطاقة
        </Link>
        <RemoveCard serial={cc.code} />
      </div>

      <p className="mt-8 text-center text-[11.5px] text-white/55">صُنعت هذه البطاقة بواسطة صِلة</p>
    </main>
  );
}

function Block({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 rounded-2xl bg-white/[.06] px-4 py-2 ring-1 ring-white/[.06]">
      {title && <h2 className="pb-1 pt-2 text-[14px] font-semibold text-white">{title}</h2>}
      {children}
    </section>
  );
}

function Row({ k, v, en, multi, tone }: { k: string; v: string; en?: boolean; multi?: boolean; tone?: "bad" }) {
  return (
    <div className="border-b border-white/[.07] py-2.5 last:border-0">
      <div className="text-[11.5px] text-white/65">{k}</div>
      <div className={`mt-0.5 break-words text-[14px] ${multi ? "whitespace-pre-line leading-7" : ""} ${en ? "en text-right" : ""} ${tone === "bad" ? "font-semibold text-red-300" : ""}`}>
        {en ? v : <bdi>{v}</bdi>}
      </div>
    </div>
  );
}
