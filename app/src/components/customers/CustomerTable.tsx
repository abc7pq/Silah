"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { deleteCustomers, issueCards } from "@/app/dashboard/customers/actions";
import { ActivateLink } from "./ActivateLink";
import { Modal, Stars } from "./Modal";
import { listHref } from "./FilterBar";
import { inkOf } from "@/components/ui/color";
import { PhoneCell } from "./Phone";
import { ACTION_FAILED, EmptyState, attempt } from "@/components/ui/States";
import { arCount } from "@/components/dashboard/plural";

const CUSTOMERS: [string, string, string, string] = ["عميل واحد", "عميلان", "عملاء", "عميلا"];
const CUSTOMERS_GEN: [string, string, string, string] = ["عميل واحد", "عميلين", "عملاء", "عميلا"];
const CARDS: [string, string, string, string] = ["بطاقة واحدة", "بطاقتان", "بطاقات", "بطاقة"];

export type TRow = {
  id: string;
  name: string;
  initials: string;
  created: string;
  birthday: string;
  phone: string;
  rating: number | null;
  utm: string;
  /** Arabic source label (src/lib/sources.ts); utm keeps the raw value */
  utmLabel: string;
  utmFull: string;
  device: string;
  via: string;
  cards: { name: string; summary: string; removed: boolean }[];
  seg: string;
  segColor: string;
  extra: Record<string, string>;
};
export type CardOpt = { id: string; name: string; active: boolean; status: string };
/** «(تجريبية)» for a card in test mode, «(موقوفة مؤقتًا)» for a paused one (it issues nothing), nothing for an active one. */
export const cardOptSuffix = (c: CardOpt) => (c.status === "paused" ? " (موقوفة مؤقتًا)" : c.active ? "" : " (تجريبية)");

const BASE_COLS = [
  ["created", "تاريخ الإضافة"],
  ["birthday", "الميلاد"],
  ["phone", "الجوال"],
  ["rating", "التقييم"],
  ["utm", "المصدر"],
  ["device", "الجهاز"],
  ["cards", "بطاقات العميل"],
  ["seg", "الشريحة"],
] as const;
/** Sortable header (name / created), like the reference's chevrons: click toggles the direction; the newest first is the default. */
function SortTh({ k, label, params, className = "" }: { k: "name" | "created"; label: string; params: Record<string, string>; className?: string }) {
  const cur = params.sort || "-created";
  const on = cur === k || cur === `-${k}`;
  const desc = cur === `-${k}`;
  const next = on ? (desc ? k : `-${k}`) : k === "name" ? "name" : "-created";
  return (
    <th className={className} aria-sort={on ? (desc ? "descending" : "ascending") : "none"}>
      <Link href={listHref(params, { sort: next === "-created" ? null : next })} scroll={false} className="inline-flex items-center gap-1 hover:text-navy" data-testid={`sort-${k}`}>
        {label}
        <Icon name="chev" size={13} className={`transition-transform ${on ? "text-navy" : "opacity-40"} ${on && !desc ? "rotate-180" : ""}`} />
        <span className="sr-only">{on ? (desc ? "(تنازلي)" : "(تصاعدي)") : "(ترتيب)"}</span>
      </Link>
    </th>
  );
}

