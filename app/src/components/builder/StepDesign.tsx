"use client";
import { easeGradient } from "@/lib/easeGradient";
import { useEffect, useRef, useState } from "react";
import { mentionsOtherCount, retargetCount } from "@/lib/countMentions";
import { Icon } from "@/components/Icon";
import { offerText, type Design } from "@/lib/cardModel";
import { STAMP_ICON_LIST, StampIcon } from "./stampIcons";
import { ColorField, EText, ImageUpload, Sec, Tg, processImage } from "./ui";
import { textContrastIssue } from "@/components/ui/color";
import type { Ctx } from "./types";
import { PlanLock } from "@/components/dash/PlanLock";
import { usePlanFeatures } from "@/components/dash/usePlanFeatures";

const STRIPS = ["coffee", "bakery", "restaurant", "flowers", "beauty", "spa", "barber", "gym", "tpl-pizza", "tpl-juice", "tpl-carwash", "tpl-pharmacy", "tpl-books", "tpl-cinema"];

const PALETTES: { name: string; c: Partial<Design> }[] = [
  { name: "صِلة", c: { bg: "#0E3B43", text: "#FFFFFF", stampBg: "#12434B", outline: "#FFFFFF", stampOn: "#D9A441", stampOff: "#5E8A8E", stripBg: "#1F7A74" } },
  { name: "قهوة", c: { bg: "#2B1A12", text: "#FFF7ED", stampBg: "#3A2418", outline: "#E8C27A", stampOn: "#D9A441", stampOff: "#A8A29E", stripBg: "#4A2E20" } },
  { name: "نعناع", c: { bg: "#134E4A", text: "#F0FDFA", stampBg: "#0F3D3A", outline: "#99F6E4", stampOn: "#5EEAD4", stampOff: "#5F8F8A", stripBg: "#115E59" } },
  { name: "ورد", c: { bg: "#831843", text: "#FFF1F2", stampBg: "#5F1131", outline: "#FBCFE8", stampOn: "#F9A8D4", stampOff: "#C08497", stripBg: "#9D174D" } },
  { name: "فاتح", c: { bg: "#FFFFFF", text: "#0E3B43", stampBg: "#F1F5F9", outline: "#CBD5E1", stampOn: "#0E3B43", stampOff: "#94A3B8", stripBg: "#E2E8F0" } },
  { name: "ليلي", c: { bg: "#111827", text: "#F9FAFB", stampBg: "#1F2937", outline: "#E5E7EB", stampOn: "#FACC15", stampOff: "#6B7280", stripBg: "#1F2937" } },
];

