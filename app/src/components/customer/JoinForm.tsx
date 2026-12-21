"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { FormField } from "@/lib/cardModel";
import { Icon } from "@/components/Icon";
import { enablePush, pushSupported } from "./AppClient";
import { checkDmy, COUNTRIES, countryForDial, DATE_ERRORS, fieldKind, latinDigits, type Device, type FieldKind } from "./lib";

/** How long the join waits for the browser's notification answer before opening the card anyway. */
const PUSH_WAIT_MS = 8000;

export type JoinFormProps = {
  slug: string;
  fields: FormField[];
  device: Device;
  wallet: "apple" | "google" | "pwa";
  privacyRequired: boolean;
  consentText: string;
  /** the fixed line under the consent box: offers are part of issuing the card, and how to stop them */
  offersText: string;
  defaultDial: string;
  utm: { source: string; medium: string; campaign: string };
  refCode: string;
  blocked: string | null; // explicit reason the card can't be issued right now
  accent: string;
};

const ERR_ID = "join-err";
// one message per invalid field, under that field (QA 2026-12-08: one error at a time, far from its field, moved the button)
const fieldErrId = (key: string) => `err-${key}`;
const TERMS_ERR_ID = "err-terms";

const BUTTON: Record<JoinFormProps["wallet"], { label: string; note: string }> = {
  apple: {
    label: "إضافة إلى Apple Wallet",
    note: "بعد الإصدار تُفتح Apple Wallet مباشرة لإضافة البطاقة بلمسة، وتتحدّث تلقائيًا بعد كل زيارة.",
  },
  google: {
    label: "إضافة إلى Google Wallet",
    note: "بعد الإصدار يُفتح Google Wallet مباشرة لحفظ البطاقة بلمسة، وتتحدّث تلقائيًا بعد كل زيارة.",
  },
  // the tap issues the card and opens it (nothing is installed here)
  pwa: { label: "احصل على بطاقتي", note: "" },
};

// 16px text: iOS Safari zooms the page into any field under 16px on focus
function inputCls(filled: boolean, bad: boolean, pad = "px-3.5") {
  return `min-w-0 rounded-xl border-[1.5px] bg-white ${pad} py-3 text-[16px] text-ink outline-none transition placeholder:text-slate-400 focus:ring-2 focus:ring-amber/25 ${
    bad ? "border-bad" : filled ? "border-amber" : "border-line focus:border-slate-400"
  }`;
}

function DateSegments({ id, value, onChange, bad, label, describedBy, birthday }: { id: string; value: string; onChange: (v: string) => void; bad: boolean; label: string; describedBy?: string; birthday?: boolean }) {
  const [d, m, y] = (value || "//").split("/");
  const refs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const parts = [d ?? "", m ?? "", y ?? ""];
  const set = (i: number, raw: string) => {
    const max = i === 2 ? 4 : 2;
    const v = latinDigits(raw).replace(/\D/g, "").slice(0, max);
    const next = [...parts];
    next[i] = v;
    onChange(next.some(Boolean) ? next.join("/") : "");
    if (v.length === max && i < 2) refs[i + 1].current?.focus();
  };
  const seg = (i: number, ph: string, w: string, aria: string) => (
    <input
      ref={refs[i]}
      id={i === 0 ? id : undefined}
      inputMode="numeric"
      // numeric keypad on iOS (pattern) and Android (inputMode); birthday parts autofill from the contact card
      pattern="[0-9]*"
      enterKeyHint={i < 2 ? "next" : "done"}
      autoComplete={birthday ? (["bday-day", "bday-month", "bday-year"] as const)[i] : "off"}
      aria-label={`${label} — ${aria}`}
      aria-invalid={bad || undefined}
      aria-describedby={bad ? describedBy : undefined}
      placeholder={ph}
      value={parts[i]}
      onChange={(e) => set(i, e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Backspace" && !parts[i] && i > 0) refs[i - 1].current?.focus();
      }}
      className={`${inputCls(!!parts[i], bad, "px-1")} en text-center ${w}`}
    />
  );
  return (
    <div dir="ltr" className="flex items-center gap-1.5">
      {/* Arabic hints (live test 2026-12-14: «dd / mm / yyyy» on an Arabic page) */}
      {seg(0, "يوم", "w-[64px]", "اليوم")}
      <span className="text-slate-400">/</span>
      {seg(1, "شهر", "w-[64px]", "الشهر")}
      <span className="text-slate-400">/</span>
      {seg(2, "سنة", "w-[92px]", "السنة")}
    </div>
  );
}

