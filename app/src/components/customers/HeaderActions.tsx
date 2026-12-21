"use client";
import { PHONE_SCIENTIFIC_TEXT } from "./phoneInput";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { addCustomerAction, importCustomers, setExportMaskPhones } from "@/app/dashboard/customers/actions";
import { ActivateLink } from "./ActivateLink";
import { cleanName } from "@/lib/phone";
import { importCellProblem } from "@/lib/birthday";
import { Modal } from "./Modal";
import { cardOptSuffix, type CardOpt } from "./CustomerTable";
import { ACTION_FAILED, attempt } from "@/components/ui/States";

/** A file saved by Excel as "CSV" on an Arabic Windows is Windows-1256, not UTF-8: read it as UTF-8 when it is valid
 *  UTF-8, otherwise as Windows-1256, so the names are not garbled (review 2026-12-19, L16). */
export function decodeCsv(buf: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1256").decode(buf);
  }
}

/* ---------- CSV parsing (RFC 4180-ish: quotes, escaped quotes, , ; or tab) ---------- */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const first = t.split(/\r?\n/)[0] ?? "";
  const delim = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

const TARGETS = [
  { key: "name", label: "الاسم", required: true, guess: /^(name|full ?name|customer|الاسم|اسم)/i },
  { key: "phone", label: "الجوال", required: true, guess: /(phone|mobile|tel|جوال|الجوال|هاتف|رقم)/i },
  { key: "email", label: "البريد", required: false, guess: /(e-?mail|بريد)/i },
  { key: "birthday", label: "تاريخ الميلاد", required: false, guess: /(birth|dob|ميلاد)/i },
  { key: "gender", label: "الجنس", required: false, guess: /(gender|sex|جنس)/i },
] as const;
type TKey = (typeof TARGETS)[number]["key"];

type ImportRes = Awaited<ReturnType<typeof importCustomers>>;