function IconPicker({ label, value, onChange, d }: { label: string; value: string; onChange: (v: string) => void; d: Design }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, [open]);
  const list = STAMP_ICON_LIST.filter((i) => !q.trim() || `${i.label} ${i.kw} ${i.name}`.toLowerCase().includes(q.trim().toLowerCase()));
  const uploaded = value.startsWith("data:");
  return (
    <div className="relative" ref={ref}>
      <div className="kl mb-1.5">{label}</div>
      <div className="flex items-center gap-2.5 rounded-md border border-line bg-white p-2">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-[1.5px]" style={{ background: d.stampBg, borderColor: d.outline, color: label.includes("غير") ? d.stampOff : d.stampOn }}>
          <StampIcon name={value} size={20} />
        </span>
        <div className="flex flex-1 flex-wrap gap-1.5">
          <button type="button" onClick={() => setOpen(!open)} className="chip" data-testid={`pick-${label}`}>
            <Icon name="search" size={13} /> المكتبة
          </button>
          <label className="chip cursor-pointer">
            <Icon name="upload" size={13} /> PNG
            <input
              type="file"
              accept="image/png,image/webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  setErr("");
                  onChange(await processImage(f, { maxW: 200, maxH: 200, minW: 200, minH: 200, maxBytes: 3_000_000, fit: "contain", format: "png" }));
                } catch (x) {
                  setErr((x as Error).message);
                }
              }}
            />
          </label>
          {uploaded && <button type="button" className="chip text-bad" onClick={() => onChange("star")}>إزالة الصورة</button>}
        </div>
      </div>
      <p className="mt-1 text-[11px] text-mut">PNG بخلفية شفافة · 200×200 على الأقل · حتى 3 ميجابايت</p>
      {err && <p className="mt-1 text-[11.5px] text-bad">{err}</p>}
      {open && (
        <div className="absolute inset-x-0 top-[96px] z-30 rounded-xl border border-line bg-white p-2.5 shadow-xl">
          <input autoFocus className="inp mb-2 py-2" placeholder="ابحث: قهوة، سيارة، pizza…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث في الأيقونات" />
          <div className="grid max-h-[220px] grid-cols-7 gap-1.5 overflow-y-auto sm:grid-cols-9">
            {list.map((i) => (
              <button
                type="button"
                key={i.name}
                title={i.label}
                aria-label={i.label}
                onClick={() => {
                  onChange(i.name);
                  setOpen(false);
                }}
                className={`grid aspect-square place-items-center rounded-lg border ${value === i.name ? "border-navy bg-navy text-amber" : "border-line text-ink hover:border-navy/40"}`}
              >
                <StampIcon name={i.name} size={18} />
              </button>
            ))}
            {list.length === 0 && <p className="col-span-full py-4 text-center text-xs text-mut">لا توجد أيقونة بهذا الاسم</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The card's text colour against its background and its strip colour (the strip text sits on a stripBg → bg gradient
 * when there is no image): a visible, non-blocking line under the colours when it reads below 4.5:1, with a one-tap
 * readable suggestion (review 2026-12-21C, A11Y-3). The same text colour is used on the card page, the join page and
 * the kiosk greeting.
 */
function ContrastNote({ d, onFix }: { d: Design; onFix: (c: string) => void }) {
  const issue = textContrastIssue(d);
  if (!issue) return null;
  return (
    <div role="note" className="mt-2 rounded-lg bg-amber-soft px-3 py-2 text-[12.5px] leading-6 text-navy" data-testid="contrast-note">
      <p>
        النص صعب القراءة على {issue.where} (<bdi className="en">{issue.ratio.toFixed(1)}:1</bdi>، والمطلوب <bdi className="en">4.5:1</bdi> على الأقل).{" "}
        {issue.suggest ? "" : "غيّر لون النص أو إحدى الخلفيتين حتى يقرأه العملاء بسهولة."}
      </p>
      {issue.suggest && (
        <button type="button" onClick={() => onFix(issue.suggest!)} className="chip mt-1.5" data-testid="contrast-fix">
          <i className="h-3.5 w-3.5 rounded-full border border-line" style={{ background: issue.suggest }} aria-hidden="true" />
          استخدم لونًا مقروءًا للنص
        </button>
      )}
    </div>
  );
}

export function StepDesign({ ctx }: { ctx: Ctx }) {
  const { cfg, setD, upd } = ctx;
  const d = cfg.design;
  // round 22: phones show 1–12 (the usual counts) and «أكثر…» for 13–30; a card already above 12 shows them all
  const [allCounts, setAllCounts] = useState(false);
  const showAll = allCounts || d.stampCount > 12;
  // «أسماء حقول مخصصة على البطاقة» is a Grow+ feature: saved names keep showing, editing is locked (server enforces too)
  const features = usePlanFeatures();
  const lockFieldNames = !!features && !features.includes("custom_fields");
  const grid = cfg.type === "stamp" || cfg.type === "multipass";
  return (
    <>
      <h1 className="h1">التصميم</h1>
      <p className="sub">شكل البطاقة في المحفظة ونموذج الإصدار. المعاينة تتحدث فورًا<span className="md:hidden">؛ اضغط «معاينة» لتراها</span>.</p>
      <div className="box mt-3 px-4 py-1">
        {cfg.type === "stamp" && (
          <Sec title="عدد الأختام" hint="عدد الأختام اللازمة للحصول على المكافأة.">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="عدد الأختام">
              {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                <button
                  type="button"
                  key={n}
                  role="radio"
                  aria-checked={d.stampCount === n}
                  data-count={n}
                  onClick={() => {
                    // the template's texts follow the new count («اجمع 10 أختام» → «اجمع 8 أختام», «العاشرة» → «الثامنة»)
                    const from = d.stampCount;
                    if (from === n) return;
                    upd({
                      ...cfg,
                      name: retargetCount(cfg.name, from, n),
                      design: { ...cfg.design, stampCount: n, offerText: retargetCount(d.offerText, from, n) },
                      info: { ...cfg.info, description: retargetCount(cfg.info.description, from, n) },
                    });
                  }}
                  className={`en grid h-9 w-9 max-md:h-11 max-md:w-11 place-items-center rounded-full border text-[13px] font-semibold transition ${n > 12 && !showAll ? "max-md:hidden" : ""} ${d.stampCount === n ? "border-navy bg-navy text-amber" : "border-line bg-white text-ink hover:border-navy/40"}`}
                >
                  {n}
                </button>
              ))}
              {!showAll && (
                <button type="button" onClick={() => setAllCounts(true)} className="chip h-11 md:hidden" data-testid="more-counts">
                  أكثر…
                </button>
              )}
            </div>
            {/* the texts still name another count (e.g. «القهوة العاشرة» on a 6-stamp card): remind before it is published */}
            {[cfg.name, d.offerText, cfg.info.description].some((t) => mentionsOtherCount(t, d.stampCount)) && (
              <p role="note" className="mt-2 rounded-lg bg-amber-soft px-3 py-2 text-[12.5px] leading-6 text-navy" data-testid="count-text-note">
                عدد الأختام الآن {d.stampCount}، لكن اسم البطاقة أو نص العرض أو الوصف يذكر عددًا آخر. عدّلها حتى لا تتناقض البطاقة مع نفسها.
              </p>
            )}
          </Sec>
        )}
        {grid && (
          <Sec title="الختم المفعّل وغير المفعّل" hint="اختر أيقونة من المكتبة أو ارفع صورة PNG خاصة بك.">
            <div className="grid gap-3 md:grid-cols-2">
              <IconPicker label="الختم المفعّل" value={d.stampIconOn} onChange={(v) => setD("stampIconOn", v)} d={d} />
              <IconPicker label="الختم غير المفعّل" value={d.stampIconOff} onChange={(v) => setD("stampIconOff", v)} d={d} />
            </div>
          </Sec>
        )}
        <Sec title="الشعار والأيقونة" hint="PNG بخلفية شفافة. تُصغَّر الصور الكبيرة تلقائيًا.">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="kl mb-1">الشعار</div>
              <ImageUpload label="الشعار" hint="480×150" value={d.logo} onChange={(v) => setD("logo", v)} spec={{ maxW: 480, maxH: 150, fit: "contain", format: "png" }} testId="logo-upload" />
            </div>
            <div>
              <div className="kl mb-1">الأيقونة (الإشعارات والمحفظة)</div>
              <ImageUpload label="الأيقونة" hint="512×512" value={d.pushIcon} onChange={(v) => setD("pushIcon", v)} spec={{ maxW: 512, maxH: 512, fit: "cover", format: "png" }} />
            </div>
          </div>
        </Sec>
        <Sec title="خلفية الشريط" hint="الصورة خلف الأختام. المقاس المناسب 1125×432 بكسل.">
          <div className="mb-2 grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            <button
              type="button"
              onClick={() => setD("stripImage", "")}
              className={`grid h-12 place-items-center rounded-lg border text-[11px] ${!d.stripImage ? "border-navy ring-2 ring-navy/25" : "border-line"}`}
              style={{ background: easeGradient("135deg", d.stripBg, d.bg), color: d.text }}
            >
              لون فقط
            </button>
            {STRIPS.map((sm) => {
              const src = `/samples/${sm}.svg`;
              return (
                <button
                  type="button"
                  key={sm}
                  onClick={() => setD("stripImage", src)}
                  className={`h-12 rounded-lg border bg-cover bg-center ${d.stripImage === src ? "border-navy ring-2 ring-navy/30" : "border-line"}`}
                  style={{ backgroundImage: `url(${src})` }}
                  aria-label={`خلفية ${sm}`}
                />
              );
            })}
          </div>
          <ImageUpload label="ارفع صورة" hint="1125×432" value={d.stripImage.startsWith("data:") ? d.stripImage : ""} onChange={(v) => setD("stripImage", v)} spec={{ maxW: 1125, maxH: 432, fit: "cover", format: "jpeg" }} h={64} />
        </Sec>
        <Sec title="الألوان">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {PALETTES.map((p) => (
              <button type="button" key={p.name} onClick={() => upd({ ...cfg, design: { ...d, ...p.c } })} className="chip" title={`نمط ${p.name}`}>
                <span className="flex">
                  {[p.c.bg, p.c.stampOn, p.c.stripBg].map((c, i) => (
                    <i key={i} className="-ms-1 h-3.5 w-3.5 rounded-full border border-white first:ms-0" style={{ background: c }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
          {(
            [
              ["bg", "خلفية البطاقة"],
              ["text", "النص"],
              ["stampBg", "خلفية الختم"],
              ["outline", "إطار الختم"],
              ["stampOn", "الختم المفعّل"],
              ["stampOff", "الختم غير المفعّل"],
              ["stripBg", "خلفية الشريط"],
            ] as const
          ).map(([k, l]) => (
            <ColorField key={k} label={l} value={d[k]} onChange={(v) => setD(k, v)} />
          ))}
          <ContrastNote d={d} onFix={(c) => setD("text", c)} />
        </Sec>
        <Sec title="نص العرض فوق الصورة">
          <EText value={d.offerText} onChange={(v) => setD("offerText", v)} label="نص العرض" maxLength={60} placeholder={offerText({ ...cfg, design: { ...d, offerText: "" } }) || "مثال: كل 1 ر.س = 1 نقطة"} />
          <p className="kl mt-1">جملة قصيرة تشرح العرض على شريط الصورة. اتركها فارغة لتظهر الجملة التلقائية حسب إعدادات البطاقة.</p>
        </Sec>
        <Sec title="أسماء الحقول على البطاقة">
          {lockFieldNames ? (
            <>
              <div className="grid grid-cols-2 gap-2.5" data-testid="field-names-locked">
                {([["الحقل الأول", d.labelLeft], ["الحقل الثاني", d.labelRight]] as const).map(([k, v]) => (
                  <div key={k}>
                    <div className="kl mb-1">{k}</div>
                    <div className="inp flex items-center bg-canvas text-mut" aria-label={k} aria-readonly="true" role="textbox">{v || "—"}</div>
                  </div>
                ))}
              </div>
              <PlanLock feature="custom_fields" className="mt-2.5" />
            </>
          ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="kl mb-1">الحقل الأول</div>
              <EText value={d.labelLeft} onChange={(v) => setD("labelLeft", v)} label="الحقل الأول" maxLength={30} />
            </div>
            <div>
              <div className="kl mb-1">الحقل الثاني</div>
              <EText value={d.labelRight} onChange={(v) => setD("labelRight", v)} label="الحقل الثاني" maxLength={30} />
              {d.labelLeft.trim() && d.labelLeft.trim() === d.labelRight.trim() && <p className="mt-1 text-xs text-bad">الحقلان يحملان الاسم نفسه، وكل حقل يعرض معلومة مختلفة.</p>}
            </div>
          </div>
          )}
        </Sec>
        <Sec title="إظهار الشعار في نموذج الإصدار" right={<Tg on={d.showLogoOnForm} onChange={(v) => setD("showLogoOnForm", v)} label="إظهار الشعار" />} />
        <Sec title="لون الخلفية في نموذج الإصدار" right={<Tg on={d.showBgOnForm} onChange={(v) => setD("showBgOnForm", v)} label="لون الخلفية" />} />
      </div>
    </>
  );
}
