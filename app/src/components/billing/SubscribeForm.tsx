"use client";

import { useEffect, useRef, useState } from "react";
import { CURRENCY, PLACEHOLDER_NOTE, PLANS, PRICES_ARE_PLACEHOLDER, getPlan } from "@/config/plans";
import { monthsText, priceFor, REQUEST_MONTHS } from "@/lib/access";
import { requestSubscription } from "@/app/billing/actions";

const TIMES = ["أي وقت", "صباحًا (9–12)", "ظهرًا (12–4)", "مساءً (4–9)"];
const money = (n: number) => new Intl.NumberFormat("en-US").format(n);
/** +9665XXXXXXXX → 05XXXXXXXX for the input */
const localPhone = (p: string) => (p.startsWith("+966") ? "0" + p.slice(4) : p);

export type PendingRequest = { plan: string; months: number; phone: string; createdAt: string; status: string } | null;

/**
 * «اطلب الاشتراك»: plan, length, phone and a good time to call. No payment details are shown anywhere: the platform
 * owner calls back, takes payment privately and activates the account. `focusKey` changes when a plan card's button
 * picks a plan: the parent remounts the form with `key` and it scrolls into view.
 */
export function SubscribeForm({ plan: planProp, months: monthsProp, phone, pending, focusKey = 0 }: { plan: string; months: number; phone: string; pending: PendingRequest; focusKey?: number }) {
  const [plan, setPlan] = useState(planProp);
  const [months, setMonths] = useState(monthsProp);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ error: string; field?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  // a plan card's button remounts this form (key) with that plan: bring it into view
  useEffect(() => {
    if (focusKey) {
      ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      ref.current?.querySelector<HTMLInputElement>("#sub-phone")?.focus({ preventScroll: true });
    }
  }, [focusKey]);

  const p = getPlan(plan);
  const total = priceFor(p, months);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setErr(null);
    try {
      const r = await requestSubscription({ plan, months, phone: String(fd.get("phone") ?? ""), contactTime: String(fd.get("contactTime") ?? ""), note: String(fd.get("note") ?? "") });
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
      <p className="sub">اختر الباقة والمدة، وسنتصل بك لإكمال الاشتراك. لا تحتاج إلى أي دفع هنا.</p>
      {pending && (
        <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-[13px] leading-relaxed text-navy" data-testid="sub-pending">
          لديك طلب قيد المتابعة ({`باقة ${getPlan(pending.plan).name} · ${monthsText(pending.months)}`}){pending.status === "contacted" ? "، وقد تواصلنا معك بشأنه" : ""}. يمكنك تعديله من هنا.
        </p>
      )}
      <div className="mt-3 grid gap-x-3 gap-y-1 md:grid-cols-2">
        <div>
          <label className="lb" htmlFor="sub-plan">الباقة</label>
          <select id="sub-plan" value={plan} onChange={(e) => setPlan(e.target.value)} className={`inp ${bad("plan")}`}>
            {PLANS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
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
          <textarea id="sub-note" name="note" maxLength={300} rows={2} className="inp" placeholder="مثلًا: عدد الفروع، أو سؤال عن الباقات" />
        </div>
      </div>
      <p className="mt-3 text-[13px] text-ink" data-testid="sub-total">
        التكلفة التقديرية: <b className="en">{money(total)}</b> {CURRENCY} لمدة {monthsText(months)}
        {months >= 12 ? " (بسعر الدفع السنوي)" : ""}
        {PRICES_ARE_PLACEHOLDER && <span className="bd bd-gr ms-1.5 text-[11px]">{PLACEHOLDER_NOTE}</span>}
      </p>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err.error}</p>}
      <button className="btn btn-am mt-3 w-full sm:w-auto" disabled={busy} data-testid="sub-send">{busy ? "لحظة…" : pending ? "تحديث الطلب" : "أرسل الطلب"}</button>
    </form>
  );
}
