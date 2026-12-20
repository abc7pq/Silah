"use client";

// Landing modals (try a card / free first card / product tour). Split out of LandingClient and loaded on demand
// (next/dynamic) so qrcode and the tour illustrations are not part of the landing page's first JS.
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { CARD_TYPES, cardTypeInfo } from "@/config/cardTypes";
import { SAMPLE_BRAND } from "@/config/samples";
import { publicUrl } from "@/lib/publicUrl";
import { LEAD_ERRORS, saudiMobile } from "@/components/customer/lib";
import type { LandingModal } from "./events";
import { useDialog } from "./useDialog";
import { CrmIllo, LaptopIllo, PosterIllo, ScannerIllo, SignupIllo } from "./Illustrations";

/**
 * Accessible modal (L2): focus moves in (`initial` selector or the close button), Tab stays inside, Esc and the
 * backdrop close it, the page behind does not scroll, and focus returns to the button that opened it.
 */
function Modal({ onClose, children, title, wide = false, initial }: { onClose: () => void; children: React.ReactNode; title: string; wide?: boolean; initial?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(box, true, onClose, { initial });
  return (
    <div className="lp-modal fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-navy/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`lp-modal-box relative w-full rounded-[28px] bg-white p-6 shadow-2xl md:p-7 ${wide ? "max-w-[560px]" : "max-w-[420px]"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-[20px] font-bold text-navy">{title}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="lp-btn grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink hover:bg-line">
            <Icon name="x" size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** "بطاقة الأختام" stays as is; "الكوبون" becomes "بطاقة الكوبون" (no doubled "بطاقة بطاقة"). */
const cardNoun = (name: string) => (name.startsWith("بطاقة") ? name : `بطاقة ${name}`);

function TryModal({ type, onClose }: { type: string; onClose: () => void }) {
  const t = cardTypeInfo(type);
  const href = `/c/demo-${t.id}`;
  const [qr, setQr] = useState<string | null>(null);
  // On a phone (coarse pointer) the visitor can't scan a QR shown on the same screen: lead with «ثبّت البطاقة»
  // and offer the QR second, for another device (L11). This module only renders on the client (ssr: false).
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    let alive = true;
    // qrcode (~26 KB) is only needed once a visitor opens this modal, so it is loaded on demand.
    // The QR must hold a URL a phone can open: NEXT_PUBLIC_APP_URL in production, never "localhost".
    import("qrcode")
      .then((m) => m.default.toDataURL(publicUrl(href), { margin: 1, width: 440, color: { dark: "#0E3B43", light: "#FFFFFF" } }))
      .then((u) => alive && setQr(u))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [href]);
  return (
    <Modal onClose={onClose} title={`جرّب ${t.showcaseName}`}>
      <p className="text-[14px] leading-7 text-mut">
        {touch
          ? <>ثبّت بطاقة تجريبية من «{SAMPLE_BRAND[t.id]}» على جوالك وجرّبها كما سيجرّبها عميلك.</>
          : <>امسح الرمز بكاميرا جوالك لتثبيت بطاقة تجريبية من «{SAMPLE_BRAND[t.id]}» وجرّبها كما سيجرّبها عميلك.</>}
      </p>
      <div className={`flex flex-col ${touch ? "flex-col-reverse" : ""}`}>
        <div>
          <div className="mx-auto mt-4 grid h-[220px] w-[220px] place-items-center rounded-[20px] border border-line bg-white p-3 shadow-sm">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`رمز QR ل${cardNoun(t.showcaseName)} التجريبية`} width={196} height={196} className="h-[196px] w-[196px]" />
            ) : (
              <span className="h-[196px] w-[196px] animate-pulse rounded-xl bg-canvas" />
            )}
          </div>
        </div>
        <div>
          <div className={`flex items-center gap-3 text-[12px] text-mut ${touch ? "mt-5" : "my-4"}`}>
            <span className="h-px flex-1 bg-line" />
            {touch ? "أو امسح الرمز من جهاز آخر" : "أو على هذا الجهاز"}
            <span className="h-px flex-1 bg-line" />
          </div>
        </div>
        <Link href={href} className={`lp-btn flex w-full items-center justify-center gap-2 rounded-full bg-navy py-3.5 text-[15px] font-semibold text-white hover:bg-black ${touch ? "mt-4" : ""}`}>
          <Icon name="wallet" size={18} /> ثبّت البطاقة
        </Link>
      </div>
      <p className="mt-3 text-center text-[12px] text-mut">بطاقة تجريبية للعرض فقط.</p>
    </Modal>
  );
}

type LeadField = "name" | "phone";

