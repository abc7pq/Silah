"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { MapPicker, AddressSearch } from "./MapPicker";
import { NumberField, NumberInput } from "@/components/ui/NumberInput";
import { saveLocation, setLocationActive, deleteLocation, type LocationInput } from "@/app/dashboard/locations/actions";
import { useConfirm } from "@/components/ui/Dialog";

export type LocRow = { id: string; name: string; address: string; lat: number | null; lng: number | null; radius: number; active: boolean; cardIds: string[]; message: string };
export type CardOpt = { id: string; name: string; status: string };

const EMPTY: LocationInput = { name: "", address: "", lat: null, lng: null, radius: 100, active: true, cardIds: [], message: "" };

/** `idle`: switched on but linked to no card, so it sends nothing: «مفعّل» in amber, never «نشط» (QA 2026-12-08). */
function Switch({ on, onChange, label, idle = false }: { on: boolean; onChange: (v: boolean) => void; label: string; idle?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="flex items-center gap-2 text-sm max-md:min-h-11">
      <span className={`tg ${on ? "on" : ""}`} />
      <span className={on ? (idle ? "text-amber-700" : "text-ok") : "text-mut"}>{on ? (idle ? "مفعّل" : "نشط") : "متوقف"}</span>
    </button>
  );
}

function LocationForm({
  initial,
  cards,
  brand,
  onDone,
  onCancel,
  onPreview,
}: {
  initial: LocationInput;
  cards: CardOpt[];
  brand: string;
  onDone: () => void;
  onCancel: () => void;
  onPreview: (msg: string) => void;
}) {
  const [f, setF] = useState<LocationInput>(initial);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const set = <K extends keyof LocationInput>(k: K, v: LocationInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const msgPlaceholder = `مثال: أنت قريب من ${brand || "متجرنا"}! تفضّل بزيارتنا واحصل على ختم إضافي.`;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setErr("أدخل اسم الموقع.");
    if (f.lat === null || f.lng === null) return setErr("حدد الموقع على الخريطة أو أدخل الإحداثيات.");
    if (!Number.isFinite(f.lat) || !Number.isFinite(f.lng)) return setErr("الإحداثيات غير صحيحة.");
    setErr("");
    start(async () => {
      const r = await saveLocation(f);
      if (!r.ok) return setErr(r.error);
      onDone();
    });
  }

  return (
    <form method="post" onSubmit={submit} className="box mt-3 space-y-1" aria-label={initial.id ? "تعديل موقع" : "إضافة موقع"}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="h2">{initial.id ? "تعديل الموقع" : "موقع جديد"}</h2>
        <Switch on={f.active} onChange={(v) => set("active", v)} label="تفعيل الموقع" idle={!f.cardIds.length} />
      </div>
      <label className="lb" htmlFor="loc-name">اسم الموقع *</label>
      <input id="loc-name" value={f.name} onChange={(e) => set("name", e.target.value)} className="inp" placeholder="مثال: فرع العليا" maxLength={80} />
      <label className="lb">العنوان</label>
      <AddressSearch
        value={f.address}
        onChange={(v) => set("address", v)}
        onPick={(h) => setF((x) => ({ ...x, address: h.label, lat: h.lat, lng: h.lng }))}
        placeholder="اكتب العنوان أو الصق رابط خرائط Google"
      />
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="lb" htmlFor="loc-lat">خط العرض</label>
          <NumberField id="loc-lat" decimal min={-90} value={f.lat} onValue={(n) => set("lat", n)} className="inp" placeholder="24.7136" />
        </div>
        <div>
          <label className="lb" htmlFor="loc-lng">خط الطول</label>
          <NumberField id="loc-lng" decimal min={-180} value={f.lng} onValue={(n) => set("lng", n)} className="inp" placeholder="46.6753" />
        </div>
      </div>
      <div className="pt-2">
        <MapPicker
          lat={f.lat !== null && Number.isFinite(f.lat) ? f.lat : null}
          lng={f.lng !== null && Number.isFinite(f.lng) ? f.lng : null}
          radius={f.radius}
          onPick={(lat, lng) => setF((x) => ({ ...x, lat, lng }))}
        />
        <p className="mt-1 text-xs text-mut">اضغط على الخريطة أو اسحب العلامة لضبط الموقع. الدائرة تمثل نطاق الإشعار.</p>
      </div>
      <label className="lb" htmlFor="loc-radius">نطاق الإشعار: <b className="text-navy">{Math.min(1000, Math.max(50, f.radius))} م</b></label>
      <div className="flex items-center gap-3">
        <input type="range" min={50} max={1000} step={10} value={Math.min(1000, Math.max(50, f.radius))} onChange={(e) => set("radius", Number(e.target.value))} className="flex-1 accent-amber-500" aria-label="نطاق الإشعار بالأمتار" />
        {/* the typed number is kept while typing and clamped on leaving the box, with a note (QA 2026-12-08: 100000 silently stayed 520) */}
        <NumberInput id="loc-radius" min={50} max={1000} value={f.radius} onChange={(e) => set("radius", Number(e.target.value) || 0)} onBlur={() => set("radius", Math.min(1000, Math.max(50, f.radius)))} aria-describedby="loc-radius-note" className="inp w-24 py-1.5" />
      </div>
      {(f.radius < 50 || f.radius > 1000) && (
        <p id="loc-radius-note" className="mt-1 text-xs text-amber-700">النطاق بين 50 و1000 متر؛ سيُضبط على {f.radius > 1000 ? 1000 : 50} م.</p>
      )}
      <label className="lb">تطبيق على البطاقات</label>
      {cards.length === 0 ? (
        <p className="text-xs text-mut">لا توجد بطاقات بعد — أنشئ بطاقة أولا لربطها بهذا الموقع.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {cards.map((c) => {
            const on = f.cardIds.includes(c.id);
            return (
              <button
                type="button"
                key={c.id}
                aria-pressed={on}
                onClick={() => set("cardIds", on ? f.cardIds.filter((x) => x !== c.id) : [...f.cardIds, c.id])}
                className={`chip ${on ? "chip-on" : ""}`}
              >
                {on && <Icon name="check" size={13} />}
                {c.name}
              </button>
            );
          })}
        </div>
      )}
      {f.active && cards.length > 0 && !f.cardIds.length && (
        <p className="mt-1.5 text-xs text-amber-700">لن يُرسل هذا الموقع أي إشعار قبل ربطه ببطاقة واحدة على الأقل.</p>
      )}
      <label className="lb" htmlFor="loc-msg">رسالة الإشعار الجغرافي</label>
      <textarea
        id="loc-msg"
        value={f.message}
        onChange={(e) => {
          set("message", e.target.value);
          onPreview(e.target.value);
        }}
        onFocus={() => onPreview(f.message)}
        maxLength={160}
        rows={2}
        className="inp"
        placeholder={msgPlaceholder}
      />
      <div className="text-end text-[11px] text-mut"><span className="en">{f.message.length}/160</span></div>
      {err && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{err}</p>}
      <div className="flex gap-2 pt-2">
        <button disabled={pending} className="btn flex-1">{pending ? "جاري الحفظ…" : initial.id ? "حفظ التعديلات" : "إضافة"}</button>
        <button type="button" onClick={onCancel} className="btn btn-gh">إلغاء</button>
      </div>
    </form>
  );
}