async function resizePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const s = Math.min(1, 320 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One random key per join attempt, kept in this tab until the join succeeds: when the answer is lost (weak network)
 *  and «انضم» is pressed again, the server recognises the retry and answers the same card (review 2026-12-19, M7). */
function joinKeyFor(slug: string): string {
  const k = `silah-join:${slug}`;
  try {
    const kept = sessionStorage.getItem(k);
    if (kept && /^[A-Za-z0-9_-]{22,64}$/.test(kept)) return kept;
  } catch {}
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
  try {
    sessionStorage.setItem(k, key);
  } catch {}
  return key;
}
function forgetJoinKey(slug: string) {
  try {
    sessionStorage.removeItem(`silah-join:${slug}`);
  } catch {}
}

export function JoinForm(p: JoinFormProps) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [dial, setDial] = useState(countryForDial(p.defaultDial).dial);
  // PDPL: consent is given actively, so the one consent box starts unticked and blocks submit until ticked
  const [terms, setTerms] = useState(false);
  const [termsBad, setTermsBad] = useState(false);
  const termsRef = useRef<HTMLInputElement>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // the button is enabled only once hydrated: before that a tap did a native POST of the phone number to /join/<slug>
  // and the page came back empty with the input lost (review 2026-12-21, PH-6)
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  // same phone already has this card AND this device opened it before: offer to open it (see /api/issue)
  const [found, setFound] = useState<{ serial: string; restored: boolean } | null>(null);
  const country = countryForDial(dial);
  const btn = BUTTON[p.wallet];

  const set = (k: string, v: string) => {
    setVals((o) => ({ ...o, [k]: v }));
    if (found) setFound(null);
    if (errs[k])
      setErrs((o) => {
        const n = { ...o };
        delete n[k];
        return n;
      });
  };

  /** Every invalid field at once: key → message. */
  function validate(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const f of p.fields) {
      const m = fieldError(f);
      if (m) out[f.key] = m;
    }
    return out;
  }

  function fieldError(f: FormField): string | null {
    const kind = fieldKind(f);
    const v = (vals[f.key] ?? "").trim();
    if ((f.required || f.locked || kind === "phone") && !v) return `أكمل حقل «${f.label}»`;
    if (!v) return null;
    if (kind === "phone") {
      const n = v.replace(/\D/g, "").replace(/^0+/, "");
      // Saudi numbers: the same rule as the lead form and the server (9 digits starting with 5; QA 2026-12-08 M4)
      if (country.iso === "SA" && !/^5\d{8}$/.test(n.replace(/^966/, ""))) return "رقم الجوال غير صحيح: 9 أرقام تبدأ بـ 5، مثل 5X XXX XXXX";
      if (n.length < 7 || n.length > 12) return `رقم الجوال غير صحيح (${country.name}: ${country.len} أرقام عادة)`;
    }
    if (kind === "email" && !/^\S+@\S+\.\S+$/.test(v)) return "البريد الإلكتروني غير صحيح";
    if (kind === "url" && !/^https?:\/\/\S+\.\S+/.test(v)) return `«${f.label}» يجب أن يبدأ بـ https://`;
    if (kind === "number" && !Number.isFinite(Number(v))) return `«${f.label}» يجب أن يكون رقمًا`;
    if (kind === "dob" || kind === "date") {
      const r = checkDmy(v, { noFuture: kind === "dob" });
      if (!r.ok) {
        if (r.reason === "incomplete") return `أكمل «${f.label}» بصيغة يوم/شهر/سنة (مثال 07/03/1995)`;
        return DATE_ERRORS[r.reason];
      }
    }
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (p.blocked) return setErr(p.blocked);
    setErr("");
    const invalid = validate();
    setErrs(invalid);
    const noTerms = p.privacyRequired && !terms;
    setTermsBad(noTerms);
    const first = p.fields.find((f) => invalid[f.key]);
    if (first || noTerms) {
      if (first) document.getElementById(`f-${first.key}`)?.focus();
      else termsRef.current?.focus();
      return;
    }
    setBusy(true);
    const joinKey = joinKeyFor(p.slug);
    // a stalled mobile connection used to leave the button on «لحظة…» for ever (review 2026-12-21, PH-4): 20 s, then
    // the customer can tap again (the join key makes the retry answer the same card)
    let timedOut = false;
    const r = await fetch(`/api/issue/${p.slug}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fields: vals, dial, privacy: terms, utm: p.utm, ref: p.refCode, device: p.device, joinKey }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
    }).catch((e: unknown) => {
      timedOut = e instanceof Error && e.name === "TimeoutError";
      return null;
    });
    const j = r ? await r.json().catch(() => ({})) : timedOut ? { error: "تأخّر الاتصال. تحقق من الشبكة وأعد المحاولة." } : {};
    if (r?.ok && j.serial) {
      forgetJoinKey(p.slug);
      if (j.existing) {
        setFound({ serial: j.serial, restored: !!j.restored });
        setBusy(false);
      } else {
        // merchant measurement (consent given on this page): the sign-up counts here, where the URL is public
        (window as Window & { __silahSignup?: () => void }).__silahSignup?.();
        // round 17: no «تفعيل الإشعارات؟» screen. A wallet card (Apple / Google) gets updates with no prompt; a web card
        // asks the browser right away, still inside this tap (browsers only show the prompt after a user action). If the
        // browser refuses or cannot, the card page offers «تفعيل الإشعارات» again.
        // Wait at most PUSH_WAIT_MS: desktop Chrome shows the request as a small bubble, and a customer who ignores it
        // left the join stuck on «لحظة…» (live test 2026-12-12). The request keeps running after the card opens (client
        // navigation), so a later «السماح» still subscribes.
        if (p.wallet === "pwa" && pushSupported() && Notification.permission === "default")
          await Promise.race([enablePush(j.serial), new Promise((r) => setTimeout(r, PUSH_WAIT_MS))]);
        router.push(`/app/${j.serial}?new=1${p.wallet === "pwa" ? "" : `&via=${p.wallet}`}`);
      }
    } else {
      setErr(j.error || "تعذّر الاتصال بالخادم، حاول مرة أخرى");
      setBusy(false);
    }
  }

  const renderField = (f: FormField, idx: number) => {
    const kind: FieldKind = fieldKind(f);
    const v = vals[f.key] ?? "";
    const fieldErr = errs[f.key];
    const isBad = !!fieldErr;
    const errId = fieldErrId(f.key);
    const id = `f-${f.key}`;
    const req = f.required || f.locked || kind === "phone";
    const label = (
      <label htmlFor={id} className={`mb-1.5 block text-[13px] font-medium text-ink ${idx ? "mt-4" : ""}`}>
        {f.label} {req ? <span className="text-bad">*</span> : <span className="text-xs font-normal text-mut">(اختياري)</span>}
      </label>
    );
    let input: React.ReactNode;
    switch (kind) {
      case "phone":
        input = (
          <div dir="ltr" className="flex gap-2">
            <div className="relative">
              <select
                aria-label="رمز الدولة"
                value={dial}
                onChange={(e) => setDial(e.target.value)}
                className={`${inputCls(true, false, "pe-7 ps-3")} en w-[112px] appearance-none`}
              >
                {COUNTRIES.map((c) => (
                  <option key={c.iso} value={c.dial}>
                    {c.flag} {c.dial}
                  </option>
                ))}
              </select>
              <Icon name="chev" size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>
            <input
              id={id}
              aria-invalid={isBad || undefined}
              aria-describedby={isBad ? errId : undefined}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="next"
              placeholder={country.iso === "SA" ? "5X XXX XXXX" : "X".repeat(country.len)}
              value={v}
              onChange={(e) => {
                // autofill (autocomplete=tel) and pasted numbers may carry the country code: move it to the picker
                const raw = latinDigits(e.target.value).trim();
                const intl = /^(\+|00)/.test(raw) ? raw.replace(/^00/, "+").replace(/[^\d+]/g, "") : "";
                const c = intl ? [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((x) => intl.startsWith(x.dial)) : undefined;
                if (c) {
                  setDial(c.dial);
                  set(f.key, intl.slice(c.dial.length).replace(/^0+/, "").slice(0, 16));
                } else set(f.key, raw.replace(/[^\d\s]/g, "").slice(0, 16));
              }}
              className={`${inputCls(!!v, isBad)} en flex-1`}
            />
          </div>
        );
        break;
      case "dob":
      case "date":
        input = <DateSegments id={id} value={v} onChange={(x) => set(f.key, x)} bad={isBad} label={f.label} describedBy={errId} birthday={kind === "dob"} />;
        break;
      case "photo":
        input = (
          <label htmlFor={id} className={`${inputCls(!!v, isBad)} flex w-full cursor-pointer items-center gap-3`}>
            {v ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v} alt="" className="h-11 w-11 rounded-lg object-cover" />
            ) : (
              <span className="grid h-11 w-11 place-items-center rounded-lg bg-canvas text-mut">
                <Icon name="cam" size={20} />
              </span>
            )}
            <span className="text-sm text-mut">{v ? "تغيير الصورة" : "اختر صورة"}</span>
            <input
              id={id}
              // the error is tied to the file input like every other field (review 2026-12-21C, A11Y-7)
              aria-invalid={isBad || undefined}
              aria-describedby={isBad ? errId : undefined}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 8_000_000) return setErrs((o) => ({ ...o, [f.key]: "حجم الصورة كبير جدًا (الحد 8 ميجابايت)" }));
                set(f.key, await resizePhoto(file).catch(() => ""));
              }}
            />
          </label>
        );
        break;
      default: {
        const type = kind === "email" ? "email" : kind === "url" ? "url" : "text";
        const auto =
          kind === "name" ? "name" : kind === "first" ? "given-name" : kind === "last" ? "family-name" : kind === "email" ? "email" : kind === "url" ? "url" : "off";
        const ph = kind === "email" ? "name@example.com" : kind === "url" ? "https://" : kind === "number" ? "0" : "";
        input = (
          <input
            id={id}
            aria-invalid={isBad || undefined}
            aria-describedby={isBad ? errId : undefined}
            type={type}
            inputMode={kind === "number" ? "decimal" : kind === "email" ? "email" : kind === "url" ? "url" : undefined}
            autoComplete={auto}
            enterKeyHint="next"
            {...(kind === "email" || kind === "url" ? { autoCapitalize: "off", autoCorrect: "off", spellCheck: false } : {})}
            placeholder={ph}
            value={v}
            onChange={(e) => set(f.key, kind === "number" ? latinDigits(e.target.value) : e.target.value)}
            className={`${inputCls(!!v, isBad)} w-full ${kind === "email" || kind === "url" || kind === "number" ? "en text-end" : ""}`}
          />
        );
      }
    }
    return (
      <div key={f.key}>
        {label}
        {input}
        {fieldErr && (
          // the photo's size error appears on choosing a file, with no focus move: announce it (A11Y-7)
          <p id={errId} data-field-error={f.key} role={kind === "photo" ? "alert" : undefined} className="mt-1.5 text-[12.5px] leading-5 text-bad">
            {fieldErr}
          </p>
        )}
      </div>
    );
  };

  return (
    <form method="post" onSubmit={submit} noValidate>
      {p.fields.map(renderField)}

      <div role="alert" aria-live="assertive">
        {err && (
          <p id={ERR_ID} className="mt-4 rounded-xl bg-bad-soft px-3 py-2.5 text-sm leading-6 text-bad">
            {err}
          </p>
        )}
        {found && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-3 py-3 text-sm leading-6 text-emerald-900 ring-1 ring-emerald-200" data-existing-card>
            <p>
              {found.restored
                ? "رقم الجوال هذا مسجّل في هذه البطاقة، وكنت قد أزلتها من جوالك. أعدنا تفعيلها برصيدها المحفوظ."
                : "رقم الجوال هذا مسجّل مسبقًا في هذه البطاقة، ولا يمكن إصدار بطاقة ثانية به. بطاقتك محفوظة برصيدها الحالي."}
            </p>
            <a
              href={`/app/${found.serial}?${found.restored ? "restored" : "existing"}=1`}
              className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-[14px] font-semibold text-white"
            >
              فتح بطاقتي
            </a>
          </div>
        )}
      </div>

      {/* consent sits ABOVE the button: the customer ticks before issuing (the full texts open from the footer links).
          Since 2026-12-20 (owner) there is no separate marketing box: issuing the card includes the offers, said in one
          fixed line, and the customer can stop them from the card page. */}
      <div className="mt-5 space-y-2.5 border-t border-line pt-4">
          {p.privacyRequired && (
            <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl text-[12.5px] leading-5 text-ink ${termsBad ? "-mx-2 bg-bad-soft px-2 py-1.5 text-bad" : ""}`}>
              <input
                ref={termsRef}
                type="checkbox"
                checked={terms}
                required
                aria-invalid={termsBad || undefined}
                aria-describedby={termsBad ? TERMS_ERR_ID : undefined}
                onChange={(e) => {
                  setTerms(e.target.checked);
                  if (e.target.checked) setTermsBad(false);
                }}
                className="mt-0.5 h-5 w-5 shrink-0 accent-amber"
              />
              <span>
                {p.consentText} <span className="text-bad">*</span>
                {termsBad && (
                  <span id={TERMS_ERR_ID} className="mt-1 block font-medium">
                    يجب الموافقة على الشروط وسياسة الخصوصية لإصدار البطاقة.
                  </span>
                )}
              </span>
            </label>
          )}
          <p className="text-[12px] leading-5 text-mut" data-testid="offers-included">{p.offersText}</p>
        </div>

      <button
        type="submit"
        disabled={busy || !ready}
        aria-busy={busy}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-black px-4 py-3.5 text-[15px] font-semibold text-white shadow-md transition active:scale-[.99] disabled:opacity-60"
        style={p.wallet === "pwa" ? { background: p.accent } : undefined}
      >
        <Icon name={p.wallet === "pwa" ? "phone" : "wallet"} size={18} />
        {busy || !ready ? "لحظة…" : btn.label}
      </button>
      {btn.note && <p className="mt-2 text-center text-[11.5px] leading-5 text-mut">{btn.note}</p>}
    </form>
  );
}
