"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { FIELD_KINDS, fieldKind, fmtDate, fmtSar, riyadhYmd, type FieldKind, type FormField, type RewardTier, type Settings } from "@/lib/cardModel";
import { Chips, EText, Err, LockIcon, Num, Sec, Tg, errA11y, errCls, errId } from "./ui";
import { PromotionModal, type PromotionRow } from "./PromotionModal";
import type { Ctx } from "./types";
import { DateField, TimeField } from "@/components/ui/DateField";
import { useConfirm } from "@/components/ui/Dialog";

const PHONE_LOCK = "رقم الجوال مطلوب وفريد دائمًا";

export const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const COUNTRIES: [string, string][] = [
  ["+966", "السعودية"],
  ["+971", "الإمارات"],
  ["+965", "الكويت"],
  ["+974", "قطر"],
  ["+973", "البحرين"],
  ["+968", "عُمان"],
  ["+962", "الأردن"],
  ["+20", "مصر"],
  ["+212", "المغرب"],
  ["+216", "تونس"],
  ["+90", "تركيا"],
  ["+44", "المملكة المتحدة"],
  ["+1", "الولايات المتحدة / كندا"],
];

function CopyLink({ url }: { url: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <code className="en min-w-0 flex-1 truncate rounded-lg bg-canvas px-2.5 py-1.5 text-[11.5px] text-ink">{url}</code>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(url).catch(() => {});
          setOk(true);
          setTimeout(() => setOk(false), 1600);
        }}
        className="chip shrink-0"
      >
        <Icon name={ok ? "check" : "copy"} size={13} /> {ok ? "تم النسخ" : "نسخ"}
      </button>
    </div>
  );
}