function GeoPreview({ brand, text }: { brand: string; text: string }) {
  return (
    <aside className="flex flex-col items-center border-line bg-white px-4 py-[22px] xl:min-h-[calc(100vh-62px)] xl:border-s">
      <span className="bd bd-ok mb-3">● معاينة شاشة القفل</span>
      <div className="h-[520px] w-[256px] rounded-[40px] bg-[#111827] p-[9px] shadow-xl">
        <div className="relative h-full overflow-hidden rounded-[32px] px-3 pt-10" style={{ background: "linear-gradient(170deg,#1F5A63,#0E3B43)" }}>
          <div className="absolute left-1/2 top-[9px] h-[22px] w-[86px] -translate-x-1/2 rounded-xl bg-[#111827]" />
          <div className="en mt-6 text-center text-[54px] font-light text-white">9:41</div>
          <div className="mt-10 rounded-[14px] bg-white/90 px-3 py-2.5 text-[11.5px] text-ink">
            <div className="mb-0.5 flex justify-between text-[10px] text-mut"><span className="flex items-center gap-1"><Icon name="pin" size={11} />{brand || "اسم النشاط"}</span><span>الآن</span></div>
            {text ? text : <span className="text-mut">اكتب رسالة الإشعار لتظهر هنا</span>}
          </div>
        </div>
      </div>
      <p className="sub mt-3 max-w-[260px] text-center">يظهر الإشعار الجغرافي على شاشة القفل عند اقتراب العميل من الموقع — <b>على iPhone فقط</b> وللبطاقات المضافة إلى المحفظة.</p>
    </aside>
  );
}

