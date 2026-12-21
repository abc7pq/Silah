"use client";

import { TEAL_PANEL } from "@/lib/easeGradient";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PUBLIC_APP_URL, publicOrigin } from "@/lib/publicUrl";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { NotificationPreview, PhoneFrame, WalletPass, SAMPLE_SERIAL } from "@/components/WalletPass";
import type { CardType } from "@/config/cardTypes";
import {
  defaultConfig,
  EMPTY_STATE,
  errorStep,
  renderMessage,
  stampLife,
  validateConfig,
  fixTanween,
  type BuilderStep,
  type CardConfig,
  type CardState,
  type Design,
  type FormField,
  type Info,
  type Settings,
} from "@/lib/cardModel";
import { StepType } from "@/components/builder/StepType";
import { StepSettings } from "@/components/builder/StepSettings";
import { StepDesign } from "@/components/builder/StepDesign";
import { StepInfo } from "@/components/builder/StepInfo";
import { HelpModal, PreviewModal } from "@/components/builder/Modals";
import { ActivateDialog, fetchTestTx, postStatus } from "@/components/dash/CardActions";

/** Under «تفعيل» while the wipe dialog is open (cleared when the dialog closes; a refusal stays). */
const WAIT_NOTE = "بانتظار تأكيدك في النافذة: احذف العمليات التجريبية أو أبقِها، ثم «تفعيل البطاقة».";
import { Dialog } from "@/components/ui/Dialog";
import type { Ctx, LocationLite } from "@/components/builder/types";

const STEPS: { key: BuilderStep; label: string }[] = [
  // round 22: the merchant sees the card take shape first; the settings (all with template defaults) come last
  { key: "type", label: "نوع البطاقة" },
  { key: "design", label: "التصميم" },
  { key: "info", label: "المعلومات" },
  { key: "settings", label: "الإعدادات" },
];
const ORDER = STEPS.map((s) => s.key);
// browser-only reads (null/"" on the server and during hydration); React re-reads after commit, when the slot div exists
const subscribeNoop = () => () => {};
const readSlot = () => document.getElementById("subbar-slot");
const readOrigin = () => publicOrigin(); // NEXT_PUBLIC_APP_URL, else this browser (links must open on a phone)
const serverOrigin = () => PUBLIC_APP_URL;

type Toast = { kind: "warn" | "ok" | "err"; title: string; items?: string[] } | null;
type SaveState = "idle" | "saving" | "saved" | "error";

/** The fields a type change rewrites (changeType); kept per saved config so a refused change can be undone precisely. */
const typeFields = (c: CardConfig) => ({ type: c.type, labelLeft: c.design.labelLeft, labelRight: c.design.labelRight, offerText: c.design.offerText, description: c.info.description, howToEarn: c.info.howToEarn });

