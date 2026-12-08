"use client";

import { useState } from "react";
import { CURRENCY, FEATURE_LIST, SOON_NOTE, limitText, maxYearlySaving, PLACEHOLDER_NOTE, PLANS, PRICES_ARE_PLACEHOLDER, type PlanId } from "@/config/plans";
import { SubscribeForm, type PendingRequest } from "@/components/billing/SubscribeForm";
import { CodeForm } from "@/components/billing/CodeForm";

export type Period = "monthly" | "yearly";

/** ⊕ / ⊖ marks drawn as SVG (the circled-operator glyphs are missing from some iOS fonts). */
function Mark({ on }: { on: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" className={`mt-0.5 shrink-0 ${on ? "text-ok" : "text-mut"}`}>
      <circle cx="8" cy="8" r="6.6" />
      <path d="M5 8h6" />
      {on && <path d="M8 5v6" />}
    </svg>
  );
}

const money = (n: number) => new Intl.NumberFormat("en-US").format(n);

/**
 * The three plans with a monthly / yearly switch (same structure as the reference): price (SAR), the
 * three limits, then ⊕ included / ⊖ not included in FEATURE_LIST order. `current` is the plan in force now (Business
 * during the trial). There is no online payment: «اطلب هذه الباقة» fills the subscribe request form below it, the
 * platform owner calls back, and the account is activated with a code (the form next to it) or from /admin.
 */
export function PlanGrid({ current, trialActive, period: initial, phone, pending }: { current: PlanId; trialActive: boolean; period: Period; phone: string; pending: PendingRequest }) {
  const [period, setPeriod] = useState<Period>(initial);
  const [pick, setPick] = useState<{ plan: string; months: number; key: number }>({ plan: pending?.plan ?? current, months: pending?.months ?? (initial === "yearly" ? 12 : 3), key: 0 });
  const yearly = period === "yearly";
  const saving = maxYearlySaving();
  return (
    <section aria-labelledby="plans-title" className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="plans-title" className="h2">الباقات</h2>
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
              onClick={() => setPeriod(k)}
              className={`min-h-9 rounded-full px-4 max-md:min-h-11 ${period === k ? "bg-navy font-semibold text-white" : "text-mut"}`}
              data-testid={`period-${k}`}
            >
              {l}
              {k === "yearly" && <span className={`ms-1.5 text-[11px] ${period === k ? "text-amber" : "text-ok"}`}>وفّر حتى <bdi className="en" dir="ltr">{saving}%</bdi></span>}
            </button>
          ))}
        </div>
      </div>
      {trialActive && (
        <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-[13px] text-ink" data-testid="trial-note">
          أنت في التجربة المجانية: كل مزايا باقة الأعمال متاحة لك الآن. لتستمر بعد انتهائها اطلب الباقة التي تناسبك، وسنتواصل معك. إن اشتركت قبل نهاية التجربة تُضاف أيامها المتبقية إلى اشتراكك.
        </p>
      )}
      <div className="grid gap-3.5 md:grid-cols-3">
        {PLANS.map((p) => {
          const isCurrent = p.id === current;
          const price = yearly ? p.priceYearly : p.priceMonthly;
          return (
            <div key={p.id} className={`box flex flex-col ${isCurrent ? "border-navy ring-2 ring-navy/15" : ""}`} data-testid={`plan-${p.id}`} aria-current={isCurrent ? "true" : undefined}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="h2 text-lg">{p.name}</h3>
                {isCurrent && <span className="bd bd-am" data-testid="plan-current">{trialActive ? "خلال التجربة" : "باقتك الحالية"}</span>}
              </div>
              <p className="sub">{p.tagline}</p>
              <div className="my-3">
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="kv en" data-testid={`price-${p.id}`}>{money(price)}</span>
                  <span className="text-sm text-ink">{CURRENCY} شهريًا</span>
                  {PRICES_ARE_PLACEHOLDER && <span className="bd bd-gr ms-1 text-[11px]" data-testid="price-note">{PLACEHOLDER_NOTE}</span>}
                </div>
                <div className="kl mt-0.5">
                  {yearly ? (
                    <>يُدفع سنويًا: <bdi className="en">{money(price * 12)}</bdi> {CURRENCY} في السنة</>
                  ) : (
                    <>بالدفع السنوي: <bdi className="en">{money(p.priceYearly)}</bdi> {CURRENCY} شهريًا</>
                  )}
                </div>
              </div>
              <ul className="mb-3 space-y-1.5 border-t border-line pt-3 text-[13px] font-semibold text-ink">
                <li data-testid="limit-cards">{limitText("cards", p.limits.cards)}</li>
                <li data-testid="limit-scanners">{limitText("scanners", p.limits.scanners)}</li>
                <li data-testid="limit-locations">{limitText("locations", p.limits.locations)} للإشعار الجغرافي</li>
              </ul>
              <ul className="mb-4 space-y-1.5 text-[13px]" aria-label={`مزايا باقة ${p.name}`}>
                {FEATURE_LIST.map((f) => {
                  const has = p.features.includes(f.key);
                  return (
                    <li key={f.key} className={`flex items-start gap-2 ${has ? "text-ink" : "text-mut"}`} data-feature={f.key} data-included={has ? "yes" : "no"}>
                      <Mark on={has} />
                      <span>
                        {f.label}
                        {f.soon && <span className="ms-1.5 rounded-full bg-amber/15 px-2 text-[11px] font-semibold leading-5" data-soon>{SOON_NOTE}</span>}
                        <span className="sr-only">{has ? " (مشمولة)" : " (غير مشمولة)"}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                className={`btn mt-auto w-full ${isCurrent && !trialActive ? "" : "btn-am"}`}
                onClick={() => setPick((x) => ({ plan: p.id, months: yearly ? 12 : 3, key: x.key + 1 }))}
                data-testid={`choose-${p.id}`}
              >
                {isCurrent && !trialActive ? "تجديد هذه الباقة" : "اطلب هذه الباقة"}
              </button>
            </div>
          );
        })}
      </div>
      <p className="sub mt-3">
        الأسعار بالريال السعودي{PRICES_ARE_PLACEHOLDER ? ` ومبدئية (عليها علامة «${PLACEHOLDER_NOTE}») حتى تُعتمد الأسعار النهائية` : ""}. لا يوجد دفع داخل صِلة: أرسل طلب الاشتراك وسنتواصل معك لإكماله.
      </p>
      <div className="mt-4 grid items-start gap-3.5 lg:grid-cols-[3fr_2fr]">
        <SubscribeForm key={pick.key} plan={pick.plan} months={pick.months} phone={phone} pending={pending} focusKey={pick.key} />
        <CodeForm />
      </div>
    </section>
  );
}
