"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { PageHead } from "@/components/dash/ui";
import { PlanLock } from "@/components/dash/PlanLock";
import { exportJson, parseGraph, parseImport } from "./model";
import { Modal, RunDialog, TAP, untilTime, useToast, type CustomerOpt } from "./ui";
import { fmtRiyadhShort } from "@/lib/pushRules";
import { DEV_TOOLS } from "@/components/ui/devTools";
import { fixTanween } from "@/lib/cardModel";
import { AUTOMATION_LOCK, AUTOMATION_PLAN } from "./ui";

type Row = { id: string; name: string; triggers: number; status: string; enabled: boolean; createdAt: string; created: string; waiting: number; nextAt: string | null };

const runsWord = (n: number) => (n === 1 ? "تشغيل واحد" : n === 2 ? "تشغيلان" : n <= 10 ? `${n} تشغيلات` : `${n} تشغيلا`);

/** «في الانتظار» marker: waiting runs + the next wake-up (relative + dd/mm HH:MM Riyadh), linking to the editor log. */
function WaitingMarker({ r }: { r: Row }) {
  if (!r.waiting) return null;
  const next = r.nextAt ? new Date(r.nextAt) : null;
  return (
    <Link
      href={`/dashboard/automations/${r.id}?log=1`}
      className="relative inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg border border-amber/40 bg-amber-soft px-2 py-1 text-[11.5px] leading-snug text-amber-900 hover:border-amber max-md:min-h-11"
      data-testid="waiting-marker"
      title={`${runsWord(r.waiting)} في الانتظار${next ? ` — التالي ${fmtRiyadhShort(next)} بتوقيت الرياض` : ""} — عرض السجل`}
    >
      <AIconClock />
      <b className="font-semibold">في الانتظار · {r.waiting}</b>
      {next && (
        <span className="text-amber-800" suppressHydrationWarning>
          التالي {untilTime(next)} · <span className="en" dir="ltr">{fmtRiyadhShort(next)}</span>
        </span>
      )}
      <span className="sr-only">{next ? " بتوقيت الرياض" : ""} — عرض السجل</span>
    </Link>
  );
}
const AIconClock = () => (
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);

export function statusPill(status: string, enabled: boolean, locked = false) {
  if (!enabled) return <span className="bd bd-gr">متوقفة</span>;
  // switched on, but the plan does not run automations: say so instead of a green «مفعّلة»
  if (locked) return <span className="bd bd-am" data-testid="automation-locked-pill">متوقفة · تحتاج باقة {AUTOMATION_PLAN}</span>;
  return status === "active" ? <span className="bd bd-ok">مفعّلة</span> : <span className="bd bd-red">تحتاج إعداد</span>;
}

type SortKey = "name" | "createdAt" | "triggers" | "status";
type Sort = { k: SortKey; dir: 1 | -1 };

function Th({ k, sort, onSort, children }: { k: SortKey; sort: Sort; onSort: (k: SortKey) => void; children: React.ReactNode }) {
  return (
    <th>
      <button className="inline-flex items-center gap-1" onClick={() => onSort(k)}>
        {children}
        <Icon name="chev" size={13} className={`transition ${sort.k === k ? "text-navy" : "opacity-40"} ${sort.k === k && sort.dir === -1 ? "rotate-180" : ""}`} />
      </button>
    </th>
  );
}

type ActionsProps = { r: Row; locked: boolean; busy: string; onRun: (r: Row) => void; onDuplicate: (r: Row) => void; onShare: (r: Row) => void; onDelete: (r: Row) => void };

/** Per-row icon buttons. Module-level (not created inside the list's render) so React keeps the buttons, and their focus, across re-renders. */
function Actions({ r, locked, busy, onRun, onDuplicate, onShare, onDelete }: ActionsProps) {
  return (
    <span className="flex justify-end gap-1.5">
      <Link href={`/dashboard/automations/${r.id}`} title="تعديل" aria-label={`تعديل «${r.name}»`} className={`chip justify-center p-1.5 hover:text-navy ${TAP}`}><Icon name="edit" size={15} /></Link>
      <button title={locked ? `يحتاج باقة ${AUTOMATION_PLAN}` : "تشغيل تجريبي"} aria-label={`تشغيل تجريبي لـ«${r.name}»`} className={`chip justify-center p-1.5 hover:text-navy disabled:opacity-40 ${TAP}`} disabled={locked} onClick={() => onRun(r)}><Icon name="play" size={15} /></button>
      <button title={locked ? `يحتاج باقة ${AUTOMATION_PLAN}` : busy === `dup-${r.id}` ? "جاري النسخ…" : "نسخ"} aria-label={`نسخ «${r.name}»`} className={`chip justify-center p-1.5 hover:text-navy disabled:opacity-40 ${TAP}`} disabled={locked || busy === `dup-${r.id}`} onClick={() => onDuplicate(r)}><Icon name="copy" size={15} /></button>
      <button title="مشاركة (نسخ JSON)" aria-label={`مشاركة «${r.name}»`} className={`chip justify-center p-1.5 hover:text-navy ${TAP}`} onClick={() => onShare(r)}><Icon name="share" size={15} /></button>
      <button title="حذف" aria-label={`حذف «${r.name}»`} className={`chip justify-center p-1.5 text-bad ${TAP}`} onClick={() => onDelete(r)}><Icon name="trash" size={15} /></button>
    </span>
  );
}