function ImportModal({ open, onClose, cards }: { open: boolean; onClose: () => void; cards: CardOpt[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [file, setFile] = useState("");
  const [data, setData] = useState<string[][]>([]);
  const [map, setMap] = useState<Record<TKey, number>>({ name: -1, phone: -1, email: -1, birthday: -1, gender: -1 });
  // imported customers without a card cannot join from the public link by themselves (review 2026-12-19B, M1): the
  // active card is preselected
  const defaultCard = cards.find((c) => c.active)?.id ?? "";
  const [cardId, setCardId] = useState(defaultCard);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<ImportRes | null>(null);
  const head = data[0] ?? [];
  const body = data.slice(1);

  const reset = () => { setFile(""); setData([]); setErr(""); setRes(null); setCardId(defaultCard); };
  async function onFile(f: File | undefined) {
    setErr(""); setRes(null);
    if (!f) return;
    if (f.size > 2_000_000) return setErr("حجم الملف أكبر من 2 ميغابايت");
    const rows = parseCsv(decodeCsv(await f.arrayBuffer()));
    if (rows.length < 2) return setErr("الملف فارغ أو لا يحتوي على صف عناوين وبيانات");
    setFile(f.name);
    setData(rows);
    const h = rows[0];
    const m = { name: -1, phone: -1, email: -1, birthday: -1, gender: -1 } as Record<TKey, number>;
    for (const t of TARGETS) m[t.key] = h.findIndex((x, i) => t.guess.test(x) && !Object.values(m).includes(i));
    setMap(m);
  }
  const mapped = body.map((r) => Object.fromEntries(TARGETS.map((t) => [t.key, map[t.key] >= 0 ? r[map[t.key]] ?? "" : ""])) as Record<TKey, string>);
  const missing = TARGETS.filter((t) => t.required && map[t.key] < 0).map((t) => t.label);

  return (
    <Modal open={open} onClose={() => { onClose(); reset(); }} title="استيراد العملاء من CSV" width={720}>
      {!res && (
        <>
          <p className="sub mb-3">ملف CSV بصف عناوين في الأعلى. الأعمدة المدعومة: الاسم، الجوال، البريد، تاريخ الميلاد (يوم/شهر أو يوم/شهر/سنة)، الجنس. يتم تجاهل الأرقام المكررة.</p>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-surface px-4 py-6 text-sm text-mut hover:border-navy">
            <Icon name="upload" />
            {file ? <span className="text-navy">{file} — {body.length} صف</span> : "اختر ملف CSV"}
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="import-file" />
          </label>
          {err && <p className="mt-2 text-sm text-bad">{err}</p>}
          {data.length > 1 && (
            <>
              <h3 className="h2 mt-4">ربط الأعمدة</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-5">
                {TARGETS.map((t) => (
                  <div key={t.key}>
                    <label className="kl">{t.label}{t.required ? " *" : ""}</label>
                    <select className="inp mt-1 py-2" value={map[t.key]} onChange={(e) => setMap({ ...map, [t.key]: Number(e.target.value) })} aria-label={`عمود ${t.label}`}>
                      <option value={-1}>— لا شيء —</option>
                      {head.map((h, i) => <option key={i} value={i}>{h || `عمود ${i + 1}`}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <h3 className="h2 mt-4">معاينة (أول 5 صفوف)</h3>
              <div className="mt-2 overflow-x-auto">
                <table className="tbl text-xs">
                  <thead><tr>{TARGETS.map((t) => <th key={t.key}>{t.label}</th>)}</tr></thead>
                  <tbody>
                    {mapped.slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        {TARGETS.map((t) => {
                          // a missing required cell or a value the import would drop (bad e-mail / birthday) is marked here
                          const problem = t.required && !r[t.key] ? "مطلوب" : importCellProblem(t.key, r[t.key] ?? "");
                          return (
                            <td key={t.key} className={problem ? "bg-bad-soft" : ""} title={problem || undefined}>
                              {r[t.key] || "—"}
                              {problem && <span className="block text-[10px] text-bad">{problem}</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <label className="lb" htmlFor="imp-card">إصدار بطاقة للعملاء المستوردين (اختياري)</label>
              <select id="imp-card" className="inp" value={cardId} onChange={(e) => setCardId(e.target.value)}>
                <option value="">بدون إصدار بطاقة</option>
                {cards.map((c) => <option key={c.id} value={c.id} disabled={c.status === "paused"}>{c.name}{c.status === "paused" ? " (موقوفة مؤقتًا)" : c.active ? "" : " (تجريبية — 10 بطاقات فقط حتى التفعيل)"}</option>)}
              </select>
              <p className="sub mt-1">العملاء بدون بطاقة لا يستطيعون الانضمام من الرابط بأنفسهم؛ تُصدر بطاقتهم من هنا أو من ملف العميل.</p>
              {missing.length > 0 && <p className="mt-3 text-sm text-amber-700">اربط عمود: {missing.join("، ")} لإكمال الاستيراد.</p>}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  className="btn flex-1"
                  onClick={() => {
                    if (missing.length) return setErr(`اربط عمود: ${missing.join("، ")}`);
                    start(async () => {
                      const r = await attempt(importCustomers(mapped, cardId || undefined));
                      if (!r) return setErr(ACTION_FAILED);
                      setRes(r);
                      router.refresh();
                    });
                  }}
                >
                  {pending ? "جاري الاستيراد…" : `استيراد ${body.length} صف`}
                </button>
                <button type="button" className="btn btn-gh" onClick={reset}>ملف آخر</button>
              </div>
            </>
          )}
        </>
      )}
      {res && (
        <div data-testid="import-result">
          {"error" in res && res.error ? (
            <p className="text-bad">{res.error}</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-4">
              <div className="box"><div className="kv text-ok">{res.created}</div><div className="kl">عميل جديد</div></div>
              <div className="box"><div className="kv">{res.duplicates}</div><div className="kl">مكرر (تم تجاهله)</div></div>
              <div className="box"><div className="kv text-bad">{res.invalid}</div><div className="kl">صف غير صالح</div></div>
              <div className="box"><div className="kv">{res.issued}</div><div className="kl">بطاقة صادرة</div></div>
            </div>
          )}
          {res.scientificRows?.length > 0 && <p className="mt-3 text-xs text-amber-700" role="alert" data-testid="import-scientific">{PHONE_SCIENTIFIC_TEXT}. الصفوف: {res.scientificRows.join("، ")}</p>}
          {res.invalidRows.length > 0 && <p className="mt-3 text-xs text-mut">صفوف ينقصها الاسم أو رقم جوال صحيح: {res.invalidRows.join("، ")}</p>}
          {res.droppedCount > 0 && (
            <div className="mt-3 text-xs text-amber-700" data-testid="import-dropped">
              <p>حُفظ {res.droppedCount} عميل بدون قيمة غير صحيحة (البريد أو تاريخ الميلاد). صحّحها من ملف العميل:</p>
              <p className="mt-1 text-mut">{res.dropped.join("، ")}{res.droppedCount > res.dropped.length ? "…" : ""}</p>
            </div>
          )}
          {res.issueErrors.map((e) => <p key={e} className="mt-2 text-sm text-amber-700" role="alert">{e} <ActivateLink cardId={res.activate} /></p>)}
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn" onClick={() => { onClose(); reset(); }}>تم</button>
            <button type="button" className="btn btn-gh" onClick={reset}>استيراد ملف آخر</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function AddModal({ open, onClose, cards }: { open: boolean; onClose: () => void; cards: CardOpt[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ id: string; name: string; warning: string; activate: string } | null>(null);
  const [key, setKey] = useState(0);

  return (
    <Modal open={open} onClose={() => { onClose(); setDone(null); setErr(""); }} title="إضافة عميل" width={520}>
      {done && (
        <div className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">
          تمت إضافة <bdi>{done.name}</bdi>. <Link href={`/dashboard/customers/${done.id}`} className="underline">فتح الملف</Link>
          {done.warning && <div className="mt-1 text-amber-700" role="alert">{done.warning} <ActivateLink cardId={done.activate} /></div>}
        </div>
      )}
      <form method="post"
        key={key}
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          setErr("");
          start(async () => {
            const r = await attempt(addCustomerAction({
              name: String(fd.get("name") ?? ""),
              phone: String(fd.get("phone") ?? ""),
              email: String(fd.get("email") ?? ""),
              birthday: String(fd.get("birthday") ?? ""),
              gender: String(fd.get("gender") ?? ""),
              marketing: fd.get("marketing") === "on",
              cardId: String(fd.get("cardId") ?? ""),
            }));
            if (!r) return setErr(ACTION_FAILED);
            if ("error" in r && r.error) return setErr(r.error);
            if ("id" in r && r.id) {
              setDone({ id: r.id, name: cleanName(String(fd.get("name") ?? "")), warning: r.warning ?? "", activate: r.activate ?? "" });
              setKey((k) => k + 1);
              router.refresh();
            }
          });
        }}
        className="grid gap-x-3 sm:grid-cols-2"
      >
        <div><label className="lb" htmlFor="ac-name">الاسم *</label><input id="ac-name" dir="auto" name="name" required maxLength={120} autoComplete="off" className="inp" /></div>
        <div><label className="lb" htmlFor="ac-phone">الجوال *</label><input id="ac-phone" type="tel" inputMode="tel" autoComplete="off" name="phone" required placeholder="05xxxxxxxx" className="inp en text-end" dir="ltr" /></div>
        <div><label className="lb" htmlFor="ac-email">البريد</label><input id="ac-email" name="email" type="email" className="inp en" dir="ltr" /></div>
        <div><label className="lb" htmlFor="ac-bday">تاريخ الميلاد</label><input id="ac-bday" name="birthday" placeholder="يوم/شهر أو يوم/شهر/سنة، مثل 14/03/1995" className="inp en" /></div>
        <div>
          <label className="lb" htmlFor="ac-gender">الجنس</label>
          <select id="ac-gender" name="gender" className="inp"><option value="">غير محدد</option><option value="m">ذكر</option><option value="f">أنثى</option></select>
        </div>
        <div>
          <label className="lb" htmlFor="ac-card">إصدار بطاقة</label>
          <select id="ac-card" name="cardId" className="inp" defaultValue={cards.find((c) => c.active)?.id ?? ""}>
            <option value="">بدون بطاقة</option>
            {cards.map((c) => <option key={c.id} value={c.id} disabled={c.status === "paused"}>{c.name}{cardOptSuffix(c)}</option>)}
          </select>
        </div>
        {/* 2026-12-20 (owner): the offers are part of having a card; untick only if the customer asked for none */}
        <label className="mt-3 flex min-h-11 items-center gap-2.5 text-sm sm:col-span-2">
          <input type="checkbox" name="marketing" defaultChecked className="h-5 w-5 shrink-0 accent-navy" /> يستلم العروض والرسائل التسويقية (أزل العلامة إذا طلب العميل ألّا تصله)
        </label>
        {err && <p className="mt-3 text-sm text-bad sm:col-span-2">{err}</p>}
        <div className="mt-4 flex gap-2 sm:col-span-2">
          <button className="btn flex-1">{pending ? "جاري الإضافة…" : "إضافة"}</button>
          <button type="button" className="btn btn-gh" onClick={() => { onClose(); setDone(null); setErr(""); }}>إغلاق</button>
        </div>
      </form>
    </Modal>
  );
}

/** Export dialog: what will be exported + the merchant setting «إخفاء أرقام الجوال في التصدير» (saved, default off). */
function ExportModal({ open, onClose, href, count, maskPhones }: { open: boolean; onClose: () => void; href: string; count: number; maskPhones: boolean }) {
  const [mask, setMask] = useState(maskPhones);
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="تصدير العملاء (CSV)" width={460}>
      <p className="text-sm">
        {count ? <>سيُصدَّر <b className="en">{count}</b> عميل مطابق للبحث والفلاتر الحالية، مع عمود المصدر بالعربية بجانب قيمته الأصلية.</> : "لا يوجد عملاء مطابقون للفلاتر الحالية؛ سيحتوي الملف على صف العناوين فقط."}
      </p>
      <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-line p-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 accent-navy"
          checked={mask}
          disabled={pending}
          data-testid="export-mask"
          onChange={(e) => {
            const on = e.target.checked;
            setMask(on);
            setErr("");
            start(async () => {
              if (!(await attempt(setExportMaskPhones(on)))) {
                setMask(!on);
                setErr("تعذّر حفظ الإعداد. تحقّق من الاتصال ثم أعد المحاولة.");
              }
            });
          }}
        />
        <span>
          <b className="font-semibold text-navy">إخفاء أرقام الجوال في التصدير</b>
          <span className="mt-0.5 block text-xs leading-6 text-mut">
            عند التفعيل تظهر الأرقام في الملف هكذا: <bdi dir="ltr" className="en">+966 57 *** 0029</bdi>. يُحفظ هذا الإعداد لكل عمليات التصدير، ولا يؤثر على عرض الأرقام كاملة في لوحة التحكم.
          </span>
        </span>
      </label>
      {pending && <p className="mt-2 text-xs text-mut" role="status">جاري حفظ الإعداد…</p>}
      {err && <p className="mt-2 text-xs text-bad" role="alert">{err}</p>}
      <div className="mt-4 flex gap-2">
        <a href={href} className={`btn flex-1 ${pending ? "pointer-events-none opacity-60" : ""}`} aria-disabled={pending} onClick={() => setTimeout(onClose, 300)} data-testid="export-download">
          <Icon name="download" size={15} /> تنزيل ملف CSV
        </a>
        <button type="button" className="btn btn-gh" onClick={onClose}>إلغاء</button>
      </div>
    </Modal>
  );
}

export function HeaderActions({ exportHref, exportCount, maskPhones, cards }: { exportHref: string; exportCount: number; maskPhones: boolean; cards: CardOpt[] }) {
  const [m, setM] = useState<null | "import" | "add" | "export">(null);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-white" onClick={() => setM("export")} title="تصدير النتائج الحالية (CSV)">
        <Icon name="download" size={15} /> تصدير
      </button>
      <button type="button" className="btn btn-white" onClick={() => setM("import")}>
        <Icon name="upload" size={15} /> استيراد
      </button>
      <button type="button" className="btn" onClick={() => setM("add")}>
        <Icon name="plus" size={15} /> إضافة عملاء
      </button>
      <ExportModal open={m === "export"} onClose={() => setM(null)} href={exportHref} count={exportCount} maskPhones={maskPhones} />
      <ImportModal open={m === "import"} onClose={() => setM(null)} cards={cards} />
      <AddModal open={m === "add"} onClose={() => setM(null)} cards={cards} />
    </div>
  );
}
