"use client";
import Link from "next/link";
import { passwordProblem } from "@/lib/passwordPolicy";
import { EMAIL_LATIN_MSG, PASSWORD_HINT, PASSWORD_LATIN_MSG, emailProblem, hasNonLatin } from "@/lib/latin";
import { formatPhone, storedPhone } from "@/lib/phone";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { EmptyState } from "@/components/ui/States";
import { saveManager, setManagerActive, deleteManager, type ManagerInput } from "@/app/dashboard/managers/actions";
import { PlanLock } from "@/components/dash/PlanLock";
import { limitMessage, PLAN } from "@/config/plans";
import { arCount } from "@/components/dashboard/plural";
import { ALL_PERMISSIONS, PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import { useConfirm } from "@/components/ui/Dialog";
import { Modal } from "@/components/customers/Modal";
import { riyadhInput } from "@/components/ui/riyadh";

export type MgrRow = { id: string; name: string; email: string; phone: string; notes: string; locationId: string | null; location: string | null; active: boolean; createdAt: string; scans: number; permissions: PermissionKey[] };

/** «كل الصلاحيات» / «3 من 4 صلاحيات» / «بلا صلاحيات». */
export function permsSummary(p: PermissionKey[]) {
  if (p.length >= ALL_PERMISSIONS.length) return "كل الصلاحيات";
  if (p.length === 0) return "بلا صلاحيات";
  return `${p.length} من ${arCount(ALL_PERMISSIONS.length, ["صلاحية واحدة", "صلاحيتين", "صلاحيات", "صلاحية"])}`;
}

// the Riyadh calendar day on the server and in the browser alike: the host clock (UTC on the server) disagreed with the
// browser from 00:00 to 03:00 Riyadh, a hydration mismatch that left the list's buttons dead
const fmtDate = (s: string) => {
  const d = new Date(new Date(s).getTime() + 3 * 36e5);
  const p = (v: number) => String(v).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};

/** "yyyy-mm-dd" of a Riyadh calendar day, `daysAgo` days before today. */
const riyadhDay = (daysAgo = 0) => riyadhInput(new Date(Date.now() - daysAgo * 86400_000)).slice(0, 10);

/**
 * «تنزيل التقرير»: per-staff CSV for a date range (Riyadh days, inclusive). Real operations only: the API leaves out
 * test-mode, undone, issue, manual-adjust and referral-bonus rows; the owner and deleted staff have their own rows.
 */
function ReportDialog({ onClose }: { onClose: () => void }) {
  const today = riyadhDay();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const bad = !!from && !!to && from > to;
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const href = `/api/managers/report${qs.toString() ? `?${qs.toString()}` : ""}`;
  const presets: [string, string, string][] = [
    ["هذا الشهر", `${today.slice(0, 8)}01`, today],
    ["آخر 7 أيام", riyadhDay(6), today],
    ["آخر 30 يومًا", riyadhDay(29), today],
    ["كل الفترة", "", ""],
  ];
  return (
    <Modal open onClose={onClose} title="تقرير الموظفين" width={460}>
      <p className="text-sm text-mut">عمليات كل موظف في الفترة: العمليات، المكافآت المصروفة، المبيعات المسجلة، وما تم التراجع عنه. يشمل التقرير المالك والموظفين المحذوفين.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="فترات جاهزة">
        {presets.map(([label, f, t]) => (
          <button key={label} type="button" onClick={() => { setFrom(f); setTo(t); }} aria-pressed={from === f && to === t} className={`chip min-h-11 px-3 text-sm ${from === f && to === t ? "border-navy bg-navy text-white" : ""}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-ink" htmlFor="rep-from">
          من
          <input id="rep-from" type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} className="inp en mt-1 min-h-11" />
        </label>
        <label className="text-sm font-medium text-ink" htmlFor="rep-to">
          إلى
          <input id="rep-to" type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} className="inp en mt-1 min-h-11" />
        </label>
      </div>
      <p className="mt-2 text-[11px] text-mut">{from || to ? "الأيام بتوقيت الرياض، ويشمل يومي البداية والنهاية." : "كل العمليات منذ إنشاء الحساب."} لا تُحتسب العمليات التجريبية والملغاة وإصدار البطاقات والتعديلات اليدوية ومكافآت الإحالة.</p>
      {bad && <p className="mt-2 text-sm text-bad" role="alert">تاريخ البداية بعد تاريخ النهاية.</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn btn-gh">إلغاء</button>
        {bad ? (
          <button type="button" className="btn" disabled>تنزيل CSV</button>
        ) : (
          <a href={href} download className="btn" data-testid="report-download" onClick={() => setTimeout(onClose, 300)}>
            <Icon name="download" size={15} />تنزيل CSV
          </a>
        )}
      </div>
    </Modal>
  );
}

function PwInput({ id, value, onChange, placeholder, invalid }: { id: string; value: string; onChange: (v: string) => void; placeholder: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} className={`inp en pe-10 text-end ${invalid ? "border-bad" : ""}`} placeholder={placeholder} autoComplete="new-password" aria-invalid={invalid} />
      <button type="button" onClick={() => setShow(!show)} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-mut hover:text-navy" aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={show}>
        {show ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.9 10.1 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.4 4.4-1.1" /></svg>
        ) : (
          <Icon name="eye" size={18} />
        )}
      </button>
    </div>
  );
}

/** Per-manager permissions (Business «صلاحيات مخصصة لكل موظف»); shown disabled with the plan lock on other plans. */
function PermissionsField({ value, onChange, enabled }: { value: PermissionKey[]; onChange: (v: PermissionKey[]) => void; enabled: boolean }) {
  const on = (k: PermissionKey) => (enabled ? value.includes(k) : true);
  return (
    <fieldset className="mt-4 rounded-xl border border-line px-3 pb-3 pt-1" data-testid="mgr-permissions" disabled={!enabled}>
      <legend className="px-1 text-sm font-semibold text-ink">الصلاحيات</legend>
      <p className="mb-2 text-[11px] text-mut">{enabled ? "ما يستطيع هذا الموظف فعله في تطبيق الماسح." : "الصلاحيات غير متاحة والحساب متوقف."}</p>
      <div className="grid gap-x-3 gap-y-1.5 sm:grid-cols-2">
        {PERMISSIONS.map((p) => (
          <label key={p.key} className={`flex min-h-11 items-start gap-2.5 rounded-lg px-1 py-1.5 text-sm ${enabled ? "cursor-pointer hover:bg-canvas" : "cursor-not-allowed opacity-60"}`}>
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-navy)]"
              checked={on(p.key)}
              disabled={!enabled}
              onChange={(e) => onChange(e.target.checked ? [...value, p.key] : value.filter((k) => k !== p.key))}
              data-perm={p.key}
            />
            <span className="min-w-0">
              <span className="block font-medium text-ink">{p.label}</span>
              <span className="block text-[11px] leading-snug text-mut">{p.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {!enabled && <PlanLock feature="staff_roles" className="mt-2" />}
    </fieldset>
  );
}

function ManagerModal({ initial, locations, staffRoles, onClose, onSaved }: { initial: ManagerInput; locations: { id: string; name: string }[]; staffRoles: boolean; onClose: () => void; onSaved: (msg: string, invite?: { text: string; phone: string; emailed?: boolean }) => void }) {
  const [f, setF] = useState<ManagerInput>(initial);
  const [err, setErr] = useState<{ msg: string; field?: keyof ManagerInput } | null>(null);
  const [pending, start] = useTransition();
  // editing a field clears the error that belongs to it (the Latin hooks below set it again while the text is not Latin)
  const set = <K extends keyof ManagerInput>(k: K, v: ManagerInput[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErr((e) => (e?.field === k ? null : e));
  };
  const editing = !!initial.id;
  const bad = (k: keyof ManagerInput) => err?.field === k;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setErr({ msg: "أدخل الاسم الكامل.", field: "name" });
    const emailBad = f.email.trim() === (initial.email ?? "").trim() && editing ? null : emailProblem(f.email);
    if (emailBad) return setErr({ msg: emailBad, field: "email" });
    if (!storedPhone(f.phone)) return setErr({ msg: "أدخل رقم جوال صحيحًا، مثل 05X XXX XXXX", field: "phone" });
    if (!editing || f.password) {
      const weak = passwordProblem(f.password, f.email);
      if (weak) return setErr({ msg: weak + ".", field: "password" });
      if (f.password !== f.password2) return setErr({ msg: "كلمتا المرور غير متطابقتين.", field: "password2" });
    }
    setErr(null);
    start(async () => {
      const r = await saveManager(staffRoles ? f : { ...f, permissions: undefined });
      if (!r.ok) return setErr({ msg: r.error, field: r.field });
      onSaved(editing ? "تم حفظ التعديلات." : "تمت إضافة الموظف.", r.invite ? { text: r.invite, phone: r.phone ?? "", emailed: r.emailed } : undefined);
    });
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-navy/55 p-3" role="dialog" aria-modal="true" aria-labelledby="mgr-title" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form method="post" onSubmit={submit} className="my-4 w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between">
          <h2 id="mgr-title" className="h1 text-xl">{editing ? "تعديل بيانات الموظف" : "إضافة موظف"}</h2>
          <button type="button" onClick={onClose} className="text-mut hover:text-navy" aria-label="إغلاق"><Icon name="x" /></button>
        </div>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="lb" htmlFor="m-name">الاسم الكامل *</label>
            <input id="m-name" value={f.name} onChange={(e) => set("name", e.target.value)} className={`inp ${bad("name") ? "border-bad" : ""}`} placeholder="مثال: أحمد السالم" maxLength={80} autoFocus />
          </div>
          <div>
            <label className="lb" htmlFor="m-email">البريد الإلكتروني *</label>
            <input id="m-email" type="email" lang="en" value={f.email} onChange={(e) => { set("email", e.target.value); if (hasNonLatin(e.target.value)) setErr({ msg: EMAIL_LATIN_MSG, field: "email" }); }} className={`inp en text-end ${bad("email") ? "border-bad" : ""}`} placeholder="name@example.com" />
          </div>
          <div>
            <label className="lb" htmlFor="m-phone">الجوال *</label>
            <input id="m-phone" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} className={`inp en text-end ${bad("phone") ? "border-bad" : ""}`} placeholder="+966 5x xxx xxxx" />
          </div>
          <div>
            <label className="lb" htmlFor="m-pw">{editing ? "كلمة مرور جديدة" : "كلمة المرور *"}</label>
            <PwInput id="m-pw" value={f.password} onChange={(v) => { set("password", v); if (hasNonLatin(v)) setErr({ msg: PASSWORD_LATIN_MSG + ".", field: "password" }); }} placeholder={editing ? "اتركها فارغة للإبقاء" : PASSWORD_HINT} invalid={bad("password")} />
          </div>
          <div>
            <label className="lb" htmlFor="m-pw2">{editing ? "تأكيد كلمة المرور" : "تأكيد كلمة المرور *"}</label>
            <PwInput id="m-pw2" value={f.password2} onChange={(v) => set("password2", v)} placeholder="أعد كتابتها" invalid={bad("password2")} />
          </div>
          <div className="sm:col-span-2">
            <label className="lb" htmlFor="m-loc">الموقع</label>
            <select id="m-loc" value={f.locationId} onChange={(e) => set("locationId", e.target.value)} className="inp">
              <option value="">بدون موقع محدد</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            {locations.length === 0 && <p className="mt-1 text-xs text-mut">لا توجد مواقع بعد — <Link href="/dashboard/locations" className="underline">أضف موقعًا</Link>.</p>}
          </div>
          <div className="sm:col-span-2">
            <label className="lb" htmlFor="m-notes">ملاحظات</label>
            <textarea id="m-notes" value={f.notes} onChange={(e) => set("notes", e.target.value)} className="inp" rows={2} maxLength={200} placeholder="مثال: جهاز الكاشير الرئيسي" />
          </div>
        </div>
        <PermissionsField value={f.permissions ?? ALL_PERMISSIONS} onChange={(v) => set("permissions", ALL_PERMISSIONS.filter((k) => v.includes(k)))} enabled={staffRoles} />
        {!editing && <p className="mt-4 text-xs text-mut">بعد الإضافة تظهر رسالة الدخول (رابط الماسح والبريد) لتنسخها أو ترسلها للموظف عبر واتساب. كلمة المرور لا تُرسل: أعطها للموظف بنفسك.</p>}
        {err && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{err.msg}</p>}
        <div className="mt-5 flex gap-2">
          <button disabled={pending} className="btn flex-1">{pending ? "جاري الحفظ…" : editing ? "حفظ" : "إضافة"}</button>
          <button type="button" onClick={onClose} className="btn btn-gh">إلغاء</button>
        </div>
      </form>
    </div>
  );
}

const BLANK: ManagerInput = { name: "", email: "", phone: "", password: "", password2: "", locationId: "", notes: "", permissions: [...ALL_PERMISSIONS] };

export function ManagersClient({ rows, locations, limit, staffRoles = false }: { rows: MgrRow[]; locations: { id: string; name: string }[]; limit: number; staffRoles?: boolean }) {
  const router = useRouter();
  const [ask, confirmNode] = useConfirm();
  const [modal, setModal] = useState<ManagerInput | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: "name" | "createdAt"; dir: 1 | -1 }>({ k: "createdAt", dir: -1 });
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [invite, setInvite] = useState<{ text: string; phone: string; emailed?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState(false);
  const full = rows.length >= limit;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = s ? rows.filter((r) => [r.name, r.email, r.phone, r.notes, r.location ?? ""].some((x) => x.toLowerCase().includes(s))) : rows;
    return [...f].sort((a, b) => (sort.k === "name" ? a.name.localeCompare(b.name, "ar") : a.createdAt.localeCompare(b.createdAt)) * sort.dir);
  }, [rows, q, sort]);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const pg = Math.min(page, pages);
  const shown = list.slice((pg - 1) * size, pg * size);

  const head = (k: "name" | "createdAt", label: string) => (
    <button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))} className="flex items-center gap-1 max-md:min-h-11" aria-label={`ترتيب حسب ${label}`}>
      {label}
      <span className={`text-[10px] ${sort.k === k ? "text-navy" : "text-slate-300"}`}>{sort.k === k && sort.dir === -1 ? "▼" : "▲"}</span>
    </button>
  );

  async function toggle(r: MgrRow) {
    setBusy(r.id);
    const res = await setManagerActive(r.id, !r.active);
    setBusy(null);
    setMsg(res.ok ? { ok: true, text: `${r.name}: ${!r.active ? "تم التفعيل" : "تم الإيقاف — لن يتمكن من الدخول إلى الماسح"}.` } : { ok: false, text: res.error });
    router.refresh();
  }
  async function remove(r: MgrRow) {
    if (!(await ask({ title: `حذف حساب «${r.name}»؟`, body: "لن يتمكن من الدخول إلى الماسح، وتبقى عملياته السابقة في تقرير الموظفين باسمه. لا يمكن التراجع.", confirmLabel: "حذف الحساب", tone: "danger" }))) return;
    setBusy(r.id);
    const res = await deleteManager(r.id);
    setBusy(null);
    setMsg(res.ok ? { ok: true, text: `تم حذف ${r.name}.` } : { ok: false, text: res.error });
    router.refresh();
  }

  return (
    <main className="px-4 pb-28 pt-5 md:px-[26px] md:pt-[22px]">
      {confirmNode}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">الموظفون</h1>
          <p className="sub">حسابات الماسح: {rows.length}. أضف حسابًا لكل موظف، بلا حدود.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/scanner" target="_blank" prefetch={false} className="flex min-h-11 items-center gap-1.5 px-1 text-sm underline"><Icon name="phone" size={16} /> تطبيق الماسح<span className="sr-only"> (يفتح في نافذة جديدة)</span></Link>
          <button type="button" onClick={() => setReport(true)} className="btn btn-gh" data-testid="report-open"><Icon name="download" size={15} />تنزيل التقرير</button>
          <button
            onClick={() => {
              if (full) return setMsg({ ok: false, text: limitMessage("scanners", { ...PLAN, limits: { ...PLAN.limits, scanners: limit } }) });
              setMsg(null);
              setModal({ ...BLANK });
            }}
            className="btn"
          >
            <Icon name="plus" size={15} />إضافة موظف
          </button>
        </div>
      </div>
      {report && <ReportDialog onClose={() => setReport(false)} />}
      {msg && <div className={`mb-3 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`} role="status">{msg.text}</div>}
      {invite && (
        <div className="box mb-3" data-testid="staff-invite">
          <div className="flex items-center justify-between gap-2">
            <b className="text-sm">{invite.emailed ? "أرسلنا رسالة الدخول إلى بريد الموظف، ويمكنك إرسالها عبر واتساب أيضًا" : "أرسل رسالة الدخول للموظف"}</b>
            <button type="button" onClick={() => setInvite(null)} className="chip p-1.5" aria-label="إغلاق"><Icon name="x" size={14} /></button>
          </div>
          <p className="mt-2 whitespace-pre-line rounded-lg bg-canvas px-3 py-2 text-sm leading-7" dir="auto">{invite.text}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-white" onClick={() => navigator.clipboard?.writeText(invite.text).then(() => setCopied(true), () => null)}>{copied ? "تم النسخ" : "نسخ الرسالة"}</button>
            <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${invite.phone.replace(/\D/g, "")}?text=${encodeURIComponent(invite.text)}`}>إرسال عبر واتساب</a>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon="mgr"
          testId="managers-empty"
          title="لا يوجد موظفون بعد"
          body="أضف حسابًا لكل موظف ليضيف الأختام ويصرف المكافآت من تطبيق الماسح على جواله، وتتابع عملياته من هنا."
          action={
            <button type="button" className="btn" onClick={() => { setMsg(null); setModal({ ...BLANK }); }}>
              <Icon name="plus" size={15} /> إضافة أول موظف
            </button>
          }
        />
      ) : (
      <>
      <div className="relative">
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="ابحث بالاسم أو البريد أو الموقع" className="inp rounded-b-none border-b-0 pe-10" aria-label="بحث" />
        <span className="absolute end-3 top-1/2 -translate-y-1/2 text-mut"><Icon name="search" /></span>
      </div>
      <div className="relative overflow-x-auto">
        <table className="tbl rounded-t-none">
          <thead>
            <tr>
              <th>{head("name", "الاسم")}</th>
              <th>{head("createdAt", "تاريخ الإنشاء")}</th>
              <th>ملاحظات</th>
              <th>الموقع</th>
              <th>العمليات</th>
              <th>الصلاحيات</th>
              <th>الحالة</th>
              <th><span className="sr-only">إجراءات</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={8} className="py-10 text-start text-mut md:text-center">لا توجد نتائج مطابقة للبحث. <button type="button" className="text-info underline max-md:min-h-11" onClick={() => { setQ(""); setPage(1); }}>مسح البحث</button></td></tr>
            )}
            {shown.map((r) => (
              <tr key={r.id} className={busy === r.id ? "opacity-50" : ""}>
                <td>
                  <b className="block">{r.name}</b>
                  <span className="en block text-xs text-mut">{r.email}{r.phone ? ` · ${formatPhone(r.phone)}` : ""}</span>
                  {/* phones: the table scrolls sideways, so the permissions summary also sits under the name */}
                  <span className={`bd mt-1 md:hidden ${r.permissions.length >= ALL_PERMISSIONS.length ? "bd-gr" : "bd-am"}`}>{permsSummary(r.permissions)}</span>
                </td>
                <td>{fmtDate(r.createdAt)}</td>
                <td className="max-w-[220px] truncate" title={r.notes}>{r.notes || <span className="text-mut">—</span>}</td>
                <td>{r.location ?? <span className="text-mut">—</span>}</td>
                <td>{r.scans}</td>
                <td className="whitespace-nowrap" data-testid="mgr-perms-summary">
                  <span className={`bd ${r.permissions.length >= ALL_PERMISSIONS.length ? "bd-gr" : "bd-am"}`} title={PERMISSIONS.filter((p) => r.permissions.includes(p.key)).map((p) => p.label).join("، ") || undefined}>{permsSummary(r.permissions)}</span>
                </td>
                <td>
                  <button role="switch" aria-checked={r.active} aria-label={`حالة ${r.name}`} onClick={() => toggle(r)} disabled={busy === r.id} className="flex items-center gap-2 max-md:min-h-11">
                    <span className={`tg ${r.active ? "on" : ""}`} />
                    <span className={`text-xs ${r.active ? "text-ok" : "text-mut"}`}>{r.active ? "نشط" : "موقوف"}</span>
                  </button>
                </td>
                <td>
                  <span className="flex gap-1.5">
                    <button
                      onClick={() => { setMsg(null); setModal({ id: r.id, name: r.name, email: r.email, phone: formatPhone(r.phone), password: "", password2: "", locationId: r.locationId ?? "", notes: r.notes, permissions: [...r.permissions] }); }}
                      className="chip p-1.5"
                      title="تعديل"
                      aria-label={`تعديل ${r.name}`}
                    >
                      <Icon name="edit" size={15} />
                    </button>
                    <button onClick={() => remove(r)} className="chip p-1.5 text-bad" title="حذف" aria-label={`حذف ${r.name}`}><Icon name="trash" size={15} /></button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-mut">
        <span className="flex items-center gap-1">
          عرض
          {[10, 20, 50, 100].map((n) => (
            <button key={n} onClick={() => { setSize(n); setPage(1); }} className={`rounded-md border border-line px-2.5 py-1 max-md:min-h-11 max-md:min-w-11 ${n === size ? "bg-line text-ink" : "bg-white"}`} aria-pressed={n === size}>{n}</button>
          ))}
        </span>
        <span className="flex items-center gap-2">
          {pg > 1 && <button onClick={() => setPage(pg - 1)} className="rounded-md border border-line bg-white px-2 py-1">السابق</button>}
          عرض {shown.length} من {list.length} موظف
          {pg < pages && <button onClick={() => setPage(pg + 1)} className="rounded-md border border-line bg-white px-2 py-1">التالي</button>}
        </span>
      </div>
      </>
      )}

      {modal && (
        <ManagerModal
          initial={modal}
          locations={locations}
          staffRoles={staffRoles}
          onClose={() => setModal(null)}
          onSaved={(t, inv) => {
            setModal(null);
            setMsg({ ok: true, text: t });
            setInvite(inv ?? null);
            setCopied(false);
            router.refresh();
          }}
        />
      )}
    </main>
  );
}
