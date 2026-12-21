import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { walletAvailability } from "@/lib/wallet/env";
import { headers } from "next/headers";
import type { Metadata, Viewport } from "next";
import { db } from "@/lib/db";
import { bonusUpdate, ensureRefCode, findReferrer } from "@/lib/scanner";
import { configFromRow, EMPTY_STATE, fixedExpiryPassed, initialState } from "@/lib/cardModel";
import { BrandMark, PassStrip } from "@/components/customer/Pass";
import { JoinForm } from "@/components/customer/JoinForm";
import { JoinFooter } from "@/components/customer/JoinFooter";
import { deviceSerials } from "@/components/customer/server";
import { Analytics } from "@/components/customer/Analytics";
import { hasAnalytics, validAnalyticsIds } from "@/lib/analytics";
import { OFFERS_INCLUDED_TEXT, cardInfoRows, deviceFromUA, inAppBrowser, privacyTexts, referralCfg, termsLink, termsText, unitPhrase, utmBonus } from "@/components/customer/lib";
import { joinClosed, JOIN_LOCKED } from "@/lib/access";
import { DEFAULT_OG_IMAGE, usableLogo } from "@/lib/ogImage";

const TEST_LIMIT = 10;

// one query per request: generateMetadata, generateViewport and the page all call load() for the same slug
// a card / account deleted between Prisma's include queries comes back as null: not found (review 2026-12-19, L13)
const load = cache(async (slug: string) => {
  const c = await db.card.findUnique({ where: { slug }, include: { merchant: true, _count: { select: { customerCards: true } } } });
  return c && c.merchant ? c : null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await load((await params).slug);
  if (!c) return { title: "صِلة" };
  const cfg = configFromRow(c);
  const brand = cfg.info.companyName || c.merchant.companyName || "صِلة";
  const title = `${c.name} — ${brand}`;
  const description = cfg.info.description || `بطاقة ولاء من ${brand}. انضم في ثوانٍ واجمع مكافآتك.`;
  // round 22: the link the merchant shares names the shop in WhatsApp / X previews (it inherited Silah's generic
  // og:title and image before); the image is the card's logo on its colour when there is a usable one
  const image = usableLogo(cfg.design.logo) ? [{ url: `/og/card/${encodeURIComponent(c.slug)}`, width: 1200, height: 630, alt: brand }] : [DEFAULT_OG_IMAGE];
  return {
    title,
    description,
    openGraph: { type: "website", locale: "ar_SA", siteName: brand, title, description, images: image },
    twitter: { card: "summary_large_image", title, description, images: image.map((i) => i.url) },
  };
}

export async function generateViewport({ params }: { params: Promise<{ slug: string }> }): Promise<Viewport> {
  const c = await load((await params).slug);
  const cfg = c ? configFromRow(c) : null;
  return { themeColor: cfg?.design.showBgOnForm ? cfg.design.bg : "#F1F5F9" };
}

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function JoinPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const card = await load((await params).slug);
  if (!card) notFound();
  const sp = await searchParams;
  const cfg = configFromRow(card);
  const d = cfg.design;
  const brand = cfg.info.companyName || card.merchant.companyName || card.name;
  const ua = (await headers()).get("user-agent");
  const device = deviceFromUA(ua);
  // inside Instagram / Snapchat / TikTok / Facebook (how cafés share links) the wallet hand-off cannot work: the card is
  // issued as a web card and the page says how to add it to the wallet (review 2026-12-21, PH-1)
  const inApp = inAppBrowser(ua);
  const s = cfg.settings;
  // a real wallet button only when the server has that wallet's credentials (see /dashboard/settings/wallets)
  const avail = walletAvailability(cfg);
  const wallet = inApp ? "pwa" : device === "iPhone" && avail.apple ? "apple" : device === "Android" && avail.google ? "google" : "pwa";

  const onBg = d.showBgOnForm;
  const pageBg = onBg ? d.bg : "#F1F5F9";
  const fg = onBg ? d.text : "#0E3B43";
  const issued = card._count.customerCards;
  const test = card.status !== "active" && card.status !== "paused";
  const paused = card.status === "paused";

  let blocked: string | null = null;
  if (paused) blocked = "هذه البطاقة متوقفة مؤقتًا من قِبل النشاط التجاري، ولا يمكن إصدار بطاقات جديدة حاليًا.";
  // locked account, or suspended on /admin (round 37, decision 6): same sentence, existing cards stay
  else if (joinClosed(card.merchant)) blocked = JOIN_LOCKED;
  // a fixed expiry date that passed: the card would be born expired (review 2026-12-19B, M8)
  else if (fixedExpiryPassed(s)) blocked = `انتهت صلاحية هذه البطاقة، ولا يمكن إصدار بطاقات جديدة منها. تواصل مع ${brand}.`;
  else if (test && issued >= TEST_LIMIT)
    blocked = `لا يمكن إصدار بطاقة الآن: هذه البطاقة ما زالت تجريبية ولم يفعّلها النشاط التجاري بعد، وقد اكتمل عدد البطاقات التجريبية المسموح (${TEST_LIMIT} بطاقات). اطلب من صاحب المتجر تفعيلها ثم أعد المحاولة.\nلصاحب النشاط: فعّل البطاقة من لوحة التحكم لإصدار المزيد.`;
  else if (s.maxCards > 0 && issued >= s.maxCards) blocked = `اكتمل العدد المتاح من هذه البطاقة (الحد الأقصى: ${s.maxCards}). تواصل مع ${brand} لمزيد من المعلومات.`;

  // referral / utm welcome bonus preview
  // ?ref= is the referrer's public refCode (an old link may still carry the serial: it credits the referrer, but the
  // page only ever hands the refCode on to the form, never the serial)
  const ref = referralCfg(cfg);
  const referrer = await findReferrer(card.id, one(sp.ref));
  const referrerCode = referrer ? await ensureRefCode(referrer) : "";
  // the issue route pays no referral when this device already holds the inviter's card (no self-referral, QA 2026-12-08
  // R6): say so here instead of promising the bonus (QA 2026-12-20 SIL-03)
  const selfReferral = !!referrer && deviceSerials((await headers()).get("cookie")).includes(referrer.code);
  // an old link with the serial: continue on the refCode URL, so the serial leaves the address bar (and any re-share)
  if (referrerCode && one(sp.ref).trim().toUpperCase() !== referrerCode) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (k !== "ref" && v !== undefined) q.set(k, one(v));
    q.set("ref", referrerCode);
    redirect(`/join/${encodeURIComponent(card.slug)}?${q.toString()}`);
  }
  // «التثبيت عبر رابط مشارك» off: /api/issue refuses a join through a customer's share link, so the page says so
  // before the form instead of after it, and shows no «دعاك» (review 2026-12-19, L11)
  const sharedOff = s.installViaLink === false && !!referrerCode;
  if (!blocked && sharedOff) blocked = `الانضمام عبر رابط مشاركة من عميل غير متاح لهذه البطاقة. اطلب رابط الانضمام من ${brand} مباشرة.`;
  const utm = { source: one(sp.utm_source), medium: one(sp.utm_medium), campaign: one(sp.utm_campaign) };
  const bonus = utmBonus(cfg, utm.source);
  let welcome = cfg.type === "stamp" ? s.welcomeStamps : 0;
  // a campaign link's own welcome stamps replace the card's (they were added on top; review 2026-12-19, L16)
  if (bonus?.own && cfg.type === "stamp") welcome = bonus.stamps;
  // the referral gift the issue route will actually write: none on the inviter's own device (self-referral, see above)
  const refPays = !!referrer && !sharedOff && !selfReferral && ref.enabled && ref.onIssue && cfg.type === "stamp";
  if (refPays) welcome += ref.newcomer;
  // the strip shows what the card will actually start with (the same initialState the issue route uses; a welcome that
  // fills the card shows as a reward), plus the referral gift; the validity is left out (L3, later)
  const init = initialState(cfg, new Date(), { selfJoin: true, utm: utm.source });
  const refAdd = refPays ? ref.newcomer : 0;
  const base = { stamps: init.stamps ?? 0, points: init.points ?? 0, rewardsAvailable: init.rewardsAvailable ?? 0, rewardsRedeemed: init.rewardsRedeemed ?? 0 };
  const preview = { ...EMPTY_STATE, ...base, ...(refAdd ? bonusUpdate(cfg, base, refAdd) : null), balance: init.balance ?? 0 };
  const giftPoints = cfg.type === "reward" ? (init.points ?? 0) : 0;

  const { consent, full } = privacyTexts(cfg, brand);
  const title = cfg.info.description || cfg.name;
  // merchant measurement tags: loaded only after the visitor's «موافق» (components/customer/Analytics)
  const analyticsIds = validAnalyticsIds(s.analytics);

  return (
    <main className="min-h-dvh" style={{ background: pageBg, ["--shadow-color" as string]: /^#[0-9a-fA-F]{3,8}$/.test(pageBg) ? `color-mix(in oklch, ${pageBg} 45%, #061A1D)` : "#0E3B43" }}>
      {/* same colour behind iOS rubber-band scrolling (body is white elsewhere) */}
      <style>{`html,body{background:${/^#[0-9a-fA-F]{3,8}$/.test(pageBg) ? pageBg : "#F1F5F9"}}`}</style>
      <div className="mx-auto max-w-md px-4 pb-[calc(40px+env(safe-area-inset-bottom))] pt-6">
        <header className="mb-4 flex items-center gap-2.5" style={{ color: fg }}>
          {d.showLogoOnForm && <BrandMark cfg={cfg} brand={brand} size={44} wide />}
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold leading-[1.6]"><bdi>{brand}</bdi></div>
            <div className="truncate text-[12px] opacity-80"><bdi>{cfg.name}</bdi></div>
          </div>
        </header>
        {hasAnalytics(analyticsIds) && <Analytics ids={analyticsIds} merchantId={card.merchantId} brand={brand} policy={full} className="mb-4" />}
        <h1 dir="auto" className="mb-4 break-words text-right text-[22px] font-bold leading-[1.45]" style={{ color: fg }}>
          {title}
        </h1>

        <div className="overflow-hidden rounded-2xl shadow-[0_10px_24px_color-mix(in_oklch,var(--shadow-color)_25%,transparent)]">
          <PassStrip cfg={cfg} state={preview} />
        </div>
        {((welcome > 0 && cfg.type === "stamp") || giftPoints > 0) && (
          <p className="mt-2 text-center text-[12.5px] font-medium" style={{ color: fg }}>
            هديتك عند الانضمام: {unitPhrase(cfg, cfg.type === "stamp" ? welcome : giftPoints)} 🎁
          </p>
        )}

        <div className="mt-5 rounded-[24px] bg-white p-5 shadow-xl">
          {test && !blocked && (
            <div className="mb-4 rounded-xl border border-amber/40 bg-amber-soft px-3 py-2.5 text-[12.5px] leading-6 text-amber-900">
              <b>بطاقة تجريبية.</b> لم يفعّل المتجر البرنامج بعد، وقد يُصفَّر رصيدها عند التفعيل. يمكن إصدار {TEST_LIMIT} بطاقات تجريبية فقط (صدر منها {issued} من {TEST_LIMIT}).
            </div>
          )}
          {blocked && (
            <div role="alert" className="mb-4 whitespace-pre-line rounded-xl bg-bad-soft px-3 py-2.5 text-[13px] leading-6 text-bad">
              {blocked}
            </div>
          )}
          {referrer && !sharedOff && selfReferral && (
            <div className="mb-4 rounded-xl bg-canvas px-3 py-2.5 text-[12.5px] leading-6 text-mut ring-1 ring-line" data-testid="self-referral">
              رابط الدعوة هذا لبطاقتك أنت: لا تُحتسب الإحالة من الجوال نفسه، وتُحتسب عندما يفتح صديقك الرابط من جواله.
            </div>
          )}
          {referrer && !sharedOff && !selfReferral && (
            <div className="mb-4 rounded-xl bg-ok-soft px-3 py-2.5 text-[12.5px] leading-6 text-ok">
              دعاك {referrer.customer.name.split(" ")[0] || "صديقك"} للانضمام
              {ref.enabled && ref.newcomer > 0 && (cfg.type === "stamp" || cfg.type === "reward")
                ? ` — ستحصل على ${unitPhrase(cfg, ref.newcomer)} ${ref.onIssue ? "عند إصدار البطاقة" : "بعد أول زيارة"}.`
                : "."}
            </div>
          )}
          {!blocked && (
            <JoinForm
              slug={card.slug}
              fields={cfg.formFields}
              device={device}
              wallet={wallet}
              privacyRequired={s.privacyPolicy}
              consentText={consent}
              offersText={OFFERS_INCLUDED_TEXT}
              defaultDial={s.countryCode}
              utm={utm}
              refCode={referrerCode}
              blocked={blocked}
              accent={isLightColor(d.bg) ? "#0E3B43" : d.bg}
            />
          )}
          {inApp && !blocked && (device === "iPhone" ? avail.apple : avail.google) && (
            <p className="mt-3 text-center text-[12px] leading-5 text-mut" data-testid="in-app-note">
              لإضافة البطاقة إلى {device === "iPhone" ? "Apple Wallet" : "Google Wallet"} افتح هذا الرابط في {device === "iPhone" ? "Safari" : "Chrome"} (من قائمة ⋯ اختر «فتح في المتصفح»). هنا تحصل على بطاقة الويب وتعمل بالكامل.
            </p>
          )}
        </div>

        <JoinFooter slug={card.slug} color={fg} info={cardInfoRows(cfg, brand)} privacy={full} terms={termsText(cfg)} termsHref={termsLink(cfg)} />
        <p className="mt-6 text-center text-[11px]" style={{ color: fg, opacity: 0.75 }}>
          بطاقة رقمية مقدّمة عبر صِلة
        </p>
      </div>
    </main>
  );
}

/**
 * True for a light card background (cream, pink, mint, white…): the join button would be white text on it, so it uses
 * the brand teal instead (review 2026-12-12: only exactly #FFFFFF was caught before).
 */
function isLightColor(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5;
}