/** locked: the plan lacks «منشئ الإشعارات التلقائية المخصصة» (custom_push): existing automations stay viewable, creating / copying is off. */
export function AutomationList({ rows, customers, locked = false }: { rows: Row[]; customers: CustomerOpt[]; locked?: boolean }) {
  const router = useRouter();
  const { toast, toastNode } = useToast();
  const [q, setQ] = useState("");
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<Sort>({ k: "createdAt", dir: 1 });
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
  const [run, setRun] = useState<Row | null>(null);
  const [shareText, setShareText] = useState<string | null>(null);
  const [busy, setBusy] = useState("");

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? rows.filter((r) => r.name.toLowerCase().includes(s)) : rows;
    return [...list].sort((a, b) => {
      const av = sort.k === "status" ? (a.enabled ? a.status : "z") : a[sort.k];
      const bv = sort.k === "status" ? (b.enabled ? b.status : "z") : b[sort.k];
      return (av < bv ? -1 : av > bv ? 1 : 0) * sort.dir;
    });
  }, [rows, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const cur = Math.min(page, pages);
  const shown = filtered.slice((cur - 1) * size, cur * size);

  const onSort = (k: SortKey) => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }));

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast(e instanceof Error ? e.message : "حدث خطأ", "bad"); } finally { setBusy(""); }
  };
  const duplicate = (r: Row) => act(`dup-${r.id}`, async () => {
    const res = await fetch(`/api/automations/${r.id}/duplicate`, { method: "POST" });
    if (!res.ok) throw new Error("تعذّر النسخ");
    toast("أُنشئت نسخة متوقفة من الأتمتة");
    router.refresh();
  });
  const share = (r: Row) => act(`share-${r.id}`, async () => {
    const res = await fetch(`/api/automations/${r.id}`);
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || "تعذّر التصدير");
    const text = exportJson(j.name, parseGraph(j.graph));
    try {
      await navigator.clipboard.writeText(text);
      toast("نُسخت الأتمتة كملف JSON — الصقه في «استيراد» عند إنشاء أتمتة");
    } catch {
      setShareText(text); // clipboard blocked → show it for manual copy
    }
  });
  const remove = (r: Row) => act(`del-${r.id}`, async () => {
    const res = await fetch(`/api/automations/${r.id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("تعذّر الحذف");
    setDel(null);
    toast("حُذفت الأتمتة");
    router.refresh();
  });

  return (
    <>
      <PageHead title="الأتمتة" sub={`سلاسل خطوات تلقائية تبدأ بمحفز: رسائل وانتظار وشروط ومكافآت.${DEV_TOOLS ? " في نسخة التطوير تُسجَّل رسائل البريد و SMS ولا تُرسل فعليًا." : ""}`}>
        <button className="btn max-md:min-h-11 pointer-coarse:min-h-11" disabled={locked} title={locked ? `يحتاج باقة ${AUTOMATION_PLAN}` : undefined} onClick={() => setCreate(true)}><Icon name="plus" size={15} />إنشاء أتمتة</button>
      </PageHead>
      {locked && <PlanLock feature="custom_push" className="mb-3" message={AUTOMATION_LOCK} />}

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        <label className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-mut">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="بحث باسم الأتمتة" className="w-full bg-transparent py-1 text-sm text-ink outline-none" />
        </label>
        {/* phones: one card per automation */}
        <ul className="divide-y divide-line md:hidden" data-testid="automation-cards">
          {shown.length === 0 && (
            <li className="grid place-items-center gap-2 px-4 py-10 text-center text-sm text-mut">
              <Icon name="flow" size={28} />
              <EmptyText none={rows.length === 0} locked={locked} />
              {rows.length === 0 && !locked && <button className="btn max-md:min-h-11 pointer-coarse:min-h-11 mt-1 min-h-11" onClick={() => setCreate(true)}><Icon name="plus" size={15} />إنشاء أتمتة</button>}
              {rows.length === 0 && locked && <Link href="/dashboard/settings" className="btn mt-1 min-h-11">ترقية الباقة</Link>}
              {rows.length > 0 && <button type="button" className="btn btn-white mt-1 min-h-11 md:min-h-9" onClick={() => { setQ(""); setPage(1); }}>مسح البحث</button>}
            </li>
          )}
          {shown.map((r) => (
            <li key={r.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/dashboard/automations/${r.id}`} className="flex min-h-11 min-w-0 items-center font-semibold text-navy hover:underline">{r.name}</Link>
                <span className="shrink-0 pt-2.5">{statusPill(r.status, r.enabled, locked)}</span>
              </div>
              <div className="flex flex-wrap gap-x-4 text-xs text-mut">
                <span>أُنشئت <span className="en" dir="ltr">{r.created}</span></span>
                <span>المحفزات: {r.triggers}</span>
              </div>
              <WaitingMarker r={r} />
              <Actions r={r} locked={locked} busy={busy} onRun={setRun} onDuplicate={duplicate} onShare={share} onDelete={setDel} />
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="tbl rounded-none border-0">
            <thead>
              <tr>
                <Th k="name" sort={sort} onSort={onSort}>الاسم</Th>
                <Th k="createdAt" sort={sort} onSort={onSort}>تاريخ الإنشاء</Th>
                <Th k="triggers" sort={sort} onSort={onSort}>عدد المحفزات</Th>
                <Th k="status" sort={sort} onSort={onSort}>الحالة</Th>
                <th className="text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
                    <div className="grid place-items-center gap-2 text-mut">
                      <Icon name="flow" size={28} />
                      <EmptyText none={rows.length === 0} locked={locked} />
                      {rows.length === 0 && !locked && <button className="btn max-md:min-h-11 pointer-coarse:min-h-11 mt-1" onClick={() => setCreate(true)}><Icon name="plus" size={15} />إنشاء أتمتة</button>}
                      {rows.length === 0 && locked && <Link href="/dashboard/settings" className="btn mt-1">ترقية الباقة</Link>}
              {rows.length > 0 && <button type="button" className="btn btn-white mt-1 min-h-11 md:min-h-9" onClick={() => { setQ(""); setPage(1); }}>مسح البحث</button>}
                    </div>
                  </td>
                </tr>
              )}
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-surface">
                  <td><Link href={`/dashboard/automations/${r.id}`} className="font-semibold text-navy hover:underline">{r.name}</Link></td>
                  <td className="en text-mut" style={{ direction: "ltr", textAlign: "right" }}>{r.created}</td>
                  <td>{r.triggers}</td>
                  <td>
                    <div className="flex flex-col items-start gap-1.5">
                      {statusPill(r.status, r.enabled, locked)}
                      <WaitingMarker r={r} />
                    </div>
                  </td>
                  <td><Actions r={r} locked={locked} busy={busy} onRun={setRun} onDuplicate={duplicate} onShare={share} onDelete={setDel} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-mut">
        <span className="flex items-center gap-1">
          عرض
          {[10, 20, 50, 100].map((n) => (
            <button key={n} aria-pressed={n === size} aria-label={`عرض ${n} في الصفحة`} onClick={() => { setSize(n); setPage(1); }} className={`rounded-md border border-line px-2.5 py-1 ${TAP} ${n === size ? "border-navy bg-navy text-white" : "bg-white"}`}>{n}</button>
          ))}
        </span>
        <span className="flex items-center gap-2">
          {cur > 1 && <button onClick={() => setPage(cur - 1)} className={`rounded-md border border-line bg-white px-2 py-1 ${TAP}`}>السابق</button>}
          عرض {shown.length} من أصل {filtered.length}
          {cur < pages && <button onClick={() => setPage(cur + 1)} className={`rounded-md border border-line bg-white px-2 py-1 ${TAP}`}>التالي</button>}
        </span>
      </div>

      {create && <CreateModal onClose={() => setCreate(false)} onCreated={(id) => router.push(`/dashboard/automations/${id}`)} />}
      {del && (
        <Modal title="حذف الأتمتة" onClose={() => setDel(null)}>
          <p className="text-sm text-ink">سيتم حذف «{del.name}» وسجل تشغيلها نهائيًا. لا يمكن التراجع عن هذا الإجراء.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn max-md:min-h-11 pointer-coarse:min-h-11 btn-white" onClick={() => setDel(null)}>إلغاء</button>
            <button className="btn max-md:min-h-11 pointer-coarse:min-h-11 bg-bad" onClick={() => remove(del)} disabled={busy === `del-${del.id}`}>{busy === `del-${del.id}` ? "جاري الحذف…" : "حذف نهائيًا"}</button>
          </div>
        </Modal>
      )}
      {run && <RunDialog automationId={run.id} customers={customers} onClose={() => setRun(null)} />}
      {shareText !== null && (
        <Modal title="مشاركة الأتمتة" onClose={() => setShareText(null)} wide>
          <p className="mb-2 text-xs text-mut">تعذّر النسخ التلقائي. انسخ النص التالي يدويًا ثم الصقه في «استيراد من JSON» عند إنشاء أتمتة.</p>
          <textarea readOnly dir="ltr" aria-label="نص الأتمتة (JSON)" className="inp h-64 font-mono text-xs" value={shareText} onFocus={(e) => e.currentTarget.select()} />
        </Modal>
      )}
      {toastNode}
    </>
  );
}