export function LocationsClient({ rows, cards, limit, limitMsg, planName, brand }: { rows: LocRow[]; cards: CardOpt[]; limit: number; limitMsg: string; planName: string; brand: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, confirmNode] = useConfirm();
  const [preview, setPreview] = useState(rows.find((r) => r.message)?.message ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const full = rows.length >= limit;
  const cardName = new Map(cards.map((c) => [c.id, c.name]));

  const done = () => {
    setAdding(false);
    setEditing(null);
    router.refresh();
  };

  async function toggle(r: LocRow) {
    setBusy(r.id);
    const res = await setLocationActive(r.id, !r.active);
    setBusy(null);
    if (!res.ok) setErr(res.error);
    router.refresh();
  }
  async function remove(r: LocRow) {
    if (!(await confirm({ title: "حذف الموقع", body: `سيُحذف الموقع «${r.name}» ويتوقف إشعاره الجغرافي. لا يمكن التراجع عن الحذف.`, confirmLabel: "حذف", tone: "danger" }))) return;
    setBusy(r.id);
    const res = await deleteLocation(r.id);
    setBusy(null);
    if (!res.ok) setErr(res.error);
    router.refresh();
  }

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_380px]">
      <main className="px-4 pb-28 pt-5 md:px-[26px]">
        {confirmNode}
        <h1 className="h1 flex flex-wrap items-center gap-2">المواقع <span className="bd bd-bl">إشعار جغرافي حسب نطاق كل موقع</span></h1>
        <p className="sub text-sm">
          باقتك ({planName}) تتيح <b>{limit === 1 ? "موقعًا واحدًا" : `${limit} ${limit <= 10 ? "مواقع" : "موقعًا"}`}</b>، والمستخدم منها: {rows.length}. ضمن نطاق الموقع يرى العميل رسالتك على شاشة القفل.
        </p>
        <hr className="my-4 border-line" />
        {err && <p className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{err}</p>}

        {!adding && (
          <>
            <button
              onClick={() => {
                if (full) return setErr(limitMsg);
                setErr("");
                setEditing(null);
                setAdding(true);
              }}
              className={`btn min-h-10 w-full ${full ? "opacity-70" : ""}`}
              aria-expanded={adding}
            >
              <Icon name="plus" size={16} /> إضافة موقع
            </button>
            {full && <p className="mt-1.5 text-center text-xs text-mut">وصلت إلى الحد الأقصى للمواقع في باقتك.</p>}
          </>
        )}
        {adding && <LocationForm initial={EMPTY} cards={cards} brand={brand} onDone={done} onCancel={() => setAdding(false)} onPreview={setPreview} />}

        {rows.length === 0 && !adding && (
          <div className="box mt-4 grid place-items-center gap-2 py-10 text-center text-sm text-mut">
            <Icon name="pin" size={26} />
            لا توجد مواقع بعد. أضف موقع متجرك لإرسال إشعار عند اقتراب العملاء.
          </div>
        )}

        {rows.map((r) =>
          editing === r.id ? (
            <LocationForm key={r.id} initial={{ ...r }} cards={cards} brand={brand} onDone={done} onCancel={() => setEditing(null)} onPreview={setPreview} />
          ) : (
            <article key={r.id} className={`box mt-3 ${busy === r.id ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <b className="text-navy">{r.name}</b>
                  {r.active && !r.cardIds.some((id) => cardName.has(id)) && (
                    <button type="button" onClick={() => { setAdding(false); setEditing(r.id); setPreview(r.message); }} className="bd bd-am ms-2 align-middle" data-testid="location-unlinked" title="لا يُرسل هذا الموقع أي إشعار قبل ربطه ببطاقة">
                      لا يعمل · اربطه ببطاقة
                    </button>
                  )}
                  <div className="sub mt-0 truncate">{r.address || "بدون عنوان"}</div>
                </div>
                <span className="flex items-center gap-2">
                  <Switch on={r.active} onChange={() => toggle(r)} label={`تفعيل ${r.name}`} idle={!r.cardIds.some((id) => cardName.has(id))} />
                  <button onClick={() => { setAdding(false); setEditing(r.id); setPreview(r.message); }} className="chip justify-center p-1.5 max-md:min-h-11 max-md:min-w-11" title="تعديل" aria-label={`تعديل ${r.name}`}><Icon name="edit" size={15} /></button>
                  <button onClick={() => remove(r)} className="chip justify-center p-1.5 text-bad max-md:min-h-11 max-md:min-w-11" title="حذف" aria-label={`حذف ${r.name}`}><Icon name="trash" size={15} /></button>
                </span>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
                {r.lat !== null && r.lng !== null ? (
                  <MapPicker lat={r.lat} lng={r.lng} radius={r.radius} height={180} />
                ) : (
                  <div className="grid h-[180px] place-items-center rounded-xl border border-dashed border-line text-xs text-mut">لم يُحدد الموقع على الخريطة بعد</div>
                )}
                <dl className="space-y-2 text-xs">
                  <div><dt className="text-mut">الإحداثيات</dt><dd className="en">{r.lat !== null && r.lng !== null ? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}` : "—"}</dd></div>
                  <div><dt className="text-mut">نطاق الإشعار</dt><dd>{r.radius} م</dd></div>
                  <div>
                    <dt className="text-mut">البطاقات</dt>
                    <dd className="mt-1 flex flex-wrap gap-1">
                      {r.cardIds.filter((id) => cardName.has(id)).length ? r.cardIds.filter((id) => cardName.has(id)).map((id) => <span key={id} className="bd bd-gr">{cardName.get(id)}</span>) : <span className="text-amber-800">لم تُربط بطاقات: لن يصل إشعار هذا الموقع لأحد</span>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-mut">الرسالة</dt>
                    <dd>{r.message ? <button onClick={() => setPreview(r.message)} className="text-start underline decoration-dotted max-md:min-h-11">«{r.message}{"⁠"}»</button> : <span className="text-mut">بدون رسالة</span>}</dd>
                  </div>
                </dl>
              </div>
            </article>
          ),
        )}
      </main>
      <GeoPreview brand={brand} text={preview} />
    </div>
  );
}