function Promotions({ cardId, brand, cfgName }: { cardId: string | null; brand: string; cfgName: string }) {
  const [rows, setRows] = useState<PromotionRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [loadErr, setLoadErr] = useState("");
  const [confirm, confirmNode] = useConfirm();
  useEffect(() => {
    if (!cardId) return;
    fetch(`/api/cards/${cardId}/promotions`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.promotions))
      .catch(() => setLoadErr("تعذّر تحميل العروض"));
  }, [cardId]);
  if (!cardId) return <p>احفظ البطاقة أولا لإنشاء العروض.</p>;
  return (
    <>
      {confirmNode}
      {loadErr && <Err msg={loadErr} live />}
      {rows && rows.length === 0 && <p className="mb-2">لا توجد عروض لهذه البطاقة بعد. أنشئ عرضًا مؤقتًا مثل «أختام مضاعفة نهاية الأسبوع».</p>}
      {rows && rows.length > 0 && (
        <div className="mb-2 space-y-1.5">
          {rows.map((p) => (
            <div key={p.id} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <b className="block truncate leading-[1.6] text-navy">{p.name}</b>
                <span className="kl en">{fmtDate(p.startsAt)} – {fmtDate(p.endsAt)}</span>
              </div>
              <span className={`bd ${p.status === "active" ? "bd-ok" : "bd-gr"}`}>{p.status === "active" ? "نشط" : "موقوف"}</span>
              <button
                type="button"
                aria-label={`حذف العرض «${p.name}»`}
                className="-m-2 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-mut hover:bg-bad-soft hover:text-bad"
                onClick={async () => {
                  if (!(await confirm({ title: "حذف العرض", body: `سيُحذف العرض «${p.name}» ولن تُرسل إشعاراته بعد الآن.`, confirmLabel: "حذف", tone: "danger" }))) return;
                  const r = await fetch(`/api/cards/${cardId}/promotions/${p.id}`, { method: "DELETE" });
                  if (r.ok) setRows(rows.filter((x) => x.id !== p.id));
                }}
              >
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setOpen(true)} className="btn btn-gh" data-testid="create-promotion">
        <Icon name="plus" size={14} /> إنشاء عرض
      </button>
      {open && (
        <PromotionModal
          cardId={cardId}
          brand={brand}
          cardName={cfgName}
          onClose={() => setOpen(false)}
          onSaved={(p) => {
            setRows([p, ...(rows ?? [])]);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/** unique key for a new custom form field (called from the change handler only, never during render) */
const freshFieldKey = () => `f${Date.now().toString(36)}`;

export function StepSettings({ ctx }: { ctx: Ctx }) {
  // «today» for the fixed expiry date picker, on the Riyadh clock (review 2026-12-19B, M8); a past date is also refused by validateConfig
  const [today] = useState(() => riyadhYmd(new Date()));
  const { cfg, setS, setF, err } = ctx;
  // round 22: the advanced part is folded; it opens by itself (and stays open) when one of its fields has an error
  const [advOpen, setAdvOpen] = useState(false);
  const advErr =
    ["settings.happyHours.days", "settings.happyHours.multiplier", "settings.happyHours.to", "settings.countryCode", "settings.privacyText", "settings.privacyFullText", "settings.stampLifeDays"].some((p) => !!err(p)) ||
    cfg.formFields.some((_, k) => !!err(`formFields.${k}.label`)) ||
    cfg.settings.utmLinks.some((_, k) => !!err(`settings.utmLinks.${k}.source`));
  const adv = advOpen || advErr;
  const s = cfg.settings;
  const type = cfg.type;
  const shortLink = ctx.slug ? `${ctx.origin}/c/${ctx.slug}` : "";

  const setTier = (i: number, p: Partial<RewardTier>) => setS("rewardTiers", s.rewardTiers.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const setField = (i: number, p: Partial<FormField>) => setF(cfg.formFields.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const changeKind = (i: number, kind: FieldKind) => {
    const k = FIELD_KINDS.find((x) => x.kind === kind)!;
    const taken = new Set(cfg.formFields.map((f, j) => (j === i ? "" : f.key)));
    let key: string = k.key || freshFieldKey();
    if (taken.has(key)) key = `${key}${i}`;
    setField(i, { type: k.type, key, label: cfg.formFields[i].label && !FIELD_KINDS.some((x) => x.label === cfg.formFields[i].label) ? cfg.formFields[i].label : k.label });
  };

  return (
    <>
      <h1 className="h1">الإعدادات</h1>
      <p className="sub">قواعد البرنامج ونموذج الإصدار وروابط التوزيع. تُحفظ التغييرات تلقائيًا.</p>
      <div className="box mt-3 px-4 py-1">
        {type === "stamp" && (
          <>
            <Sec title="برنامج المكافأة" req>
              <Chips value={s.earnMode} onChange={(v) => setS("earnMode", v)} options={[["manual", "أختام يدوية"], ["amount", "حسب المبلغ"], ["visit", "حسب الزيارة"]]} />
              {s.earnMode === "manual" && <p className="mt-2">الموظف يحدد عدد الأختام في كل عملية مسح.</p>}
              {s.earnMode === "amount" && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                  كل <Num className="w-24" value={s.amountPerStamp} min={1} onChange={(n) => setS("amountPerStamp", n)} err={err("settings.amountPerStamp")} errId={errId("settings.amountPerStamp")} label="المبلغ" /> ر.س =
                  <Num className="w-20" value={s.stampsPerAmount} min={1} max={30} onChange={(n) => setS("stampsPerAmount", n)} label="عدد الأختام" /> ختم
                </div>
              )}
              {s.earnMode === "visit" && (
                <>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                    زيارة واحدة = <Num className="w-20" value={s.stampsPerVisit} min={1} max={Math.max(1, cfg.design.stampCount || 30)} onChange={(n) => setS("stampsPerVisit", n)} label="أختام لكل زيارة" /> ختم
                  </div>
                  <label className="mt-2.5 flex items-center justify-between gap-2 text-sm">
                    تسجيل زيارة واحدة كحد أقصى في اليوم
                    <Tg on={s.oncePerDay} onChange={(v) => setS("oncePerDay", v)} label="زيارة واحدة في اليوم" />
                  </label>
                </>
              )}
              <Err msg={err("settings.amountPerStamp")} id={errId("settings.amountPerStamp")} />
            </Sec>
            {/* one reward name: it is what the full card (and every «مكافآت متعددة» milestone) grants. The former list of
                tiers with a kind and a value promised ordered, valued rewards that nothing ever granted (review
                2026-12-21, COPY-2): only the first name was used. Older cards keep their saved tiers; the first is shown. */}
            <Sec title="المكافأة" req hint="اسم المكافأة التي يصرفها العميل عند اكتمال البطاقة، وعند كل رقم تحدده في «مكافآت متعددة» (خطوة المعلومات).">
              <input className={`inp ${errCls(err("settings.rewardTiers.0.name"))}`} {...errA11y(err("settings.rewardTiers.0.name"), errId("settings.rewardTiers.0.name"))} value={s.rewardTiers[0]?.name ?? ""} placeholder="مثل: قهوة مجانية" aria-label="اسم المكافأة" onChange={(e) => setTier(0, { name: e.target.value })} />
              <Err msg={err("settings.rewardTiers.0.name")} id={errId("settings.rewardTiers.0.name")} />
            </Sec>
            {false && (
              <div className="space-y-2">
                {s.rewardTiers.map((r, i) => (
                  <div key={i}>
                    <div className="flex flex-wrap items-start gap-2">
                      <input className={`inp min-w-0 flex-1 basis-full sm:basis-0 ${errCls(err(`settings.rewardTiers.${i}.name`))}`} {...errA11y(err(`settings.rewardTiers.${i}.name`), errId(`settings.rewardTiers.${i}.name`))} value={r.name} placeholder="اسم المكافأة" aria-label="اسم المكافأة" onChange={(e) => setTier(i, { name: e.target.value })} />
                      <select className="inp w-[140px] flex-1 sm:flex-none" value={r.kind} aria-label="نوع المكافأة" onChange={(e) => setTier(i, { kind: e.target.value as RewardTier["kind"] })}>
                        <option value="amount">خصم مبلغ</option>
                        <option value="percent">خصم نسبة %</option>
                        <option value="custom">مكافأة مخصصة</option>
                      </select>
                      <Num className="!w-[90px]" value={r.value} onChange={(n) => setTier(i, { value: n })} err={err(`settings.rewardTiers.${i}.value`)} label="القيمة" />
                      <button type="button" disabled={s.rewardTiers.length < 2} onClick={() => setS("rewardTiers", s.rewardTiers.filter((_, j) => j !== i))} className="chip p-2.5 text-bad disabled:opacity-40" aria-label="حذف المكافأة" title={s.rewardTiers.length < 2 ? "يجب وجود مكافأة واحدة على الأقل" : "حذف"}>
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                    <Err msg={err(`settings.rewardTiers.${i}.name`) || err(`settings.rewardTiers.${i}.value`)} />
                  </div>
                ))}
                <button type="button" onClick={() => setS("rewardTiers", [...s.rewardTiers, { name: "", kind: "custom", value: 0 }])} className="btn btn-gh">
                  <Icon name="plus" size={14} /> إضافة مكافأة
                </button>
                <p>{s.rewardTiers.map((r) => (r.kind === "amount" ? `${r.name || "—"}: خصم ${r.value} ر.س` : r.kind === "percent" ? `${r.name || "—"}: خصم ${r.value}%` : r.name || "—")).join(" · ")}</p>
              </div>
            )}
          </>
        )}

        {type === "reward" && (
          <Sec title="النقاط والمكافآت" req>
            <div className="flex items-center gap-2 text-sm">
              <Num className="w-24" label="نقطة لكل ريال" value={s.pointsPerSar} step={0.5} onChange={(n) => setS("pointsPerSar", n)} /> نقطة لكل ريال
            </div>
            <div className="mt-3 space-y-2">
              {s.rewards.map((r, i) => (
                <div key={i}>
                  <div className="flex gap-2">
                    <input className={`inp ${errCls(err(`settings.rewards.${i}.name`))}`} {...errA11y(err(`settings.rewards.${i}.name`), errId(`settings.rewards.${i}.name`))} value={r.name} aria-label="اسم المكافأة" onChange={(e) => setS("rewards", s.rewards.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <Num className="w-28" value={r.cost} onChange={(n) => setS("rewards", s.rewards.map((x, j) => (j === i ? { ...x, cost: n } : x)))} label="عدد النقاط" />
                    <button type="button" onClick={() => setS("rewards", s.rewards.filter((_, j) => j !== i))} className="chip p-2 text-bad" aria-label="حذف"><Icon name="trash" size={15} /></button>
                  </div>
                  <Err msg={err(`settings.rewards.${i}.name`)} id={errId(`settings.rewards.${i}.name`)} />
                </div>
              ))}
              <Err msg={err("settings.rewards")} id={errId("settings.rewards")} />
              <button type="button" onClick={() => setS("rewards", [...s.rewards, { name: "مكافأة جديدة", cost: 500 }])} className="btn btn-gh"><Icon name="plus" size={14} /> إضافة مكافأة</button>
            </div>
          </Sec>
        )}
        {type === "discount" && (
          <Sec title="مستويات الخصم" hint="يرتفع الخصم عند وصول مجموع مشتريات العميل للحد المحدد.">
            <div className="space-y-2">
              {s.discountTiers.map((t, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                  من <Num className="w-28" label={`حد المشتريات للمستوى ${i + 1} بالريال`} value={t.spend} onChange={(n) => setS("discountTiers", s.discountTiers.map((x, j) => (j === i ? { ...x, spend: n } : x)))} /> ر.س
                  خصم <Num className="w-20" label={`نسبة خصم المستوى ${i + 1}`} value={t.percent} max={100} onChange={(n) => setS("discountTiers", s.discountTiers.map((x, j) => (j === i ? { ...x, percent: n } : x)))} />%
                  <button type="button" onClick={() => setS("discountTiers", s.discountTiers.filter((_, j) => j !== i))} className="chip p-2 text-bad" aria-label="حذف"><Icon name="trash" size={15} /></button>
                </div>
              ))}
              <button type="button" onClick={() => setS("discountTiers", [...s.discountTiers, { spend: 5000, percent: 20 }])} className="btn btn-gh"><Icon name="plus" size={14} /> إضافة مستوى</button>
            </div>
          </Sec>
        )}
        {type === "cashback" && (
          <Sec title="نسبة الاسترداد النقدي">
            <div className="flex items-center gap-2 text-sm"><Num className="w-24" label="نسبة الاسترداد من كل عملية شراء" value={s.cashbackPercent} max={100} step={0.5} onChange={(n) => setS("cashbackPercent", n)} />% من كل عملية شراء</div>
          </Sec>
        )}
        {type === "membership" && (
          <Sec title="العضوية" req>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="lb" htmlFor="s-tier">اسم المستوى</label>
                <input id="s-tier" className={`inp ${errCls(err("settings.membershipTier"))}`} {...errA11y(err("settings.membershipTier"), errId("settings.membershipTier"))} value={s.membershipTier} onChange={(e) => setS("membershipTier", e.target.value)} />
                <Err msg={err("settings.membershipTier")} id={errId("settings.membershipTier")} />
              </div>
              <div><label className="lb">مدة العضوية (أيام)</label><Num label="مدة العضوية بالأيام" value={s.membershipDays} onChange={(n) => setS("membershipDays", n)} min={1} /></div>
            </div>
          </Sec>
        )}
        {type === "gift" && (
          <Sec title="قيمة بطاقة الهدية">
            <div className="flex items-center gap-2 text-sm"><Num className="w-32" label="رصيد الهدية عند الإصدار بالريال" value={s.giftBalance} onChange={(n) => setS("giftBalance", n)} /> ر.س رصيد عند الإصدار</div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div>
                <label className="lb" htmlFor="gift-from">من (المُهدي)</label>
                <input id="gift-from" className="inp" value={s.giftFrom} maxLength={40} onChange={(e) => setS("giftFrom", e.target.value)} placeholder="مثال: نورة" />
              </div>
              <div>
                <label className="lb" htmlFor="gift-msg">رسالة الإهداء</label>
                <input id="gift-msg" className="inp" value={s.giftMessage} maxLength={60} onChange={(e) => setS("giftMessage", e.target.value)} placeholder="مثال: كل عام وأنت بخير" />
              </div>
            </div>
            <p className="kl mt-1">يظهران على البطاقة: «من» في الحقل الأول، والرسالة فوق صورة الشريط.</p>
          </Sec>
        )}
        {(type === "gift" || type === "membership") && (
          <Sec
            title="منح القيمة عند التسجيل الذاتي"
            right={<Tg on={!!s.selfJoinValue} onChange={(v) => setS("selfJoinValue", v)} label="منح القيمة عند التسجيل الذاتي" />}
          >
            <p className="kl" data-testid="self-join-value-hint">
              {type === "gift"
                ? s.selfJoinValue
                  ? <>من يسجّل بنفسه عبر رابط البطاقة يحصل على رصيد <bdi className="font-semibold">{fmtSar(s.giftBalance, s)}</bdi> فورًا.</>
                  : "من يسجّل بنفسه عبر رابط البطاقة يحصل على بطاقة برصيد 0، وتشحنها أنت من صفحة العميل أو الماسح."
                : s.selfJoinValue
                  ? "تبدأ العضوية فور التسجيل الذاتي عبر رابط البطاقة."
                  : "من يسجّل بنفسه عبر رابط البطاقة تصدر عضويته بانتظار التفعيل، ويفعّلها الموظف بالتجديد."}
            </p>
          </Sec>
        )}
        {type === "multipass" && (
          <Sec title="عدد الزيارات في الباقة">
            <Num className="w-32" label="عدد الزيارات في الباقة" value={s.visitsTotal} onChange={(n) => setS("visitsTotal", Math.max(1, n))} min={1} max={30} />
          </Sec>
        )}
        {type === "coupon" && (
          <Sec title="العرض" req>
            <input aria-label="العرض" className={`inp ${errCls(err("settings.couponValue"))}`} {...errA11y(err("settings.couponValue"), errId("settings.couponValue"))} value={s.couponValue} onChange={(e) => setS("couponValue", e.target.value)} />
            <Err msg={err("settings.couponValue")} id={errId("settings.couponValue")} />
          </Sec>
        )}
        {type !== "stamp" && <Sec title="زيارة واحدة فقط في اليوم" right={<Tg on={s.oncePerDay} onChange={(v) => setS("oncePerDay", v)} label="زيارة واحدة في اليوم" />} />}
        <Sec title="صلاحية البطاقة">
          <Chips value={s.expiry.mode} onChange={(v) => setS("expiry", { ...s.expiry, mode: v })} options={[["unlimited", "غير محدودة"], ["date", "تاريخ ثابت"], ["days", "مدة ثابتة بعد الإصدار"]]} />
          {s.expiry.mode === "date" && <DateField className="mt-2" label="تاريخ الانتهاء" min={today} invalid={!!err("settings.expiry.date")} value={s.expiry.date} onChange={(v) => setS("expiry", { ...s.expiry, date: v })} />}
          {s.expiry.mode === "days" && <div className="mt-2 flex items-center gap-2 text-sm"><Num className="w-28" label="صلاحية البطاقة بالأيام" value={s.expiry.days} min={1} onChange={(n) => setS("expiry", { ...s.expiry, days: n })} err={err("settings.expiry.days")} errId={errId("settings.expiry.days")} /> يومًا بعد الإصدار</div>}
          <Err msg={err("settings.expiry.date") || err("settings.expiry.days")} id={errId("settings.expiry.days")} />
        </Sec>

        {/* round 22: everything below has a default from the template; it stays one click away, never removed */}
        <div className="border-t border-line py-3">
          <button type="button" aria-expanded={adv} aria-controls="adv-settings" onClick={() => setAdvOpen(!advOpen)} disabled={advErr} className="flex min-h-11 w-full items-center justify-between gap-2 text-start text-[13.5px] font-semibold text-navy disabled:cursor-default" data-testid="adv-toggle">
            <span>إعدادات متقدمة <span className="font-normal text-mut">(الباركود، الساعات السعيدة، نموذج الإصدار، الروابط…)</span></span>
            <span className={`transition-transform ${adv ? "rotate-180" : ""}`} aria-hidden><Icon name="chev" size={16} /></span>
          </button>
          {advErr && <p className="text-xs text-bad">في الإعدادات المتقدمة حقل يحتاج تصحيحًا.</p>}
        </div>
        {adv && (
          <div id="adv-settings" data-testid="adv-settings">
            <p className="mb-0.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-mut">البطاقة</p>
        <Sec title="نوع الباركود" hint="يظهر على البطاقة ويحمل رقم البطاقة، ويقرؤه ماسح صِلة بالكاميرا.">
          <Chips value={s.barcode === "code128" ? "pdf417" : s.barcode} onChange={(v) => setS("barcode", v)} options={[["pdf417", "PDF417"], ["qr", "QR Code"], ["none", "بدون باركود"]]} />
          {s.barcode === "none" && <p className="mt-2">تُعرض البطاقة برقمها فقط، ويكتبه الموظف في الماسح.</p>}
          {s.barcode === "code128" && <p className="mt-2">هذه البطاقة محفوظة بباركود Code 128 (إعداد قديم) وما زال يعمل. اختر PDF417 أو QR للتحويل.</p>}
        </Sec>

        <Sec title="التاريخ الهجري على البطاقة" right={<Tg on={s.hijriDates} onChange={(v) => setS("hijriDates", v)} label="التاريخ الهجري" />}><p className="kl">يظهر تاريخ انتهاء البطاقة بتقويم أم القرى بجانب الميلادي في صفحة البطاقة وتفاصيلها، ويتوفر المتغير {"{todayHijri}"} في الرسائل.</p></Sec>

        {(type === "stamp" || type === "reward" || type === "cashback") && (
          <Sec
            title="الساعات السعيدة"
            right={<Tg on={s.happyHours.enabled} onChange={(v) => setS("happyHours", { ...s.happyHours, enabled: v })} label="الساعات السعيدة" />}
            hint="فترة تتضاعف فيها الأختام أو النقاط خلال أيام محددة."
          >
            {s.happyHours.enabled && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="lb mt-0">المضاعف</label>
                    <select aria-label="المضاعف" className={`inp en ${errCls(err("settings.happyHours.multiplier"))}`} {...errA11y(err("settings.happyHours.multiplier"), errId("settings.happyHours.multiplier"))} value={s.happyHours.multiplier} onChange={(e) => setS("happyHours", { ...s.happyHours, multiplier: Number(e.target.value) })}>
                      {[1.5, 2, 2.5, 3, 4, 5].map((m) => <option key={m} value={m}>×{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="lb mt-0">من</label>
                    <TimeField label="بداية الساعة السعيدة" value={s.happyHours.from} onChange={(v) => setS("happyHours", { ...s.happyHours, from: v })} />
                  </div>
                  <div>
                    <label className="lb mt-0">حتى</label>
                    <TimeField label="نهاية الساعة السعيدة" invalid={!!err("settings.happyHours.to")} value={s.happyHours.to} onChange={(v) => setS("happyHours", { ...s.happyHours, to: v })} />
                  </div>
                </div>
                <Err msg={err("settings.happyHours.to") || err("settings.happyHours.multiplier")} id={errId("settings.happyHours.multiplier")} />
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((d, i) => {
                    const on = s.happyHours.days.includes(i);
                    return (
                      <button type="button" key={d} aria-pressed={on} onClick={() => setS("happyHours", { ...s.happyHours, days: on ? s.happyHours.days.filter((x) => x !== i) : [...s.happyHours.days, i].sort() })} className={`chip ${on ? "chip-on" : ""}`}>
                        {d}
                      </button>
                    );
                  })}
                </div>
                <Err msg={err("settings.happyHours.days")} id={errId("settings.happyHours.days")} />
              </div>
            )}
          </Sec>
        )}

        <Sec id="promotions" title="العروض الترويجية" hint="عروض مؤقتة بتواريخ وإشعار عند البداية وآخر عند النهاية. العرض نفسه تطبّقه عند الكاشير.">
          <Promotions cardId={ctx.cardId} brand={ctx.brand} cfgName={cfg.name} />
        </Sec>

        {type === "stamp" && (
          <Sec title="صلاحية الختم" hint="كل ختم ينتهي بعد عدد الأيام المحدد من تاريخ كسبه، ولا يُحتسب بعدها في رصيد العميل. تظهر للعميل على بطاقته الأختام التي ستنتهي قريبًا.">
            <Chips value={s.stampLifeDays ? "fixed" : "unlimited"} onChange={(v) => setS("stampLifeDays", v === "fixed" ? 90 : 0)} options={[["unlimited", "غير محدودة"], ["fixed", "مدة ثابتة بعد كسب الختم"]]} />
            {s.stampLifeDays > 0 && (
              <div className="mt-2 flex items-center gap-2 text-sm"><Num className="w-28" label="صلاحية الختم بالأيام" value={s.stampLifeDays} min={1} onChange={(n) => setS("stampLifeDays", Math.max(1, n))} /> يومًا</div>
            )}
          </Sec>
        )}

        <Sec title="المواقع" hint="الفروع التي تظهر عندها بطاقتك على شاشة قفل العميل عند الاقتراب في Apple Wallet على iPhone (البطاقة تحمل أول 10 مواقع). يمكنك أيضًا ربط البطاقات من صفحة «المواقع».">
          {ctx.locations.length === 0 ? (
            <p>لا توجد مواقع بعد.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {ctx.locations.map((l) => {
                const on = s.locationIds.includes(l.id);
                return (
                  <button type="button" key={l.id} aria-pressed={on} title={l.address} onClick={() => setS("locationIds", on ? s.locationIds.filter((x) => x !== l.id) : [...s.locationIds, l.id])} className={`chip ${on ? "chip-on" : ""}`}>
                    <Icon name={on ? "check" : "pin"} size={13} /> {l.name}
                  </button>
                );
              })}
            </div>
          )}
          <a href="/dashboard/locations" target="_blank" className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-info md:min-h-0">
            <Icon name="plus" size={13} /> إضافة موقع
          </a>
        </Sec>

        <Sec title="اللغة والتنسيق" hint={<>يُطبَّق على الأرقام والتواريخ في البطاقة وصفحة الإصدار وتفاصيل البطاقة. مثال: <bdi className="font-semibold">{fmtSar(12500.5, s)}</bdi> · <bdi className="en font-semibold">{fmtDate(new Date(), s)}</bdi></>}>
          <div className="grid gap-2.5 sm:grid-cols-4">
            <div>
              <label className="lb mt-0">لغة البطاقة</label>
              <select aria-label="لغة البطاقة" className="inp" value={s.language} onChange={(e) => setS("language", e.target.value as Settings["language"])}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="lb mt-0" htmlFor="date-format">صيغة التاريخ</label>
              <select id="date-format" className="inp en !pl-9 !pr-3" value={s.dateFormat} onChange={(e) => setS("dateFormat", e.target.value)}>
                <option>DD/MM/YYYY</option>
                <option>MM/DD/YYYY</option>
                <option>YYYY-MM-DD</option>
                <option>DD.MM.YYYY</option>
              </select>
            </div>
            <div>
              <label className="lb mt-0">فاصل الآلاف</label>
              <select aria-label="فاصل الآلاف" className="inp" value={s.thousandsSep} onChange={(e) => setS("thousandsSep", e.target.value as Settings["thousandsSep"])}>
                <option value=",">فاصلة (1,000)</option>
                <option value="٬">فاصلة عربية (1٬000)</option>
                <option value=".">نقطة (1.000)</option>
                <option value=" ">مسافة (1 000)</option>
                <option value="">بدون (1000)</option>
              </select>
            </div>
            <div>
              <label className="lb mt-0">الفاصل العشري</label>
              <select aria-label="الفاصل العشري" className="inp" value={s.decimalSep} onChange={(e) => setS("decimalSep", e.target.value as Settings["decimalSep"])}>
                <option value=".">نقطة (1.5)</option>
                <option value=",">فاصلة (1,5)</option>
                <option value="٫">فاصلة عربية (1٫5)</option>
              </select>
            </div>
          </div>
        </Sec>

            <p className="mb-0.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-mut">الماسح</p>
        <Sec title="مبلغ الشراء إلزامي في الماسح" right={<Tg on={s.requirePurchase} onChange={(v) => setS("requirePurchase", v)} label="مبلغ الشراء إلزامي" />} hint="لا يمكن للكاشير إضافة أختام أو نقاط دون إدخال مبلغ الفاتورة." />
        <Sec title="التعليق إلزامي عند الإضافة" right={<Tg on={s.requireComment} onChange={(v) => setS("requireComment", v)} label="التعليق إلزامي" />} hint="يُطلب من الموظف كتابة تعليق (مثل رقم الفاتورة) مع كل عملية إضافة." />

            <p className="mb-0.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-mut">الإصدار والتوزيع</p>
        <Sec title="نموذج إصدار البطاقة" hint="الحقول التي يعبّئها العميل قبل الحصول على البطاقة. رقم الجوال إلزامي وفريد دائمًا.">
          <div className="relative overflow-x-auto">
            <table className="tbl text-xs max-sm:block max-sm:border-0">
              <thead className="max-sm:sr-only">
                <tr><th>نوع الحقل</th><th>اسم الحقل</th><th>إلزامي</th><th>فريد</th><th><span className="sr-only">إجراءات</span></th></tr>
              </thead>
              <tbody className="max-sm:block max-sm:space-y-2">
                {cfg.formFields.map((f, i) => (
                  <tr key={`${f.key}-${i}`} className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-1.5 max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:p-2.5" data-testid="form-field-row">
                    <td className="min-w-[140px] max-sm:order-1 max-sm:min-w-0 max-sm:border-0 max-sm:p-0">
                      <select disabled={f.locked} aria-label="نوع الحقل" className="inp py-1.5 text-xs disabled:bg-canvas" value={fieldKind(f)} onChange={(e) => changeKind(i, e.target.value as FieldKind)}>
                        {FIELD_KINDS.map((k) => (
                          <option key={k.kind} value={k.kind} disabled={k.kind === "phone" && !f.locked}>{k.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="min-w-[160px] max-sm:order-2 max-sm:min-w-0 max-sm:border-0 max-sm:p-0">
                      <input className={`inp py-1.5 text-xs ${errCls(err(`formFields.${i}.label`))}`} {...errA11y(err(`formFields.${i}.label`), errId(`formFields.${i}.label`))} aria-label="اسم الحقل" value={f.label} onChange={(e) => setField(i, { label: e.target.value })} />
                      <Err msg={err(`formFields.${i}.label`)} id={errId(`formFields.${i}.label`)} />
                    </td>
                    <td data-label="إلزامي" className="max-sm:order-4 max-sm:flex max-sm:items-center max-sm:gap-2 max-sm:border-0 max-sm:p-0 max-sm:before:text-[12px] max-sm:before:text-mut max-sm:before:content-[attr(data-label)]"><Tg on={f.required} locked={f.locked} title={f.locked ? PHONE_LOCK : undefined} onChange={(v) => setField(i, { required: v })} label={`${f.label || "الحقل"} إلزامي`} /></td>
                    <td data-label="فريد" className="max-sm:order-5 max-sm:flex max-sm:items-center max-sm:gap-2 max-sm:border-0 max-sm:p-0 max-sm:before:text-[12px] max-sm:before:text-mut max-sm:before:content-[attr(data-label)]"><Tg on={f.unique} locked={f.locked} title={f.locked ? PHONE_LOCK : undefined} onChange={(v) => setField(i, { unique: v })} label={`${f.label || "الحقل"} فريد`} /></td>
                    <td className="max-sm:order-3 max-sm:grid max-sm:place-items-center max-sm:border-0 max-sm:p-0">
                      {f.locked ? (
                        <span className="inline-flex items-center text-amber-700" title={PHONE_LOCK} role="img" aria-label={PHONE_LOCK}><LockIcon size={14} /></span>
                      ) : (
                        <button type="button" onClick={() => setF(cfg.formFields.filter((_, j) => j !== i))} className="grid h-10 w-10 place-items-center rounded-lg text-mut hover:bg-bad-soft hover:text-bad sm:h-8 sm:w-8" aria-label={`حذف الحقل «${f.label || "نص"}»`}><Icon name="trash" size={15} /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" disabled={cfg.formFields.length >= 20} onClick={() => setF([...cfg.formFields, { key: `f${Date.now().toString(36)}`, label: "نص", type: "text", required: false, unique: false }])} className="btn btn-gh mt-2">
            <Icon name="plus" size={14} /> إضافة حقل
          </button>
        </Sec>

        <Sec title="روابط UTM" hint="رابط تثبيت لكل مصدر تسويقي (إنستقرام، لافتة المحل…) مع أختام ترحيبية وصلاحية خاصة به.">
          <div className="space-y-3">
            {s.utmLinks.map((u, i) => {
              const set = (p: Partial<typeof u>) => setS("utmLinks", s.utmLinks.map((x, j) => (j === i ? { ...x, ...p } : x)));
              return (
                <div key={i} className="rounded-lg border border-line p-2.5">
                  <div className="grid gap-2 sm:grid-cols-[1fr_150px_150px_auto]">
                    <div>
                      <label className="lb mt-0" htmlFor={`utm-src-${i}`}>اسم المصدر</label>
                      <input id={`utm-src-${i}`} className={`inp en ${errCls(err(`settings.utmLinks.${i}.source`))}`} {...errA11y(err(`settings.utmLinks.${i}.source`), errId(`settings.utmLinks.${i}.source`))} value={u.source} placeholder="instagram" onChange={(e) => set({ source: e.target.value.replace(/[^\w-]/g, "").slice(0, 40) })} />
                    </div>
                    <div>
                      <label className="lb mt-0">أختام ترحيبية</label>
                      <select aria-label="أختام ترحيبية" className="inp" value={u.welcomeStamps} onChange={(e) => set({ welcomeStamps: Number(e.target.value) })}>
                        <option value={-1}>افتراضي البطاقة</option>
                        {Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="lb mt-0">صلاحية خاصة (أيام)</label>
                      <Num value={u.expiryDays} onChange={(n) => set({ expiryDays: n })} label="صلاحية خاصة" />
                    </div>
                    <button type="button" onClick={() => setS("utmLinks", s.utmLinks.filter((_, j) => j !== i))} className="chip self-end p-2.5 text-bad" aria-label="حذف الرابط"><Icon name="trash" size={15} /></button>
                  </div>
                  <Err msg={err(`settings.utmLinks.${i}.source`)} id={errId(`settings.utmLinks.${i}.source`)} />
                  {shortLink && u.source ? <CopyLink url={`${shortLink}?utm_source=${encodeURIComponent(u.source)}`} /> : null}
                  <p className="mt-1 text-[11px]">0 = صلاحية البطاقة الافتراضية.</p>
                </div>
              );
            })}
            <button type="button" onClick={() => setS("utmLinks", [...s.utmLinks, { source: "", welcomeStamps: -1, expiryDays: 0 }])} className="btn btn-gh"><Icon name="plus" size={14} /> إضافة رابط</button>
          </div>
        </Sec>

        <Sec title="دولة رقم الجوال" req hint="الرمز الافتراضي في حقل الجوال بنموذج الإصدار.">
          <select className={`inp ${errCls(err("settings.countryCode"))}`} {...errA11y(err("settings.countryCode"), errId("settings.countryCode"))} value={s.countryCode} onChange={(e) => setS("countryCode", e.target.value)} aria-label="دولة رقم الجوال">
            {!COUNTRIES.some(([c]) => c === s.countryCode) && <option value={s.countryCode}>{s.countryCode}</option>}
            {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}
          </select>
          <Err msg={err("settings.countryCode")} id={errId("settings.countryCode")} />
        </Sec>

        {/* the consent box is always shown (review 2026-12-21, COPY-4: hiding it issued cards with no consent record,
            while the legal pages promise one for every join); only its texts are editable */}
        <Sec title="الموافقة على الخصوصية" req hint="تظهر خانة الموافقة في كل نموذج إصدار وتُسجَّل الموافقة مع كل انضمام. هنا نصّها، والنص الكامل الذي يظهر عند الضغط عليه.">
          <label className="lb mt-0">نص الموافقة</label>
          <EText value={s.privacyText} onChange={(v) => setS("privacyText", v)} err={err("settings.privacyText")} emoji={false} label="نص الموافقة" />
          <label className="lb">النص الكامل لسياسة الخصوصية</label>
          <EText multiline rows={4} value={s.privacyFullText} onChange={(v) => setS("privacyFullText", v)} err={err("settings.privacyFullText")} emoji={false} label="النص الكامل" maxLength={4000} />
        </Sec>
        <Sec title="زر «أضف إلى Google Wallet» لأندرويد" right={<Tg on={s.googleWalletBtn} onChange={(v) => setS("googleWalletBtn", v)} label="زر Google Wallet" />} />
        <Sec title="زر التثبيت على الشاشة الرئيسية" right={<Tg on={s.pwaBtn} onChange={(v) => setS("pwaBtn", v)} label="زر التثبيت" />} />

            <p className="mb-0.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-mut">الحدود والتحليلات</p>
        <Sec title="الحدود والمكافآت التلقائية">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="lb mt-0">حد الإصدار (0 = بلا حد)</label>
              <Num value={s.maxCards} onChange={(n) => setS("maxCards", n)} label="حد الإصدار" />
            </div>
            {type === "stamp" && (
              <div>
                <label className="lb mt-0">حد الأختام اليومي لكل بطاقة (0 = بلا حد)</label>
                <Num value={s.maxPerDay} onChange={(n) => setS("maxPerDay", n)} label="حد الأختام اليومي" />
              </div>
            )}
            {(type === "stamp" || type === "reward") && (
              <div>
                <label className="lb mt-0">{type === "stamp" ? "أختام عند الإصدار" : "نقاط عند الإصدار"}</label>
                <Num value={s.welcomeStamps} onChange={(n) => setS("welcomeStamps", n)} label="عند الإصدار" />
              </div>
            )}
          </div>
          <label className="mt-3 flex items-center justify-between gap-2 text-sm">
            السماح بالتثبيت عبر رابط يشاركه عميل آخر
            <Tg on={s.installViaLink} onChange={(v) => setS("installViaLink", v)} label="التثبيت عبر رابط مشارك" />
          </label>
        </Sec>

        <Sec title="معرّفات التحليلات" hint="تُحمَّل أدوات القياس على صفحة الإصدار وصفحة البطاقة بعد موافقة العميل عليها (شريط موافقة قصير، ويُحسب تسجيل كل بطاقة جديدة كتحويل).">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                ["ga", "Google Analytics 4", "G-XXXXXXXXXX"],
                ["metaPixel", "Meta Pixel", "123456789012345"],
                ["tiktok", "TikTok Pixel", "CXXXXXXXXXXXXXXX"],
              ] as const
            ).map(([k, l, ph]) => (
              <div key={k}>
                <label className="lb mt-0 en text-start" htmlFor={`an-${k}`}>{l}</label>
                <input id={`an-${k}`} className="inp en" value={s.analytics[k]} placeholder={ph} onChange={(e) => setS("analytics", { ...s.analytics, [k]: e.target.value.replace(/[^\w-]/g, "").slice(0, 40) })} />
              </div>
            ))}
          </div>
        </Sec>
          </div>
        )}
      </div>
    </>
  );
}