/** The free-first-card request, or (contact) a plain call-back request from the «تواصل معنا» block. Same lead row. */
function LeadModal({ onClose, contact = false }: { onClose: () => void; contact?: boolean }) {
  // focus the first field only with a mouse/trackpad: on a phone it would pop the keyboard over the form
  const [desktop] = useState(() => window.matchMedia("(pointer: fine)").matches);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // per-field Arabic errors (the browser's own English "Please fill out this field" is switched off with noValidate)
  const [fieldErr, setFieldErr] = useState<Partial<Record<LeadField, string>>>({});
  const clearField = (k: LeadField) => setFieldErr((o) => (o[k] ? { ...o, [k]: undefined } : o));
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const errs: Partial<Record<LeadField, string>> = {};
    if (String(fd.name ?? "").trim().length < 2) errs.name = LEAD_ERRORS.name;
    if (!saudiMobile(String(fd.phone ?? ""))) errs.phone = LEAD_ERRORS.phone;
    setFieldErr(errs);
    setErr("");
    const first = (["name", "phone"] as LeadField[]).find((k) => errs[k]);
    if (first) {
      form.querySelector<HTMLInputElement>(`#ld-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fd) });
      if (r.ok) setDone(true);
      else {
        const j = (await r.json().catch(() => ({}))) as { error?: string; field?: LeadField };
        if (j.field === "name" || j.field === "phone") setFieldErr({ [j.field]: j.error || LEAD_ERRORS[j.field] });
        else setErr(j.error || "تعذّر الإرسال، حاول مرة أخرى");
      }
    } catch {
      setErr("تعذّر الاتصال، حاول مرة أخرى");
    }
    setBusy(false);
  }
  const fieldMsg = (k: LeadField) =>
    fieldErr[k] ? (
      <p id={`ld-${k}-err`} role="alert" className="mt-1 text-[12.5px] leading-5 text-bad">
        {fieldErr[k]}
      </p>
    ) : null;
  return (
    <Modal onClose={onClose} title={contact ? "نتصل بك" : "بطاقتك الأولى علينا"} initial={desktop ? "#ld-name" : undefined}>
      {done ? (
        <div className="py-8 text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-ok-soft text-ok">
            <Icon name="check" size={28} />
          </div>
          <b className="text-navy">وصلنا طلبك!</b>
          <p className="sub">{contact ? "سيتصل بك فريق صِلة قريبًا." : "سيتواصل معك فريق صِلة لتجهيز بطاقتك بهوية متجرك."}</p>
        </div>
      ) : (
        <form method="post" onSubmit={submit} noValidate>
          <p className="text-[14px] leading-7 text-mut">
            {contact ? "اترك اسمك ورقم جوالك ويتصل بك فريق صِلة للإجابة عن أسئلتك." : "اترك بياناتك ويصمم لك خبراؤنا بطاقة الولاء الأولى بهوية متجرك، مجانًا."}
          </p>
          <label className="lb" htmlFor="ld-name">الاسم *</label>
          <input
            id="ld-name"
            name="name"
            maxLength={60}
            className={`inp ${fieldErr.name ? "!border-bad" : ""}`}
            placeholder="اسمك"
            autoComplete="name"
            aria-invalid={!!fieldErr.name || undefined}
            aria-describedby={fieldErr.name ? "ld-name-err" : undefined}
            onChange={() => clearField("name")}
          />
          {fieldMsg("name")}
          <label className="lb" htmlFor="ld-phone">رقم الجوال *</label>
          <input
            id="ld-phone"
            name="phone"
            type="tel"
            maxLength={16}
            inputMode="tel"
            className={`inp en text-end ${fieldErr.phone ? "!border-bad" : ""}`}
            placeholder="05x xxx xxxx"
            autoComplete="tel"
            aria-invalid={!!fieldErr.phone || undefined}
            aria-describedby={fieldErr.phone ? "ld-phone-err" : undefined}
            onChange={() => clearField("phone")}
          />
          {fieldMsg("phone")}
          <label className="lb" htmlFor="ld-biz">اسم النشاط</label>
          <input id="ld-biz" name="business" maxLength={80} className="inp" placeholder="مثال: قهوة الرُّكن" />
          <div className={`grid gap-3 ${contact ? "" : "grid-cols-2"}`}>
            <div>
              <label className="lb" htmlFor="ld-city">المدينة</label>
              <input id="ld-city" name="city" maxLength={40} className="inp" placeholder="جدة" />
            </div>
            <div hidden={contact}>
              <label className="lb" htmlFor="ld-type">نوع البطاقة</label>
              <select id="ld-type" name="cardType" className="inp" defaultValue="stamp" disabled={contact}>
                {CARD_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.showcaseName}</option>
                ))}
              </select>
            </div>
          </div>
          {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
          <button disabled={busy} className="lp-btn mt-5 w-full rounded-full bg-amber py-3.5 text-[15px] font-bold text-navy hover:bg-amber-300 disabled:opacity-60">
            {busy ? "جاري الإرسال…" : "أرسل الطلب"}
          </button>
          {/* PDPL notice at the point of collection (L6) */}
          <p className="mt-3 text-center text-[12px] leading-5 text-mut">
            نستخدم بياناتك للتواصل معك بخصوص طلبك فقط.{" "}
            <Link href="/privacy" target="_blank" rel="noopener" className="text-info underline underline-offset-2">سياسة الخصوصية</Link>
          </p>
        </form>
      )}
    </Modal>
  );
}

const VIDEO_FRAMES: [string, React.ReactNode][] = [
  ["أنشئ بطاقتك من لوحة التحكم", <LaptopIllo key="l" />],
  ["اطبع رمز QR وضعه عند الكاشير", <PosterIllo key="p" />],
  ["يسجّل العميل في أقل من 30 ثانية", <SignupIllo key="s" />],
  ["يمسح الموظف البطاقة ويضيف الأختام", <ScannerIllo key="sc" />],
  ["تابع عملاءك ونتائجك من مكان واحد", <CrmIllo key="c" />],
];

function VideoModal({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  // starts paused for people who asked for less motion; the controls below name every step (QA 2026-12-20 SIL-11)
  const [paused, setPaused] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const n = VIDEO_FRAMES.length;
  useEffect(() => {
    if (paused) return;
    const id = window.setTimeout(() => setI((i + 1) % n), 3200);
    return () => window.clearTimeout(id);
  }, [i, paused, n]);
  return (
    <Modal onClose={onClose} title="جولة سريعة في صِلة" wide>
      <div className="flex gap-1.5" aria-hidden="true">
        {VIDEO_FRAMES.map((_, k) => (
          <span key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <span key={`${k}-${i}-${paused}`} className={`block h-full bg-navy ${k < i ? "w-full" : k === i ? (paused ? "w-full" : "lp-prog") : "w-0"}`} />
          </span>
        ))}
      </div>
      <div className="relative mt-4 grid h-[340px] overflow-hidden rounded-[20px] bg-mint-50">
        {VIDEO_FRAMES.map(([cap, node], k) => (
          <div key={cap} className={`lp-face [grid-area:1/1] flex items-center justify-center p-3 ${k === i ? "visible opacity-100" : "invisible opacity-0"}`}>
            <div className="w-full origin-center scale-[.92]">{node}</div>
          </div>
        ))}
      </div>
      {/* announced only while paused: an auto-advancing caption would talk every 3 seconds */}
      <p className="mt-4 text-center text-[16px] font-semibold text-navy" aria-live={paused ? "polite" : "off"}>
        <span className="en mx-2 inline-block px-1 text-mut" dir="ltr">{i + 1} / {n}</span>
        {VIDEO_FRAMES[i][0]}
      </p>
      <div className="mt-3 flex items-center justify-center gap-2" data-testid="tour-controls">
        <button type="button" onClick={() => setI((i - 1 + n) % n)} aria-label="الخطوة السابقة" className="lp-btn grid h-11 w-11 place-items-center rounded-full bg-canvas text-ink hover:bg-line">
          <Icon name="prev" size={16} />
        </button>
        <button type="button" onClick={() => setPaused((p) => !p)} className="lp-btn min-h-11 rounded-full bg-canvas px-4 text-[14px] font-semibold text-navy hover:bg-line">
          {paused ? "تشغيل" : "إيقاف مؤقت"}
        </button>
        <button type="button" onClick={() => setI((i + 1) % n)} aria-label="الخطوة التالية" className="lp-btn grid h-11 w-11 place-items-center rounded-full bg-canvas text-ink hover:bg-line">
          <Icon name="next" size={16} />
        </button>
      </div>
      <div className="mt-4 flex justify-center">
        <Link href="/signup" className="lp-btn rounded-full bg-amber px-8 py-3 text-[15px] font-bold text-navy hover:bg-amber-300">ابدأ مجانًا</Link>
      </div>
    </Modal>
  );
}

/** Renders the requested modal. */
export default function LandingModalHost({ m, onClose }: { m: { kind: LandingModal; arg?: string }; onClose: () => void }) {
  if (m.kind === "try") return <TryModal type={m.arg || "stamp"} onClose={onClose} />;
  if (m.kind === "lead") return <LeadModal onClose={onClose} contact={m.arg === "contact"} />;
  return <VideoModal onClose={onClose} />;
}
