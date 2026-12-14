"use client";

import { useEffect, useRef, useState } from "react";
import { CURRENCY, PLAN, fmtPrice } from "@/config/plans";
import { monthsText, priceFor, REQUEST_MONTHS } from "@/lib/access";
import { requestSubscription } from "@/app/billing/actions";

const TIMES = ["أي وقت", "صباحًا (9–12)", "ظهرًا (12–4)", "مساءً (4–9)"];
/** +9665XXXXXXXX → 05XXXXXXXX for the input */
const localPhone = (p: string) => (p.startsWith("+966") ? "0" + p.slice(4) : p);

export type PendingRequest = { plan: string; months: number; phone: string; createdAt: string; status: string } | null;

/**
 * «اطلب الاشتراك»: length (a month or a year; one plan since round 20), phone and a good time to call. No payment details are shown anywhere: the platform
 * owner calls back, takes payment privately and activates the account. `focusKey` changes when the plan card's button
 * picks a length: the parent remounts the form with `key` and it scrolls into view.
 */
export function SubscribeForm({ months: monthsProp, onMonths, phone, pending, focusKey = 0 }: { months: number; onMonths?: (m: number) => void; phone: string; pending: PendingRequest; focusKey?: number }) {
  // with onMonths the parent owns the length, so the plan card's «شهري / سنوي» and this «المدة» are one choice (live
  // test 2026-12-14: «سنوي» above could sit beside «شهر واحد» here)
  const [own, setOwn] = useState(monthsProp);
  const months = onMonths ? monthsProp : own;
  const setMonths = (m: number) => (onMonths ? onMonths(m) : setOwn(m));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ error: string; field?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  // the plan card's button remounts this form (key) with a length: bring it into view
  useEffect(() => {
    if (focusKey) {
      ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      ref.current?.querySelector<HTMLInputElement>("#sub-phone")?.focus({ preventScroll: true });
    }
  }, [focusKey]);

  const total = priceFor(PLAN, months);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setErr(null);
    try {
      const r = await requestSubscription({ plan: PLAN.id, months, phone: String(fd.get("phone") ?? ""), contactTime: String(fd.get("contactTime") ?? ""), note: String(fd.get("note") ?? "") });
      if (r.ok) setDone(r.updated ? "تم تحديث طلبك. سنتواصل معك قريبًا." : "استلمنا طلبك. سنتواصل معك قريبًا على رقم جوالك لإكمال الاشتراك.");
      else setErr(r);
    } catch {
      setErr({ error: "تعذّر الإرسال. تحقق من اتصالك ثم أعد المحاولة." });
    }
    setBusy(false);
  }

  if (done)
    return (
      <div className="box" role="status" data-testid="sub-done">
        <h2 className="h2">شكرًا لك</h2>
        <p className="mt-2 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{done}</p>
        <p className="sub mt-2">بعد إتمام الاشتراك نرسل لك رمز تفعيل تُدخله هنا، أو نفعّل حسابك مباشرة.</p>
      </div>
    );

  const bad = (f: string) => (err?.field === f ? "!border-bad" : "");
  return (
    <form method="post" ref={ref} onSubmit={submit} className="box" aria-labelledby="sub-title" data-testid="sub-form" noValidate>
      <h2 id="sub-title" className="h2">اطلب الاشتراك</h2>
      <p className="sub">اختر المدة، وسنتصل بك لإكمال الاشتراك. لا تحتاج إلى أي دفع هنا.</p>
      {pending && (
        <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-[13px] leading-relaxed text-navy" data-testid="sub-pending">
          لديك طلب قيد المتابعة ({`اشتراك ${monthsText(pending.months)}`}){pending.status === "contacted" ? "، وقد تواصلنا معك بشأنه" : ""}. يمكنك تعديله من هنا.
        </p>
      )}
      <div className="mt-3 grid gap-x-3 gap-y-1 md:grid-cols-2">
        <div>
          <label className="lb" htmlFor="sub-months">المدة</label>
          <select id="sub-months" value={months} onChange={(e) => setMonths(Number(e.target.value))} className={`inp ${bad("months")}`}>
            {REQUEST_MONTHS.map((n) => <option key={n} value={n}>{monthsText(n)}</option>)}
          </select>
        </div>
        <div>
          <label className="lb" htmlFor="sub-phone">رقم الجوال للتواصل</label>
          <input id="sub-phone" name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" defaultValue={localPhone(phone)} placeholder="05XXXXXXXX" required aria-invalid={err?.field === "phone" || undefined} className={`inp en ${bad("phone")}`} />
        </div>
        <div>
          <label className="lb" htmlFor="sub-time">أنسب وقت للاتصال</label>
          <select id="sub-time" name="contactTime" defaultValue={TIMES[0]} className="inp">
            {TIMES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="lb" htmlFor="sub-note">ملاحظة (اختياري)</label>
          <textarea id="sub-note" name="note" maxLength={300} rows={2} className="inp" placeholder="مثلًا: عدد الفروع، أو سؤال عن الاشتراك" />
        </div>
      </div>
      <p className="mt-3 text-[13px] text-ink" data-testid="sub-total">
        المبلغ: <b className="en">{fmtPrice(total)}</b> {CURRENCY} لمدة {monthsText(months)}
        {months >= 12 ? " (بسعر الاشتراك السنوي)" : ""}
      </p>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err.error}</p>}
      <button className="btn btn-am mt-3 w-full sm:w-auto" disabled={busy} data-testid="sub-send">{busy ? "لحظة…" : pending ? "تحديث الطلب" : "أرسل الطلب"}</button>
    </form>
  );
}