export function CardBuilder({
  initial,
  cardId: initialId,
  slug: initialSlug,
  status: initialStatus,
  brand,
  initialStep,
  locations = [],
  typeLocked = false,
}: {
  initial: CardConfig;
  cardId: string | null;
  slug: string | null;
  status: string;
  brand: string;
  initialStep?: BuilderStep;
  locations?: LocationLite[];
  /** a card was issued from it: the type cannot change any more */
  typeLocked?: boolean;
}) {
  const [cfg, setCfg] = useState<CardConfig>(initial);
  const [step, setStep] = useState<BuilderStep>(initialStep && ORDER.includes(initialStep) ? initialStep : initialId ? "design" : "type");
  const [cardId, setCardId] = useState(initialId);
  const [slug, setSlug] = useState(initialSlug);
  const [status, setStatus] = useState(initialStatus);
  const [variant, setVariant] = useState<"apple" | "google" | "push">("apple");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  // the server refused a type change (409 type_locked) while this builder was open: lock the type step from now on
  const [lockedByServer, setLockedByServer] = useState(false);
  // the server's Arabic reason for the last failed save, shown instead of a generic connection message (review 2026-12-19B, M7)
  const lastSaveError = useRef("");
  // the type-dependent fields as the server last stored them: put back onto the CURRENT config when the server refuses a
  // type change, so edits typed in between are kept and two quick type clicks still end on the stored type
  const savedType = useRef(typeFields(initial));
  const cfgRef = useRef(initial);
  const [submitted, setSubmitted] = useState<Set<BuilderStep>>(new Set());
  // a card opened from a template starts on «التصميم»: its type is already chosen
  const [done, setDone] = useState<Set<BuilderStep>>(new Set(initialId || (initialStep && initialStep !== "type") ? ["type"] : []));
  const [toast, setToast] = useState<Toast>(null);
  const [modal, setModal] = useState(false);
  const [help, setHelp] = useState(false);
  const [sheet, setSheet] = useState(false); // phones: live preview bottom sheet
  const [busy, setBusy] = useState(false);
  const [modalMsg, setModalMsg] = useState("");
  // activation confirm (shown when the card has test transactions): number of test transactions + dialog error
  const [ask, setAsk] = useState<{ testTx: number; error: string } | null>(null);
  // what happened to the last «تفعيل» tap, kept under the button (a toast lasts seconds; QA 2026-12-20 SIL-06)
  const [activateNote, setActivateNote] = useState<{ kind: "info" | "err"; text: string } | null>(null);
  const slot = useSyncExternalStore(subscribeNoop, readSlot, () => null);
  const origin = useSyncExternalStore(subscribeNoop, readOrigin, serverOrigin);
  const version = useRef(0);
  const saved = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => {
      if (version.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === "ok" ? 3200 : 7000);
    return () => clearTimeout(t);
  }, [toast]);

  // the same rule as the server (POST …/status) and the card list: an empty card-level «اسم النشاط» falls back to the
  // merchant's name, so it never blocks activation here while the list allows it (QA 2026-12-20 SIL-06)
  const errors = useMemo(() => validateConfig({ ...cfg, info: { ...cfg.info, companyName: cfg.info.companyName || brand } }), [cfg, brand]);
  const stepErrors = useCallback((st: BuilderStep) => Object.entries(errors).filter(([p]) => errorStep(p) === st), [errors]);
  // an existing card opens with every step that already validates marked as done (sea)
  const openedDone = useRef(false);
  // round 16: a second «متابعة» or tab click while the first draft is still being created must not create another card
  const creating = useRef(false);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!initialId || openedDone.current) return;
    openedDone.current = true;
    setDone(new Set(ORDER.filter((st) => !stepErrors(st).length)));
  }, [initialId, stepErrors]);

  const upd = useCallback((c: CardConfig) => {
    setCfg(c);
    cfgRef.current = c;
    version.current++;
  }, []);

  // ---------------------------------------------------------------- persistence
  const put = useCallback(
    (c: CardConfig, v: number, id: string) => {
      const p = chain.current.then(async () => {
        setSaveState("saving");
        try {
          const r = await fetch(`/api/cards/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: fixTanween(JSON.stringify(c)) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) {
            lastSaveError.current = j.error || "تعذّر الحفظ";
            if (j.code === "type_locked") {
              setLockedByServer(true);
              const s = savedType.current;
              const cur = cfgRef.current;
              if (cur.type !== s.type)
                upd({ ...cur, type: s.type, design: { ...cur.design, labelLeft: s.labelLeft, labelRight: s.labelRight, offerText: s.offerText }, info: { ...cur.info, description: s.description, howToEarn: s.howToEarn } });
            }
            setToast({ kind: "err", title: lastSaveError.current });
            throw new Error(lastSaveError.current);
          }
          lastSaveError.current = "";
          savedType.current = typeFields(c);
          saved.current = Math.max(saved.current, v);
          setSlug(j.slug);
          setStatus(j.status);
          setSaveState(version.current === saved.current ? "saved" : "saving");
          return true;
        } catch {
          setSaveState("error");
          return false;
        }
      });
      chain.current = p;
      return p as Promise<boolean>;
    },
    [upd],
  );

  // debounced autosave
  useEffect(() => {
    if (!cardId || version.current === saved.current) return;
    if (!cfg.name.trim()) return;
    const v = version.current;
    const t = setTimeout(() => put(cfg, v, cardId), 800);
    return () => clearTimeout(t);
  }, [cfg, cardId, put]);

  async function flush(): Promise<string | null> {
    if (!cardId) return createDraft();
    if (!cfg.name.trim()) {
      warnName();
      return null;
    }
    if (version.current !== saved.current) {
      const ok = await put(cfg, version.current, cardId);
      if (!ok) {
        setToast({ kind: "err", title: lastSaveError.current || "تعذّر حفظ البطاقة. تحقق من الاتصال وحاول مجددًا." });
        return null;
      }
    } else await chain.current;
    return cardId;
  }

  function warnName() {
    setToast({ kind: "warn", title: "أكمل الحقول المطلوبة", items: ["اسم البطاقة"] });
  }

  async function createDraft(nextStep: BuilderStep = "design"): Promise<string | null> {
    if (!cfg.name.trim()) {
      warnName();
      return null;
    }
    setSaveState("saving");
    const v = version.current;
    const r = await fetch("/api/cards", { method: "POST", headers: { "content-type": "application/json" }, body: fixTanween(JSON.stringify(cfg)) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setSaveState("error");
      setToast({ kind: "err", title: j.error || "تعذّر إنشاء المسودة" });
      return null;
    }
    saved.current = v;
    setSaveState("saved");
    setCardId(j.id);
    setSlug(j.slug);
    setStatus(j.status);
    window.history.replaceState(null, "", `/dashboard/cards/${j.id}/edit?step=${nextStep}`);
    return j.id as string;
  }

  async function goStep(next: BuilderStep) {
    if (next === step) return;
    let id = cardId;
    if (!id) {
      if (creating.current) return;
      creating.current = true;
      try {
        id = await createDraft(next);
      } finally {
        creating.current = false;
      }
      if (!id) return;
      setDone((d) => new Set(d).add("type"));
    } else window.history.replaceState(null, "", `/dashboard/cards/${id}/edit?step=${next}`);
    setStep(next);
    setToast((t) => (t && t.kind !== "ok" ? null : t));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function listFor(errs: [string, string][]) {
    return Array.from(new Set(errs.map(([, m]) => m))).slice(0, 8);
  }

  // after a refused «متابعة» / «إنهاء» focus goes to the first invalid field of the step shown, so a screen-reader user
  // lands on it and hears its error (review 2026-12-21C, A11Y-5). Two frames: the step and its error state render first.
  // Fields of StepSettings mark errors only with errCls, hence the class fallback.
  function focusFirstInvalid() {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = mainRef.current?.querySelector<HTMLElement>(
          '[aria-invalid="true"], input[class*="!border-bad"], textarea[class*="!border-bad"], select[class*="!border-bad"]',
        );
        if (!el) return;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "center" });
      }),
    );
  }

  async function next() {
    const errs = stepErrors(step);
    setSubmitted((s) => new Set(s).add(step));
    if (errs.length) {
      setToast({ kind: "warn", title: "أكمل الحقول المطلوبة قبل المتابعة", items: listFor(errs) });
      focusFirstInvalid();
      return;
    }
    setDone((d) => new Set(d).add(step));
    await goStep(ORDER[ORDER.indexOf(step) + 1]);
  }

  async function finish() {
    setSubmitted(new Set(ORDER));
    const all = Object.entries(errors);
    if (all.length) {
      const first = ORDER.find((st) => stepErrors(st).length) ?? step;
      setToast({ kind: "warn", title: "لا يمكن الإنهاء — أكمل الحقول المطلوبة", items: listFor(all) });
      setDone(new Set(ORDER.filter((st) => !stepErrors(st).length)));
      if (first !== step) await goStep(first);
      focusFirstInvalid();
      return;
    }
    const id = await flush();
    if (!id) return;
    setDone(new Set(ORDER));
    setToast({ kind: "ok", title: "تم تحديث البطاقة" });
    setModalMsg("");
    setModal(true);
  }

  async function openPreview() {
    const id = await flush();
    if (!id) return;
    setModalMsg("");
    setModal(true);
  }

  async function setCardStatus(s: "active" | "paused", wipeTest?: boolean) {
    setActivateNote(null); // the line always describes the latest tap
    if (s === "active") {
      const all = Object.entries(errors);
      if (all.length) {
        setSubmitted(new Set(ORDER));
        setToast({ kind: "warn", title: "لا يمكن تفعيل البطاقة قبل إكمال الحقول المطلوبة", items: listFor(all) });
        setModalMsg("أكمل الحقول المطلوبة أولا.");
        return;
      }
    }
    setBusy(true);
    const id = await flush();
    if (!id) return setBusy(false);
    if (s === "active" && wipeTest === undefined && status === "inactive") {
      // first activation only (resuming a paused card never offers the wipe): test-mode operations exist → ask whether to wipe them first (POST …/status { wipeTest })
      const testTx = await fetchTestTx(id);
      if (testTx === null) {
        // the count could not be read: do not activate blind (the wipe question would be skipped)
        setBusy(false);
        setActivateNote({ kind: "err", text: "تعذّر قراءة العمليات التجريبية، حاول مرة أخرى." });
        return;
      }
      if (testTx > 0) {
        setBusy(false);
        setModal(false);
        setAsk({ testTx, error: "" });
        setActivateNote({ kind: "info", text: WAIT_NOTE });
        return;
      }
    }
    const r = await postStatus(id, s, wipeTest);
    setBusy(false);
    if (!r.ok) {
      setModalMsg(r.error);
      setActivateNote({ kind: "err", text: r.error });
      if (ask) setAsk({ ...ask, error: r.error });
      else setToast({ kind: "err", title: r.error });
      return;
    }
    setAsk(null);
    setActivateNote(null);
    setStatus(s);
    setToast({ kind: "ok", title: s === "active" ? (wipeTest ? "تم تفعيل البطاقة وحذف العمليات التجريبية" : "تم تفعيل البطاقة") : "تم إيقاف البطاقة مؤقتًا" });
  }

  function changeType(t: CardType) {
    if (t === cfg.type || typeLocked || lockedByServer) return;
    const base = defaultConfig(t, cfg.name);
    upd({
      ...cfg,
      type: t,
      design: { ...cfg.design, labelLeft: base.design.labelLeft, labelRight: base.design.labelRight, offerText: "" },
      info: { ...cfg.info, description: cfg.info.description || base.info.description, howToEarn: base.info.howToEarn },
    });
  }

  const ctx: Ctx = {
    cfg,
    upd,
    setD: <K extends keyof Design>(k: K, v: Design[K]) => upd({ ...cfg, design: { ...cfg.design, [k]: v } }),
    setS: <K extends keyof Settings>(k: K, v: Settings[K]) => upd({ ...cfg, settings: { ...cfg.settings, [k]: v } }),
    setI: <K extends keyof Info>(k: K, v: Info[K]) => upd({ ...cfg, info: { ...cfg.info, [k]: v } }),
    setF: (f: FormField[]) => upd({ ...cfg, formFields: f }),
    err: (p: string) => (p === "name" || submitted.has(errorStep(p)) ? errors[p] : undefined),
    cardId,
    slug,
    origin,
    brand,
    locations,
    typeLocked: typeLocked || lockedByServer,
  };

  const d = cfg.design;
  const s = cfg.settings;
  const inf = cfg.info;
  const idx = ORDER.indexOf(step);
  const nameErr = errors.name;

  const topBar = (
    <div className="no-scrollbar flex min-h-14 flex-wrap items-center gap-2 bg-navy2 px-3 py-2 md:flex-nowrap md:overflow-x-auto md:px-[18px] md:py-2.5" data-testid="builder-bar">
      <span className="me-1 hidden w-8 shrink-0 place-items-center text-white/80 md:grid">
        <Icon name="edit" size={20} />
      </span>
      <div className="relative min-w-0 flex-1 md:flex-none md:shrink-0">
        <input
          value={cfg.name}
          onChange={(e) => upd({ ...cfg, name: e.target.value.slice(0, 80) })}
          className={`h-11 w-full rounded-md border bg-white px-3 py-2 text-sm text-ink outline-none md:h-auto md:w-[200px] ${nameErr ? "border-bad ring-2 ring-bad/40" : "border-line"}`}
          aria-label="اسم البطاقة"
          aria-invalid={!!nameErr}
          placeholder="اسم البطاقة *"
          data-testid="card-name"
        />
        <span className="pointer-events-none absolute end-2 top-1 text-[11px] text-bad">*</span>
      </div>
      <span className="shrink-0 text-[11px] md:w-[86px]" aria-live="polite" data-testid="save-state">
        {saveState === "saving" && <span className="text-slate-300">جاري الحفظ…</span>}
        {saveState === "saved" && (
          <span className="flex items-center gap-1 text-emerald-300">
            <Icon name="check" size={12} /> تم الحفظ
          </span>
        )}
        {saveState === "error" && <span className="text-red-300">تعذّر الحفظ</span>}
      </span>
      <nav className="order-last flex w-full items-center gap-1.5 md:order-none md:ms-1 md:w-auto md:flex-1" aria-label="خطوات إنشاء البطاقة">
        {/* phones: previous / «2 من 4 · الإعدادات» / next; the full stepper from md up */}
        <button type="button" disabled={idx === 0} onClick={() => goStep(ORDER[idx - 1])} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-white/15 text-white disabled:opacity-30 md:hidden" aria-label="الخطوة السابقة">
          <Icon name="chevR" size={18} />
        </button>
        {STEPS.map((t, i) => {
          const cur = t.key === step;
          const ok = done.has(t.key) && !stepErrors(t.key).length;
          const bad = submitted.has(t.key) && stepErrors(t.key).length > 0;
          return (
            <span key={t.key} className={`items-center gap-1.5 ${cur ? "flex max-md:flex-1" : "hidden md:flex"}`}>
              <button
                type="button"
                onClick={() => goStep(t.key)}
                aria-current={cur ? "step" : undefined}
                data-step={t.key}
                data-done={ok ? "1" : "0"}
                className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-4 py-2 text-[13px] transition max-md:min-h-11 max-md:w-full ${
                  cur
                    ? "border-amber bg-amber font-semibold text-navy"
                    : ok
                      ? "border-sea bg-sea text-white" // brand v2 sea (was green-700)
                      : bad
                        ? "border-red-400/70 text-red-200"
                        : "border-white/15 text-slate-400 hover:text-white"
                }`}
              >
                {ok && !cur && <Icon name="check" size={13} strokeWidth={2.4} />}
                <span className="md:hidden">
                  <bdi className="en">{i + 1}</bdi> من <bdi className="en">{STEPS.length}</bdi> ·
                </span>
                {t.label}
              </button>
              {i < STEPS.length - 1 && <span className="hidden text-slate-600 md:inline">—</span>}
            </span>
          );
        })}
        <button type="button" disabled={idx === ORDER.length - 1} onClick={next} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-white/15 text-white disabled:opacity-30 md:hidden" aria-label="الخطوة التالية">
          <Icon name="chevL" size={18} />
        </button>
      </nav>
      <button type="button" onClick={() => setHelp(true)} className="hidden shrink-0 rounded-md border border-white/15 bg-white/[.07] p-2 text-slate-300 hover:text-white md:block" title="مساعدة" aria-label="مساعدة">
        <Icon name="info" size={16} />
      </button>
      <button type="button" onClick={openPreview} className="btn btn-am shrink-0 max-md:min-h-11 max-md:px-3" data-testid="save-preview" aria-label="حفظ ومعاينة">
        <span className="max-md:hidden">حفظ ومعاينة</span>
        <span className="md:hidden"><Icon name="qr" size={18} /></span>
      </button>
      <button type="button" onClick={openPreview} className="hidden shrink-0 rounded-md border border-white/15 bg-white/[.07] p-2 text-slate-300 hover:text-white md:block" title="رمز QR والرابط" aria-label="رمز QR والرابط" data-testid="qr-reopen">
        <Icon name="qr" size={16} />
      </button>
    </div>
  );

  const sample: CardState = { ...EMPTY_STATE, stamps: Math.min(2, d.stampCount - 1), points: 1250, balance: cfg.type === "gift" ? s.giftBalance : 1218.5, totalSpend: 12450, visits: 2, rewardsAvailable: 1 };
  // stamp life preview: one sample stamp earned long ago (expires in 5 days) + one earned yesterday
  if (cfg.type === "stamp" && s.stampLifeDays > 0 && sample.stamps > 0) {
    const now = new Date(new Date().setHours(12, 0, 0, 0));
    const ago = (days: number) => new Date(now.getTime() - days * 864e5);
    sample.stampLife = stampLife(
      [
        { kind: "stamp", amount: 1, createdAt: ago(Math.max(0, s.stampLifeDays - 5)) },
        { kind: "stamp", amount: sample.stamps - 1, createdAt: ago(1) },
      ],
      cfg,
      now,
      { stamps: sample.stamps },
    );
  }
  const previewLink = slug && origin ? `${origin}/c/${slug}` : undefined;

  const previewPane = (
    <>
      <span className={`bd mb-3 ${status === "active" ? "bd-ok" : status === "paused" ? "bd-am" : "bd-gr"}`} data-testid="status-pill">
        ● {status === "active" ? "نشطة" : status === "paused" ? "موقوفة" : "تجريبية (غير مفعّلة)"}
      </span>
      <div className="flex gap-2.5">
        {variant === "push" ? (
          <PhoneFrame width={270} wallet={false} bg={TEAL_PANEL}>
            <NotificationPreview cfg={cfg} brand={inf.companyName || brand} text={renderMessage(inf.msgStamp, Math.max(1, d.stampCount - 2)) || "نص الإشعار"} />
          </PhoneFrame>
        ) : (
          <PhoneFrame width={270} variant={variant}>
            <WalletPass cfg={cfg} brand={inf.companyName || brand} variant={variant} state={sample} link={previewLink} code={variant === "google" ? SAMPLE_SERIAL : undefined} />
          </PhoneFrame>
        )}
        <div className="flex flex-col gap-2" role="tablist" aria-label="نوع المعاينة">
          {(
            [
              ["apple", "apple", "iPhone"],
              ["google", "phone", "أندرويد"],
              ["push", "bell", "إشعار"],
            ] as const
          ).map(([v, ic, t]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={variant === v}
              title={t}
              aria-label={t}
              data-variant={v}
              onClick={() => setVariant(v)}
              className={`grid h-9 w-9 max-md:h-11 max-md:w-11 place-items-center rounded-md border ${variant === v ? "border-navy bg-navy text-white" : "border-line text-mut hover:text-ink"}`}
            >
              <Icon name={ic} size={16} />
            </button>
          ))}
        </div>
      </div>
      {status === "active" ? (
        <button type="button" disabled={busy} onClick={() => setCardStatus("paused")} className="btn btn-gh mt-3.5 w-[270px]">إيقاف البطاقة مؤقتًا</button>
      ) : (
        <button type="button" disabled={busy} onClick={() => setCardStatus("active")} className="btn mt-3.5 w-[270px]" data-testid="activate">
          {busy ? "جاري التفعيل…" : status === "paused" ? "إعادة التفعيل" : "تفعيل"}
        </button>
      )}
      <p className="sub max-w-[270px] text-center">{status === "active" ? "البطاقة متاحة للإصدار بلا حد تجريبي." : status === "paused" ? "البطاقة موقوفة مؤقتًا: لا تُصدر بطاقات جديدة حتى تعيد تفعيلها." : "يمكن إصدار حتى 10 بطاقات للتجربة قبل التفعيل."}</p>
      {status !== "active" && activateNote && (
        <p className={`sub max-w-[270px] text-center ${activateNote.kind === "err" ? "text-bad" : "text-mut"}`} role={activateNote.kind === "err" ? "alert" : "status"} data-testid="activate-note">
          {activateNote.text}
        </p>
      )}
      {status !== "active" && Object.keys(errors).length > 0 && (
        // the reason stays on screen (the toast lasts seconds): what still blocks «تفعيل» (QA 2026-12-20 SIL-06)
        <p className="sub max-w-[270px] text-center text-amber-900" data-testid="activate-blocked">
          قبل التفعيل أكمل: {listFor(Object.entries(errors)).slice(0, 3).join("، ")}
          {Object.keys(errors).length > 3 ? " وغيرها" : ""}
        </p>
      )}
    </>
  );

  return (
    <>
      {slot ? createPortal(topBar, slot) : topBar}
      {toast && (
        <div className={`pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-4 ${modal ? "bottom-6" : "top-[118px]"}`}>
          <div
            role="status"
            data-testid={`toast-${toast.kind}`}
            className={`pointer-events-auto w-full max-w-[460px] rounded-xl border px-4 py-3 text-sm shadow-xl ${
              toast.kind === "ok" ? "border-ok/30 bg-ok-soft text-ok" : toast.kind === "warn" ? "border-amber/60 bg-amber-soft text-amber-900" : "border-bad/30 bg-bad-soft text-bad"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <b className="flex items-center gap-1.5">
                <Icon name={toast.kind === "ok" ? "check" : "info"} size={15} /> {toast.title}
              </b>
              <button type="button" onClick={() => setToast(null)} aria-label="إغلاق" className="opacity-60 hover:opacity-100"><Icon name="x" size={14} /></button>
            </div>
            {toast.items && toast.items.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 ps-6 text-[12.5px]">
                {toast.items.map((x) => <li key={x}>{x}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_400px]">
        <main ref={mainRef} className="min-w-0 px-4 pb-28 pt-5 md:px-[26px]">
          {step === "type" && <StepType ctx={ctx} onPick={changeType} />}
          {step === "settings" && <StepSettings ctx={ctx} />}
          {step === "design" && <StepDesign ctx={ctx} />}
          {step === "info" && <StepInfo ctx={ctx} />}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" disabled={idx === 0} onClick={() => goStep(ORDER[idx - 1])} className="btn btn-gh">رجوع</button>
            {idx < ORDER.length - 1 ? (
              <button type="button" onClick={next} className="btn" data-testid="continue">متابعة</button>
            ) : (
              <button type="button" onClick={finish} className="btn btn-am" data-testid="finish">إنهاء وحفظ</button>
            )}
            {!cardId && <span className="text-xs text-mut">تُنشأ مسودة البطاقة عند أول «متابعة».</span>}
          </div>
        </main>

        <aside className="hidden flex-col items-center border-line bg-white px-4 py-[22px] md:flex xl:sticky xl:top-0 xl:max-h-screen xl:self-start xl:overflow-y-auto xl:border-s">
          {previewPane}
        </aside>
      </div>
      {/* phones: the live preview is one tap away as a bottom sheet (it used to sit after the whole form) */}
      <button
        type="button"
        onClick={() => setSheet(true)}
        className="fixed bottom-[calc(16px+env(safe-area-inset-bottom))] start-4 z-30 flex min-h-11 items-center gap-2 rounded-full bg-navy px-4 text-sm font-semibold text-white shadow-xl md:hidden"
        data-testid="preview-sheet-open"
      >
        <Icon name="eye" size={17} /> معاينة
      </button>
      <Dialog
        open={sheet}
        onClose={() => setSheet(false)}
        label="معاينة البطاقة"
        z="z-[75]"
        overlayClassName="bg-navy/55 !place-items-end !p-0"
        className="flex max-h-[88dvh] w-full flex-col items-center overflow-y-auto rounded-t-2xl bg-white px-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-2 shadow-2xl"
        testId="preview-sheet"
      >
        <div className="mb-2 flex w-full items-center justify-between">
          <b className="text-navy">معاينة البطاقة</b>
          <button type="button" onClick={() => setSheet(false)} className="-me-2 grid h-11 w-11 place-items-center rounded-lg text-mut" aria-label="إغلاق المعاينة"><Icon name="x" size={18} /></button>
        </div>
        {previewPane}
      </Dialog>

      {modal && cardId && slug && (
        <PreviewModal
          cardId={cardId}
          slug={slug}
          origin={origin}
          status={status}
          busy={busy}
          msg={modalMsg}
          onActivate={() => setCardStatus("active")}
          onClose={() => setModal(false)}
        />
      )}
      {help && <HelpModal onClose={() => setHelp(false)} />}
      {ask && (
        <ActivateDialog name={cfg.name} testTx={ask.testTx} busy={busy} error={ask.error} onConfirm={(w) => setCardStatus("active", w)} onClose={() => { setAsk(null); setActivateNote((n) => (n?.kind === "info" ? null : n)); }} />
      )}
    </>
  );
}
