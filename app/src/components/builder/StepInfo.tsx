"use client";
import { issuerPhoneInput, multiRewardsInput } from "./digitFilters";
import { Icon } from "@/components/Icon";
import { parseMultiRewards, type Info } from "@/lib/cardModel";
// digits typed on an Arabic keyboard were deleted by the two ASCII filters below (review 2026-12-21C, INPUT-7)
import { Chips, EText, Err, Pills, Sec, Tg, errCls } from "./ui";
import { COUNTRIES } from "./StepSettings";
import type { Ctx } from "./types";
import { PlanLock } from "@/components/dash/PlanLock";
import { usePlanFeatures } from "@/components/dash/usePlanFeatures";

const LINK_KINDS: [Info["links"][number]["kind"], string, string][] = [
  ["url", "رابط", "https://"],
  ["phone", "هاتف", "+9665xxxxxxxx"],
  ["email", "بريد", "info@example.com"],
  ["address", "عنوان", "الرياض، حي العليا"],
];

export function StepInfo({ ctx }: { ctx: Ctx }) {
  const { cfg, setI, err } = ctx;
  const i = cfg.info;
  // «برنامج الإحالة» is a Grow+ feature: the settings are locked on Start (server keeps the saved ones, no payouts)
  const features = usePlanFeatures();
  const lockReferral = !!features && !features.includes("referral");
  const unit = cfg.type === "stamp" ? "ختم" : cfg.type === "reward" ? "نقطة" : cfg.type === "multipass" ? "زيارة" : "";
  const ms = parseMultiRewards(i.multiRewards);
  const issuerCc = COUNTRIES.find(([c]) => i.issuer.phone.startsWith(c))?.[0] ?? "+966";
  const issuerLocal = i.issuer.phone.startsWith(issuerCc) ? i.issuer.phone.slice(issuerCc.length).trim() : i.issuer.phone;
  const terms = i.terms.split("\n").map((x) => x.trim()).filter(Boolean);
  // a raw input and its Err line tied together: aria-invalid + aria-describedby (review 2026-12-21C, A11Y-5)
  const errId = (path: string) => `berr-${path.replace(/[^\w-]/g, "-")}`;
  const inv = (path: string) => (err(path) ? { "aria-invalid": true as const, "aria-describedby": errId(path) } : {});

  return (
    <>
      <h1 className="h1">المعلومات</h1>
      <p className="sub">النصوص التي يراها العميل على ظهر البطاقة وفي صفحة الإصدار والإشعارات.</p>
      <div className="box mt-3 px-4 py-1">
        <Sec title="وصف البطاقة" req>
          <EText multiline rows={2} value={i.description} onChange={(v) => setI("description", v)} err={err("info.description")} label="وصف البطاقة" />
        </Sec>
        <Sec title={cfg.type === "stamp" ? "طريقة كسب الختم" : "طريقة الكسب"} req>
          <EText value={i.howToEarn} onChange={(v) => setI("howToEarn", v)} err={err("info.howToEarn")} label="طريقة الكسب" />
        </Sec>
        <Sec title="اسم النشاط" req hint={!i.companyName.trim() && ctx.brand ? `إن تركته فارغًا يظهر اسم نشاطك «${ctx.brand}» على البطاقة.` : undefined}>
          <EText value={i.companyName} onChange={(v) => setI("companyName", v)} err={err("info.companyName")} placeholder={ctx.brand} label="اسم النشاط" emoji={false} />
        </Sec>
        <Sec title="تفاصيل المكافأة" req>
          <EText multiline rows={2} value={i.rewardDetails} onChange={(v) => setI("rewardDetails", v)} err={err("info.rewardDetails")} placeholder="مثال: أي مشروب ساخن بحجم وسط" label="تفاصيل المكافأة" />
        </Sec>
        <Sec title={unit ? `رسالة كسب ${unit}` : "رسالة العملية"} req hint={unit ? `تُرسل كإشعار بعد كل عملية. اكتب {#} ليظهر العدد المتبقي للمكافأة.` : "تُرسل كإشعار بعد كل عملية."}>
          <EText value={i.msgStamp} onChange={(v) => setI("msgStamp", v)} err={err("info.msgStamp")} label="رسالة الكسب" />
          {unit && !i.msgStamp.includes("{#}") && (
            <button type="button" className="mt-1 text-xs font-semibold text-info" onClick={() => setI("msgStamp", `${i.msgStamp.trim()} باقي {#}`.trim())}>
              إدراج {"{#}"}
            </button>
          )}
        </Sec>
        <Sec title="رسالة كسب المكافأة" req hint="تُرسل كإشعار عند اكتمال المكافأة.">
          <EText value={i.msgReward} onChange={(v) => setI("msgReward", v)} err={err("info.msgReward")} label="رسالة المكافأة" />
        </Sec>

        {cfg.type === "stamp" && (
          <>
            <Sec title="مكافآت متعددة" hint={`مكافأة إضافية عند هذه الأرقام من الأختام قبل اكتمال البطاقة (من ${cfg.design.stampCount}).`}>
              <input className={`inp en ${errCls(err("info.multiRewards"))}`} value={i.multiRewards} onChange={(e) => setI("multiRewards", multiRewardsInput(e.target.value))} placeholder="3,5,7" aria-label="مكافآت متعددة" {...inv("info.multiRewards")} />
              <Err msg={err("info.multiRewards")} id={errId("info.multiRewards")} />
              {ms.length > 0 && !err("info.multiRewards") && (
                <p className="mt-1">
                  مكافأة عند: {ms.map((n, k) => `${n} (${cfg.settings.rewardTiers[k]?.name || cfg.settings.rewardTiers.at(-1)?.name || "مكافأة"})`).join("، ")}، ثم عند {cfg.design.stampCount}.
                </p>
              )}
            </Sec>
            <Sec title="صرف المكافأة تلقائيًا" hint="عند «نعم» تُحتسب المكافأة مصروفة فور اكتمالها دون خطوة صرف من الموظف.">
              <Chips value={i.autoRedeem ? "yes" : "no"} onChange={(v) => setI("autoRedeem", v === "yes")} options={[["yes", "نعم"], ["no", "لا"]]} />
            </Sec>
          </>
        )}

        <Sec title="برنامج الإحالة" hint="يحصل العميل على رابط شخصي يشاركه، وتُمنح المكافأة للطرفين.">
          {lockReferral ? (
            <PlanLock feature="referral" />
          ) : (
          <>
          <Chips value={i.referral.enabled ? "on" : "off"} onChange={(v) => setI("referral", { ...i.referral, enabled: v === "on" })} options={[["on", "مفعّل"], ["off", "غير مفعّل"]]} />
          {i.referral.enabled && (
            <div className="mt-3 space-y-3">
              <div>
                <div className="kl mb-1.5">متى تُمنح المكافأة</div>
                <Chips value={i.referral.trigger} onChange={(v) => setI("referral", { ...i.referral, trigger: v })} options={[["first_visit", "عند أول زيارة للعميل الجديد"], ["issue", "عند إصدار البطاقة"]]} />
              </div>
              <div>
                <div className="kl mb-1.5">{unit ? `${unit} للمُحيل` : "مكافأة المُحيل"}</div>
                <Pills value={i.referral.referrer} onChange={(n) => setI("referral", { ...i.referral, referrer: n })} label="مكافأة المحيل" />
              </div>
              <div>
                <div className="kl mb-1.5">{unit ? `${unit} للعميل الجديد` : "مكافأة العميل الجديد"}</div>
                <Pills value={i.referral.newcomer} onChange={(n) => setI("referral", { ...i.referral, newcomer: n })} label="مكافأة العميل الجديد" />
              </div>
            </div>
          )}
          </>
          )}
        </Sec>

        <Sec title="روابط البطاقة" hint="تظهر على ظهر البطاقة (موقعك، هاتفك، بريدك، عنوانك).">
          <div className="space-y-2">
            {i.links.map((l, k) => {
              const set = (p: Partial<typeof l>) => setI("links", i.links.map((x, j) => (j === k ? { ...x, ...p } : x)));
              return (
                <div key={k}>
                  <div className="grid grid-cols-[96px_1fr_1fr_auto] gap-2">
                    <select className="inp" value={l.kind} onChange={(e) => set({ kind: e.target.value as typeof l.kind })} aria-label="نوع الرابط">
                      {LINK_KINDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                    <input className={`inp ${l.kind === "address" ? "" : "en"} ${errCls(err(`info.links.${k}.value`))}`} value={l.value} placeholder={LINK_KINDS.find((x) => x[0] === l.kind)?.[2]} onChange={(e) => set({ value: e.target.value })} aria-label="القيمة" {...inv(`info.links.${k}.value`)} />
                    <input className="inp" value={l.label} placeholder="النص الظاهر" onChange={(e) => set({ label: e.target.value })} aria-label="النص" />
                    <button type="button" onClick={() => setI("links", i.links.filter((_, j) => j !== k))} className="chip p-2.5 text-bad" aria-label="حذف"><Icon name="trash" size={15} /></button>
                  </div>
                  <Err msg={err(`info.links.${k}.value`)} id={errId(`info.links.${k}.value`)} />
                </div>
              );
            })}
            <button type="button" onClick={() => setI("links", [...i.links, { kind: "url", value: "", label: "موقعنا" }])} className="btn btn-gh"><Icon name="plus" size={14} /> إضافة رابط</button>
          </div>
          <label className="mt-3 flex items-center justify-between gap-2 text-sm">
            إظهار الروابط كأزرار أسفل البطاقة
            <Tg on={i.buttonsUnderCard} onChange={(v) => setI("buttonsUnderCard", v)} label="أزرار أسفل البطاقة" />
          </label>
        </Sec>

        <Sec title="روابط التقييم" hint="يظهر أول رابط («اكتب تقييمك العام») تحت مربع التقييم في بطاقة العميل بعد زيارته.">
          <div className="space-y-2">
            {i.feedbackLinks.map((l, k) => {
              const set = (p: Partial<typeof l>) => setI("feedbackLinks", i.feedbackLinks.map((x, j) => (j === k ? { ...x, ...p } : x)));
              return (
                <div key={k}>
                  <div className="grid grid-cols-[120px_1fr_auto] gap-2">
                    <select className="inp" value={l.kind} onChange={(e) => set({ kind: e.target.value as typeof l.kind })} aria-label="المنصة">
                      <option value="google">تقييمات Google</option>
                      <option value="maps">خرائط</option>
                      <option value="other">أخرى</option>
                    </select>
                    <input className={`inp en ${errCls(err(`info.feedbackLinks.${k}.url`))}`} value={l.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} aria-label="رابط التقييم" {...inv(`info.feedbackLinks.${k}.url`)} />
                    <button type="button" onClick={() => setI("feedbackLinks", i.feedbackLinks.filter((_, j) => j !== k))} className="chip p-2.5 text-bad" aria-label="حذف"><Icon name="trash" size={15} /></button>
                  </div>
                  <Err msg={err(`info.feedbackLinks.${k}.url`)} id={errId(`info.feedbackLinks.${k}.url`)} />
                </div>
              );
            })}
            <button type="button" onClick={() => setI("feedbackLinks", [...i.feedbackLinks, { kind: "google", url: "" }])} className="btn btn-gh"><Icon name="plus" size={14} /> إضافة رابط تقييم</button>
          </div>
        </Sec>

        <Sec title="الشروط والأحكام" req={i.termsEnabled} right={<Tg on={i.termsEnabled} onChange={(v) => setI("termsEnabled", v)} label="إظهار الشروط" />} hint="اكتب كل شرط في سطر مستقل — يُرقَّم تلقائيًا.">
          {i.termsEnabled && (
            <>
              <EText multiline rows={4} value={i.terms} onChange={(v) => setI("terms", v)} err={err("info.terms")} label="الشروط" maxLength={3000} />
              {terms.length > 0 && (
                <ol className="mt-2 list-decimal space-y-0.5 rounded-lg bg-canvas py-2 pe-3 ps-8 text-xs text-ink">
                  {terms.map((t, k) => <li key={k}>{t}</li>)}
                </ol>
              )}
              <label className="lb">رابط الشروط الكاملة</label>
              <input className={`inp en ${errCls(err("info.termsUrl"))}`} value={i.termsUrl} onChange={(e) => setI("termsUrl", e.target.value)} placeholder="https://" aria-label="رابط الشروط الكاملة" {...inv("info.termsUrl")} />
              <Err msg={err("info.termsUrl")} id={errId("info.termsUrl")} />
            </>
          )}
        </Sec>

        <Sec title="بيانات المُصدر" hint="تظهر للعملاء على ظهر البطاقة وفي صفحة الانضمام. عُبّئت من بيانات حسابك؛ غيّرها إن أردت أن يرى العملاء بريدًا أو رقمًا آخر.">
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <label className="lb mt-0">اسم الشركة</label>
              <input className="inp" value={i.issuer.name} onChange={(e) => setI("issuer", { ...i.issuer, name: e.target.value })} aria-label="اسم الشركة" />
            </div>
            <div>
              <label className="lb mt-0">البريد</label>
              <input className={`inp en ${errCls(err("info.issuer.email"))}`} value={i.issuer.email} onChange={(e) => setI("issuer", { ...i.issuer, email: e.target.value })} aria-label="البريد" {...inv("info.issuer.email")} />
              <Err msg={err("info.issuer.email")} id={errId("info.issuer.email")} />
            </div>
            <div>
              <label className="lb mt-0">الجوال</label>
              <div className="flex gap-1.5">
                <select className="inp en w-[92px] shrink-0 px-2" value={issuerCc} onChange={(e) => setI("issuer", { ...i.issuer, phone: `${e.target.value} ${issuerLocal}`.trim() })} aria-label="رمز الدولة">
                  {COUNTRIES.map(([c]) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input className="inp en" inputMode="tel" value={issuerLocal} onChange={(e) => setI("issuer", { ...i.issuer, phone: `${issuerCc} ${issuerPhoneInput(e.target.value)}`.trim() })} aria-label="رقم الجوال" />
              </div>
            </div>
          </div>
        </Sec>
      </div>
    </>
  );
}