const LS_KEY = "silah.customers.hiddenCols";
const WIDE = "(min-width: 1440px)";
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const readWide = () => window.matchMedia(WIDE).matches;
// hidden-column preference: localStorage is the source of truth (in-memory fallback when storage is unavailable);
// the server/hydration snapshot is null so the first paint matches the server HTML
let hiddenMem: string | null = null;
const hiddenListeners = new Set<() => void>();
const subscribeHidden = (cb: () => void) => {
  hiddenListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    hiddenListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const readHidden = () => {
  try {
    return localStorage.getItem(LS_KEY) ?? hiddenMem;
  } catch {
    return hiddenMem;
  }
};
const writeHidden = (cols: Set<string>) => {
  hiddenMem = JSON.stringify([...cols]);
  try {
    localStorage.setItem(LS_KEY, hiddenMem);
  } catch {}
  hiddenListeners.forEach((cb) => cb());
};
const VIA: Record<string, string> = { apple: "Apple Wallet", google: "Google Wallet", pwa: "تطبيق ويب" };
// avatar fills: white initials reach 4.5:1 on each (teal-700, violet-600, amber-700, blue-600, pink-700)
const AVATAR = ["#0E3B43", "#0F766E", "#7C3AED", "#8A6416", "#2563EB", "#BE185D"];

export function CustomerTable({
  rows,
  allIds,
  customCols,
  cards,
  params,
}: {
  rows: TRow[];
  allIds: string[];
  customCols: { key: string; label: string }[];
  cards: CardOpt[];
  params: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sel, setSel] = useState<Set<string>>(new Set());
  // custom-field columns start hidden so the core columns fit; the column settings popover shows them
  const hiddenRaw = useSyncExternalStore(subscribeHidden, readHidden, () => null);
  const wide = useSyncExternalStore(subscribeWide, readWide, () => false);
  const hidden = useMemo<Set<string>>(() => {
    if (hiddenRaw !== null) {
      try {
        const v = JSON.parse(hiddenRaw);
        if (Array.isArray(v)) return new Set(v.map(String));
      } catch {}
    }
    return new Set([...customCols.map((c) => `x:${c.key}`), ...(wide ? [] : ["rating", "utm"])]);
  }, [hiddenRaw, customCols, wide]);
  const [colsOpen, setColsOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [modal, setModal] = useState<null | "delete" | "issue">(null);
  const [cardId, setCardId] = useState(cards.find((c) => c.active)?.id ?? cards[0]?.id ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; activate?: string } | null>(null);
  const [hint, setHint] = useState("");
  const [q, setQ] = useState(params.q ?? "");
  const colsRef = useRef<HTMLDivElement>(null);
  const actRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const f = (e: MouseEvent) => {
      if (colsRef.current && !colsRef.current.contains(e.target as Node)) setColsOpen(false);
      if (actRef.current && !actRef.current.contains(e.target as Node)) setActOpen(false);
    };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, []);
  // drop selections that are no longer in the result set (allIds is a fresh array on every server render)
  const [seenIds, setSeenIds] = useState(allIds);
  if (seenIds !== allIds) {
    setSeenIds(allIds);
    setSel((s) => new Set([...s].filter((id) => allIds.includes(id))));
  }

  const toggleCol = (k: string) => {
    const n = new Set(hidden);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    writeHidden(n);
  };
  const show = (k: string) => !hidden.has(k);
  const pageIds = rows.map((r) => r.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => sel.has(id));
  const togglePage = () => {
    const n = new Set(sel);
    if (allOnPage) pageIds.forEach((id) => n.delete(id));
    else pageIds.forEach((id) => n.add(id));
    setSel(n);
  };
  const toggle = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const openAction = (a: "delete" | "issue") => {
    setActOpen(false);
    if (!sel.size) {
      setHint("حدد عميلا واحدًا على الأقل من الجدول أولا.");
      return;
    }
    if (a === "issue" && !cards.length) {
      setHint("لا توجد بطاقات بعد. أنشئ بطاقة من صفحة البطاقات أولا.");
      return;
    }
    setHint("");
    setModal(a);
  };

  const cols = [...BASE_COLS.map(([k, l]) => ({ k, l })), ...customCols.map((c) => ({ k: `x:${c.key}`, l: c.label }))];

  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
        <div className="relative" ref={actRef}>
          <button type="button" className="btn btn-white" onClick={() => setActOpen(!actOpen)} aria-expanded={actOpen}>
            إجراءات {sel.size > 0 && <span className="en rounded-full bg-navy px-1.5 text-[10px] text-white">{sel.size}</span>}
            <Icon name="chev" size={14} />
          </button>
          {actOpen && (
            <div className="tap-list absolute start-0 top-full z-30 mt-1 w-52 rounded-xl border border-line bg-white p-1.5 shadow-lg">
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-canvas" onClick={() => openAction("issue")}>
                <Icon name="card" size={15} /> إصدار بطاقات
              </button>
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm text-bad hover:bg-bad-soft" onClick={() => openAction("delete")}>
                <Icon name="trash" size={15} /> حذف العملاء
              </button>
            </div>
          )}
        </div>
        <form method="post"
          className="relative min-w-[200px] flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            start(() => router.push(listHref(params, { q: q.trim() || null })));
          }}
        >
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الجوال أو البريد أو الرقم التسلسلي" className="inp pe-11" aria-label="بحث في العملاء" />
          <button className="absolute end-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-mut md:h-10 md:w-10" aria-label="بحث">
            <Icon name="search" />
          </button>
        </form>
        <div className="relative" ref={colsRef}>
          <button type="button" className="grid h-11 w-11 place-items-center rounded-md border border-line bg-white text-mut hover:text-navy md:h-10 md:w-10" title="إعدادات الأعمدة" aria-label="إعدادات الأعمدة" aria-expanded={colsOpen} onClick={() => setColsOpen(!colsOpen)}>
            <Icon name="gear" size={17} />
          </button>
          {colsOpen && (
            <div className="absolute end-0 top-full z-30 mt-1 w-56 rounded-xl border border-line bg-white p-2 shadow-lg" data-testid="cols-popover">
              <div className="px-2 pb-1 text-xs font-semibold text-mut">الأعمدة الظاهرة</div>
              {cols.map((c) => (
                <label key={c.k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-canvas md:min-h-0">
                  <input type="checkbox" checked={show(c.k)} onChange={() => toggleCol(c.k)} className="accent-navy" />
                  {c.l}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {(sel.size > 0 || hint || msg || pending) && (
        <div className="mb-2.5 flex flex-wrap items-center gap-3 text-xs">
          {sel.size > 0 && (
            <span className="rounded-lg bg-navy px-3 py-1.5 text-white">
              تم تحديد <b className="en">{sel.size}</b> عميل
            </span>
          )}
          {sel.size > 0 && sel.size < allIds.length && (
            <button type="button" className="text-info underline" onClick={() => setSel(new Set(allIds))}>
              تحديد كل النتائج ({allIds.length})
            </button>
          )}
          {sel.size > 0 && (
            <button type="button" className="text-mut underline" onClick={() => setSel(new Set())}>
              إلغاء التحديد
            </button>
          )}
          {hint && <span className="text-amber-800" role="alert">{hint}</span>}
          {msg && <span className={msg.ok ? "text-ok" : "text-bad"} role={msg.ok ? "status" : "alert"}>{msg.text}{msg.activate && <ActivateLink cardId={msg.activate} />}</span>}
          {pending && <span className="text-mut" role="status">جاري التنفيذ…</span>}
        </div>
      )}

      {/* relative: the sr-only header text is positioned inside the scroll box, not against the page (no page overflow) */}
      {rows.length === 0 ? (
        <EmptyState
          icon="search"
          testId="customers-no-match"
          title={params.q ? `لا يوجد عملاء مطابقون لـ «${params.q}»` : "لا يوجد عملاء مطابقون لهذه الفلاتر"}
          body="جرّب كلمة بحث أخرى (الاسم أو رقم الجوال أو الرقم التسلسلي)، أو أزل بعض الفلاتر لعرض كل العملاء."
          action={{ href: "/dashboard/customers", label: "مسح البحث والفلاتر", icon: "x" }}
        />
      ) : (
      <div className="relative overflow-x-auto rounded-xl">
        <table className="tbl" data-testid="customers-table">
          <thead>
            <tr>
              <th className="w-10">
                <input type="checkbox" checked={allOnPage} onChange={togglePage} aria-label="تحديد كل الصفحة" className="h-4 w-4 accent-navy" />
              </th>
              <SortTh k="name" label="الاسم" params={params} className="min-w-[180px]" />
              {cols.filter((c) => show(c.k)).map((c) => (c.k === "created" ? <SortTh key={c.k} k="created" label={c.l} params={params} /> : <th key={c.k}>{c.l}</th>))}
              <th><span className="sr-only">التفاصيل</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={sel.has(r.id) ? "bg-amber-soft/40" : "hover:bg-surface"}>
                <td>
                  <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`تحديد ${r.name}`} className="h-4 w-4 accent-navy max-md:h-5 max-md:w-5" />
                </td>
                <td>
                  <Link href={`/dashboard/customers/${r.id}`} className="flex min-h-11 max-w-[260px] items-center gap-2.5 font-medium text-navy hover:underline md:min-h-0" title={r.name}>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: AVATAR[i % AVATAR.length] }} aria-hidden="true">{r.initials}</span>
                    {/* long names: two lines at most, then an ellipsis; the full name is in the title and the profile */}
                    <span className="line-clamp-2 min-w-0 whitespace-normal break-words" dir="auto">{r.name}</span>
                  </Link>
                </td>
                {show("created") && <td>{r.created}</td>}
                {show("birthday") && <td className="en">{r.birthday || "—"}</td>}
                {show("phone") && <td><PhoneCell phone={r.phone} name={r.name} /></td>}
                {show("rating") && <td><Stars value={r.rating} size={12} /></td>}
                {show("utm") && (
                  <td>
                    {r.utm ? (
                      <span className="whitespace-nowrap rounded-md bg-canvas px-2 py-0.5 text-xs" title={r.utmFull} data-testid="source-chip" data-raw={r.utm}>
                        {r.utmLabel}
                        <span className="sr-only"> ({r.utmFull})</span>
                      </span>
                    ) : "—"}
                  </td>
                )}
                {show("device") && (
                  <td>
                    <span className="flex flex-wrap gap-1">
                      {r.device ? <span className="rounded-md bg-canvas px-2 py-0.5 text-xs">{r.device}</span> : null}
                      {r.via ? <span className="rounded-md bg-ok-soft px-2 py-0.5 text-xs text-ok">{VIA[r.via] ?? r.via}</span> : <span className="rounded-md bg-bad-soft px-2 py-0.5 text-xs text-bad">غير مثبتة</span>}
                    </span>
                  </td>
                )}
                {show("cards") && (
                  <td>
                    <span className="flex flex-wrap gap-1">
                      {r.cards.length === 0 && <span className="text-xs text-mut">بدون بطاقة</span>}
                      {r.cards.map((c, j) => (
                        <span key={j} className={`rounded-md border px-2 py-0.5 text-xs ${c.removed ? "border-line text-mut line-through" : "border-navy/20 bg-surface text-navy"}`}>
                          {c.name} · {c.summary}
                        </span>
                      ))}
                    </span>
                  </td>
                )}
                {show("seg") && (
                  <td>
                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: `${r.segColor}1A`, color: inkOf(r.segColor) }}>{r.seg}</span>
                  </td>
                )}
                {customCols.filter((c) => show(`x:${c.key}`)).map((c) => <td key={c.key}>{r.extra[c.key] || "—"}</td>)}
                <td>
                  <Link href={`/dashboard/customers/${r.id}`} className="inline-flex min-h-11 items-center gap-1 text-xs text-info hover:underline md:min-h-0" aria-label={`تفاصيل ${r.name}`}>
                    التفاصيل <Icon name="eye" size={13} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      <Modal open={modal === "delete"} onClose={() => setModal(null)} title="حذف العملاء" width={440}>
        <p className="text-sm">
          سيتم حذف <b>{sel.size}</b> عميل مع بطاقاتهم وسجل عملياتهم وتقييماتهم. لا يمكن التراجع عن هذا الإجراء.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="btn flex-1 !bg-bad"
            onClick={() =>
              start(async () => {
                const r = await attempt(deleteCustomers([...sel]));
                setModal(null);
                if (!r) return setMsg({ ok: false, text: ACTION_FAILED });
                setSel(new Set());
                setMsg({ ok: true, text: `حُذف ${arCount(r.deleted, CUSTOMERS)}.` });
                router.refresh();
              })
            }
          >
            نعم، احذف
          </button>
          <button type="button" className="btn btn-gh" onClick={() => setModal(null)}>إلغاء</button>
        </div>
      </Modal>

      <Modal open={modal === "issue"} onClose={() => setModal(null)} title="إصدار بطاقات" width={440}>
        <p className="text-sm">اختر البطاقة التي ستصدر لـ <b>{sel.size}</b> عميل. العملاء الذين يملكون هذه البطاقة سيتم تخطيهم.</p>
        <label className="lb" htmlFor="bulk-card">البطاقة</label>
        <select id="bulk-card" className="inp" value={cardId} onChange={(e) => setCardId(e.target.value)}>
          {cards.map((c) => <option key={c.id} value={c.id} disabled={c.status === "paused"}>{c.name}{cardOptSuffix(c)}</option>)}
        </select>
        {cards.find((c) => c.id === cardId)?.status === "inactive" && <p className="mt-2 text-xs text-amber-700">هذه البطاقة تجريبية (غير مفعّلة): يُسمح بإصدار 10 بطاقات تجريبية فقط حتى تفعيلها.</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="btn flex-1"
            onClick={() =>
              start(async () => {
                const r = await attempt(issueCards([...sel], cardId));
                setModal(null);
                if (!r) return setMsg({ ok: false, text: ACTION_FAILED });
                setMsg({ ok: !r.error, text: [`أُصدرت ${arCount(r.issued, CARDS)}`, r.already ? `لدى ${arCount(r.already, CUSTOMERS_GEN)} البطاقة مسبقًا` : "", r.removed ? (r.removed === 1 ? "واحد منهم أزالها من جواله: استعدها من ملفه بزر «استعادة البطاقة»" : `${r.removed} منهم أزالوها من جوالاتهم: استعدها من ملف كل عميل بزر «استعادة البطاقة»`) : "", r.error].filter(Boolean).join(" · "), activate: r.activate });
                router.refresh();
              })
            }
          >
            إصدار
          </button>
          <button type="button" className="btn btn-gh" onClick={() => setModal(null)}>إلغاء</button>
        </div>
      </Modal>
    </div>
  );
}