/** Empty list: what an automation is and what to do next (search miss → clear the search). */
function EmptyText({ none, locked }: { none: boolean; locked: boolean }) {
  if (!none) return <>لا توجد نتائج مطابقة للبحث</>;
  return (
    <span className="grid max-w-md gap-1">
      <b className="text-sm text-navy">لا توجد أتمتة بعد</b>
      <span className="text-xs leading-relaxed">
        {locked
          ? `الأتمتة ترسل رسائل ومكافآت تلقائية بعد كل زيارة أو تسجيل، وهي متاحة في باقة ${AUTOMATION_PLAN}.`
          : "مثال: ترحيب بالعميل الجديد، ثم تذكير بعد 3 أيام إن لم يرجع، ثم ختم هدية بعد الزيارة الخامسة."}
      </span>
    </span>
  );
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [tab, setTab] = useState<"new" | "import">("new");
  const [name, setName] = useState("");
  const [json, setJson] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const imported = tab === "import" && json.trim() ? parseImport(json) : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    let payload: { name: string; graph?: unknown };
    if (tab === "import") {
      if (!imported) return setErr("نص JSON غير صالح أو لا يحتوي على خطوات");
      payload = { name: name.trim() || imported.name || "أتمتة مستوردة", graph: imported.graph };
    } else {
      if (!name.trim()) return setErr("أدخل اسم الأتمتة");
      payload = { name: name.trim() };
    }
    setBusy(true);
    const r = await fetch("/api/automations", { method: "POST", headers: { "content-type": "application/json" }, body: fixTanween(JSON.stringify(payload)) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setBusy(false); return setErr(j.error || "تعذّر الإنشاء"); }
    onCreated(j.id);
  };
  return (
    <Modal title="إنشاء أتمتة" onClose={onClose}>
      <div className="mb-3 flex gap-1 rounded-lg bg-canvas p-1 text-xs">
        {([["new", "أتمتة جديدة"], ["import", "استيراد من JSON"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => { setTab(k); setErr(""); }} className={`flex-1 rounded-md py-1.5 font-semibold ${tab === k ? "bg-white text-navy shadow-sm" : "text-mut"}`}>{l}</button>
        ))}
      </div>
      <form method="post" onSubmit={submit}>
        <label className="lb mt-0" htmlFor="auto-name">اسم الأتمتة</label>
        <input id="auto-name" autoFocus className="inp" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={tab === "import" ? "اتركه فارغًا لاستخدام الاسم المستورد" : "مثال: ترحيب بالعملاء الجدد"} />
        {tab === "import" && (
          <>
            <label className="lb" htmlFor="auto-json">نص JSON المنسوخ من زر «مشاركة»</label>
            <textarea id="auto-json" dir="ltr" className="inp h-40 font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} placeholder='{"kind":"silah.automation", ...}' />
            {json.trim() && <p className={`mt-1 text-xs ${imported ? "text-ok" : "text-bad"}`}>{imported ? `صالح — عدد الخطوات: ${imported.graph.nodes.length}` : "نص غير صالح"}</p>}
          </>
        )}
        {err && <p className="mt-2 text-xs text-bad">{err}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn max-md:min-h-11 pointer-coarse:min-h-11 btn-white" onClick={onClose}>إلغاء</button>
          <button className="btn max-md:min-h-11 pointer-coarse:min-h-11" disabled={busy}>{busy ? "جاري الإنشاء…" : tab === "import" ? "استيراد وفتح المحرر" : "إنشاء وفتح المحرر"}</button>
        </div>
      </form>
    </Modal>
  );
}
