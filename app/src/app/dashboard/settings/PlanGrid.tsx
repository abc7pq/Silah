"use client";

import { useState } from "react";
import { CURRENCY, PLAN, PLAN_INCLUDES, fmtPrice, yearlyPerMonth, yearlySaving, type PlanId } from "@/config/plans";
import { SubscribeForm, type PendingRequest } from "@/components/billing/SubscribeForm";
import { CodeForm } from "@/components/billing/CodeForm";

export type Period = "monthly" | "yearly";

function Tick() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0 text-ok">
      <circle cx="8" cy="8" r="6.6" strokeWidth="1.3" />
      <path d="M5.3 8.3l1.8 1.8 3.7-3.9" />
    </svg>
  );
}

/**
 * The one plan (round 20) with a monthly / yearly switch: the price, what it includes, and «اطلب الاشتراك». There is no
 * online payment: the request form below it reaches the platform owner, who calls back and activates the account with
 * a code (the form next to it) or from /admin. `current` stays in the signature for the settings page (always "full").
 */
export function PlanGrid({ current, trialActive, period: initial, phone, pending }: { current: PlanId; trialActive: boolean; period: Period; phone: string; pending: PendingRequest }) {
  void current;
  const [period, setPeriod] = useState<Period>(initial);
  const [pick, setPick] = useState<{ months: number; key: number }>({ months: pending?.months ?? (initial === "yearly" ? 12 : 1), key: 0 });
  const yearly = period === "yearly";
  const saving = yearlySaving();
  const p = PLAN;
  return (
    <section aria-labelledby="plans-title" className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="plans-title" className="h2">الاشتراك</h2>
        <div className="inline-flex rounded-full border border-line bg-white p-1 text-sm" role="radiogroup" aria-label="مدة الدفع">
          {(
            [
              ["monthly", "شهري"],
              ["yearly", "سنوي"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={period === k}
              onClick={() => {
                setPeriod(k);
                setPick((x) => ({ months: k === "yearly" ? 12 : 1, key: x.key }));
              }}
              className={`min-h-9 rounded-full px-4 max-md:min-h-11 ${period === k ? "bg-navy font-semibold text-white" : "text-mut"}`}
              data-testid={`period-${k}`}
            >
              {l}
              {k === "yearly" && <span className={`ms-1.5 text-[11px] ${period === k ? "text-amber" : "text-ok"}`}>وفّر <bdi className="en" dir="ltr">{saving}%</bdi></span>}
            </button>
          ))}
        </div>
      </div>
      {trialActive && (
        <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-[13px] leading-relaxed text-ink" data-testid="trial-note">
          أنت في التجربة المجانية وكل المزايا متاحة لك. لتستمر بعد انتهائها اطلب الاشتراك الشهري أو السنوي، وسنتواصل معك. إن اشتركت قبل نهاية التجربة تُضاف أيامها المتبقية إلى اشتراكك.
        </p>
      )}
      <div className="box flex flex-col border-navy ring-2 ring-navy/15" data-testid="plan-full">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="h2 text-lg leading-[1.6]">{p.name}</h3>
          <span className="bd bd-am" data-testid="plan-current">{trialActive ? "خلال التجربة" : "باقتك"}</span>
        </div>
        <p className="sub">{p.tagline}</p>
        <div className="my-3">
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="kv en" data-testid="price-full">{fmtPrice(yearly ? p.priceYearly : p.priceMonthly)}</span>
            <span className="text-sm text-ink">{CURRENCY} {yearly ? "سنويًا" : "شهريًا"}</span>
          </div>
          <div className="kl mt-0.5">
            {yearly ? (
              <>أي <bdi className="en">{fmtPrice(yearlyPerMonth())}</bdi> {CURRENCY} في الشهر، تُدفع مرة واحدة في السنة</>
            ) : (
              <>أو <bdi className="en">{fmtPrice(p.priceYearly)}</bdi> {CURRENCY} سنويًا (وفّر <bdi className="en">{saving}%</bdi>)</>
            )}
          </div>
        </div>
        <ul className="mb-4 grid gap-1.5 border-t border-line pt-3 text-[13px] text-ink sm:grid-cols-2" aria-label="ما تشمله الباقة">
          {PLAN_INCLUDES.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Tick />
              <span>{f}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-am w-full sm:w-auto sm:self-start" onClick={() => setPick((x) => ({ months: yearly ? 12 : 1, key: x.key + 1 }))} data-testid="choose-full">
          {yearly ? "اطلب الاشتراك السنوي" : "اطلب الاشتراك الشهري"}
        </button>
      </div>
      <p className="sub mt-3">السعر نهائي بالريال السعودي. لا يوجد دفع داخل صِلة: أرسل طلب الاشتراك وسنتواصل معك لإكماله.</p>
      <div className="mt-4 grid items-start gap-3.5 lg:grid-cols-[3fr_2fr]">
        <SubscribeForm
          key={pick.key}
          months={pick.months}
          onMonths={(m) => {
            setPick((x) => ({ months: m, key: x.key }));
            setPeriod(m >= 12 ? "yearly" : "monthly");
          }}
          phone={phone}
          pending={pending}
          focusKey={pick.key}
        />
        <CodeForm />
      </div>
    </section>
  );
}
