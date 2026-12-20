import Link from "next/link";
import { formatScanCode } from "@/lib/ids";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { awaitingActivation, configFromRow, fmtDate, stampsPhrase, type CardState } from "@/lib/cardModel";
import { Icon } from "@/components/Icon";
import { AppPass, passViewFor } from "@/components/customer/Pass";
import { RemovedState } from "@/components/customer/Removed";
import { LiveRefresh, Feedback, OfflineCard } from "@/components/customer/CardClient";
import { FirstViewToast, InstallPrompt, NotifyBar, StandaloneTracker } from "@/components/customer/AppClient";
import { loadPass, loadStampLife, passVersion, renderedAt } from "@/components/customer/server";
import { deviceFromUA } from "@/components/customer/lib";
import { WalletButtons, WalletHandoff } from "@/components/customer/WalletButtons";
import { walletAvailability } from "@/lib/wallet/env";
import { walletState } from "@/lib/wallet/state";

type SP = Record<string, string | string[] | undefined>;

export default async function AppCardPage({ params, searchParams }: { params: Promise<{ serial: string }>; searchParams: Promise<SP> }) {
  const cc = await loadPass((await params).serial);
  if (!cc) notFound();
  const sp = await searchParams;
  const cfg = configFromRow(cc.card);
  const brand = cfg.info.companyName || cc.card.merchant.companyName || cc.card.name;
  if (cc.status === "removed") return <RemovedState brand={brand} slug={cc.card.slug} cardName={cc.card.name} />;

  const device = deviceFromUA((await headers()).get("user-agent"));
  // the barcode carries the scan code (round 17C), never the serial in this URL: the serial is the card's bearer key
  const scanValue = cc.scanCode || cc.code;
  const qr = cfg.settings.barcode === "qr" ? (await QRCode.toString(scanValue, { type: "svg", margin: 4, errorCorrectionLevel: "M", color: { dark: "#0E3B43", light: "#FFFFFF" } })).replace("<svg ", "<svg data-barcode=\"qr\" aria-hidden=\"true\" ") : null;
  // stamp life: the pass counts only still-valid stamps and warns about those expiring soon
  const st: CardState = { ...cc, stampLife: await loadStampLife(cc, cfg) };
  const v = passViewFor(cfg, st);
  const via = sp.via === "apple" ? "Apple Wallet" : sp.via === "google" ? "Google Wallet" : "";
  // real wallets only when the server is configured for them; otherwise the PWA install is the channel
  const avail = walletAvailability(cfg);
  const walletError = sp.wallet_error === "apple" ? "Apple Wallet" : sp.wallet_error === "google" ? "Google Wallet" : null;
  const handoff = walletError ? null : sp.via === "apple" && avail.apple ? "apple" : sp.via === "google" && avail.google ? "google" : null;
  // a membership waiting for staff activation is not an expired card (review 2026-12-12: it showed the red expiry box
  // and hid the wallet buttons right after joining)
  const awaiting = awaitingActivation(cfg.type, cc.expiresAt, cc.createdAt);
  const expired = !awaiting && !!cc.expiresAt && cc.expiresAt < new Date();
  // a card in Apple / Google Wallet gets its updates there: no web-push bar and no home-screen offer for it. Read from
  // the evidence (registered iPhones, a confirmed Google save), not the one-word summary (round 35, M4)
  const ws = walletState({ installedVia: cc.installedVia, extra: cc.extra, appleDevices: cc._count.appleDevices });
  const inWallet = ws.inWallet;
  // on a phone whose wallet is live, the wallet button is the one call to action (no competing home-screen offers)
  const walletFirst = (device === "iPhone" && avail.apple) || (device === "Android" && avail.google);
  const test = cc.card.status !== "active";
  const first = sp.new ? "new" : sp.restored ? "restored" : sp.existing ? "existing" : null;
  // the rating box only makes sense after a real visit (first stamp / transaction), not right after issuing
  const madeAt = renderedAt(); // old value on screen = this HTML came from the offline cache
  const visited = cc.visits > 0 || cc.transactions.some((t) => t.kind !== "issue");

  return (
    <main className="mx-auto max-w-md px-[max(16px,env(safe-area-inset-left))] pb-[calc(56px+env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))]">
      <h1 className="sr-only">
        {/^بطاقة\s/.test(cc.card.name.trim()) ? "" : "بطاقة "}
        <bdi>{cc.card.name}</bdi> من <bdi>{brand}</bdi>
      </h1>
      <LiveRefresh serial={cc.code} v={passVersion(cc)} />
      <OfflineCard renderedAt={madeAt} />
      <StandaloneTracker serial={cc.code} installed={ws.via !== ""} />
      {/* with the wallet hand-off banner on screen the toast sits in the flow above it, never over its «إضافة» (K2) */}
      {first && <FirstViewToast kind={first} test={test} inline={!!handoff} />}
      {handoff && <WalletHandoff provider={handoff} serial={cc.code} />}
      {walletError && (
        <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-white/[.08] px-3.5 py-2.5 text-[13px] leading-6 text-white/85 ring-1 ring-white/10" data-wallet-error>
          <Icon name="info" size={16} className="shrink-0" /> تعذّر إضافة البطاقة إلى <bdi>{walletError}</bdi> الآن. بطاقتك تعمل من هذه الصفحة، ويمكنك المحاولة لاحقًا.
        </p>
      )}

      {/* one prompt at a time: while the wallet hand-off is on screen, the web-push offer waits for the next visit (K8) */}
      {/* a web card (installedVia pwa) on an iPhone has no wallet to fall back on: the bar shows (review 2026-12-19B, L6) */}
      {!cc.pushOptIn && !expired && !handoff && !inWallet && (!walletFirst || ws.web) && (
        <div className="mb-3">
          <NotifyBar serial={cc.code} device={device} />
        </div>
      )}

      {/* first view: the toast already says "test card"; later visits keep a slim reminder */}
      {test && !first && (
        <p className="mb-3 flex items-center gap-2 rounded-2xl bg-amber/15 px-3.5 py-2 text-[12.5px] leading-6 text-amber-200" data-test-note>
          <Icon name="info" size={16} className="shrink-0" /> بطاقة تجريبية: قد يُصفَّر رصيدها عندما يفعّل المتجر البرنامج.
        </p>
      )}
      {expired && (
        <div role="note" className="mb-3 rounded-2xl bg-red-500/15 px-3.5 py-3 text-[13px] leading-6 text-red-200 ring-1 ring-red-400/30" data-expired>
          <b className="block text-[14px] text-red-100">انتهت صلاحية هذه البطاقة</b>
          انتهت في <span className="en">{fmtDate(cc.expiresAt, cfg)}</span>، فلا يمكن استخدامها للكسب أو الصرف. تواصل مع <bdi>{brand}</bdi> لتجديدها.
        </div>
      )}
      {awaiting && (
        <p role="note" className="mb-3 rounded-2xl bg-amber/15 px-3.5 py-2.5 text-[13px] leading-6 text-amber-200" data-awaiting>
          عضويتك بانتظار التفعيل: يفعّلها الموظف عند استلام الاشتراك، ويمكنك إضافة البطاقة إلى المحفظة الآن.
        </p>
      )}

      <AppPass cfg={cfg} state={st} brand={brand} holder={cc.customer.name} qr={qr} serial={cc.scanCode ? formatScanCode(cc.scanCode) : cc.code} dim={expired} />

      {!expired && (
        <div className="mt-3">
          <WalletButtons serial={cc.code} device={device} avail={avail} wallet={ws} />
        </div>
      )}

      {!!v.expiredStamps && (
        <p className="mt-3 rounded-2xl bg-white/[.06] px-3.5 py-2.5 text-[12.5px] leading-6 text-white/80" data-expired-stamps>
          انتهت صلاحية {stampsPhrase(v.expiredStamps)} من بطاقتك (صلاحية الختم {st.stampLife?.lifeDays ?? 0} يومًا من تاريخ كسبه)، ولم تعد تُحتسب.
        </p>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[12px] leading-5 text-white/65">اعرض الرمز للموظف عند الدفع، وتتحدّث البطاقة تلقائيًا بعد كل مسح.</p>
        <Link
          href={`/app/${cc.code}/details`}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-4 text-[13px] font-medium text-white ring-1 ring-white/10"
        >
          <Icon name="dots" size={16} strokeWidth={2.4} /> التفاصيل
        </Link>
      </div>

      {visited && (
        <section className="mt-6 rounded-2xl bg-white p-4 text-ink" aria-labelledby="fb-title">
          <h2 id="fb-title" className="h2 mb-3 text-center">
            كيف كانت تجربتك مع <bdi>{brand}</bdi>؟
          </h2>
          <Feedback id={cc.id} />
          {/^https?:\/\//.test(cfg.info.reviewLink) && (
            <a href={cfg.info.reviewLink} target="_blank" rel="noreferrer" className="mx-auto mt-1 flex min-h-11 w-max items-center text-xs text-info underline">
              اكتب تقييمك العام
            </a>
          )}
        </section>
      )}

      <p className="mt-8 text-center text-[11px] text-white/55">صُنعت هذه البطاقة بواسطة صِلة</p>

      <InstallPrompt serial={cc.code} device={device} installed={ws.via !== "" || !!handoff || walletFirst} brand={brand} via={handoff ? "" : via} />
    </main>
  );
}
