"use client";
import { useId, useRef, useState, useTransition } from "react";
import { useDialog } from "@/components/ui/useDialog";
import { Icon } from "@/components/Icon";
import { connectProvider, disconnectProvider, createCampaign } from "@/app/dashboard/messages/actions";
import { RuleBuilder, useSegmentCount, AudienceCount, type ExtraOptions } from "./RuleBuilder";
import { MessageField } from "./MessageField";
import { Notice, type Res } from "./RunNow";
import type { FieldLite, RuleLite } from "./ops";
import type { Providers, Channel } from "./providers";

/** Accessible modal (shared useDialog: focus trap, Escape, focus returns to the opener). */
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useDialog(true, onClose, panel);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={id} className={`max-h-[90dvh] w-full overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl outline-none ${wide ? "max-w-2xl" : "max-w-md"}`}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={id} className="h2 text-[17px]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="-me-2 grid h-11 w-11 place-items-center rounded-lg text-mut hover:bg-canvas">
            <Icon name="x" size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ConnectModal({ providers, onClose }: { providers: Providers; onClose: () => void }) {
  const [kind, setKind] = useState<Channel>(providers.sms ? "email" : "sms");
  const [sender, setSender] = useState("");
  const [res, setRes] = useState<Res>(null);
  const [pending, start] = useTransition();
  const cur = providers[kind];
  return (
    <Modal title="ربط مزود رسائل" onClose={onClose}>
      <p className="sub mt-0">الربط هنا تجريبي حتى تتوفر مزودات الإرسال: الرسائل لا تُرسل فعليًا، بل تُسجَّل في سجل الإرسال برصيد افتراضي.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["sms", "email"] as Channel[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setRes(null); }} className={`rounded-xl border p-3 text-start transition ${kind === k ? "border-navy bg-navy/[.04]" : "border-line hover:border-navy/40"}`}>
            <b className="block text-sm text-navy">{k === "sms" ? "رسائل SMS" : "البريد الإلكتروني"}</b>
            <span className="text-[11px] text-mut">{providers[k] ? `متصل: ${providers[k]!.name}` : "غير متصل"}</span>
          </button>
        ))}
      </div>
      {cur ? (
        <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok" role="status">
          {cur.name} متصل{cur.sender ? ` — المرسل: ${cur.sender}` : ""}.
          {cur.test && (
            <button type="button" className="ms-2 underline" disabled={pending} onClick={() => start(async () => setRes(await disconnectProvider(kind)))}>
              فصل
            </button>
          )}
        </div>
      ) : (
        <>
          <label className="lb" htmlFor="prov-sender">{kind === "sms" ? "اسم المرسل (لاتيني، 3–11 حرفًا)" : "بريد المرسل"}</label>
          <input id="prov-sender" dir="ltr" value={sender} onChange={(e) => setSender(e.target.value)} className="inp en" placeholder={kind === "sms" ? "AlRukn" : "hello@example.com"} />
          <button
            type="button"
            className="btn btn-am mt-3 w-full"
            disabled={pending || !sender.trim()}
            onClick={() => start(async () => { const r = await connectProvider({ kind, sender }); setRes(r); if (r.ok) setSender(""); })}
          >
            {pending ? "جاري الربط…" : "ربط المزود التجريبي"}
          </button>
          {!sender.trim() && <p className="mt-1 text-center text-[11px] text-mut">اكتب {kind === "sms" ? "اسم المرسل" : "بريد المرسل"} لتفعيل زر الربط.</p>}
        </>
      )}
      <Notice res={res} onClose={() => setRes(null)} />
    </Modal>
  );
}

function CreateModal({ providers, fields, extra, onClose }: { providers: Providers; fields: FieldLite[]; extra: ExtraOptions; onClose: () => void }) {
  const [channel, setChannel] = useState<Channel>(providers.sms ? "sms" : "email");
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [rules, setRules] = useState<RuleLite[]>([]);
  const [res, setRes] = useState<Res>(null);
  const [pending, start] = useTransition();
  const { count, noConsent, loading, error } = useSegmentCount({ rules, channel, fields });
  const prov = providers[channel];
  const reason = !prov
    ? `قناة ${channel === "sms" ? "SMS" : "البريد"} غير مربوطة.`
    : !name.trim() ? "اكتب اسم الحملة."
    : channel === "email" && !subject.trim() ? "اكتب عنوان البريد."
    : !message.trim() ? "اكتب نص الحملة."
    : count === 0 ? "لا يوجد مستلمون مطابقون."
    : prov.balance !== null && count !== null && count > prov.balance ? "الرصيد لا يكفي لهذا العدد."
    : "";
  return (
    <Modal title="إنشاء حملة" onClose={onClose} wide>
      <label className="lb mt-0" htmlFor="camp-name">اسم الحملة *</label>
      <input id="camp-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="inp" placeholder="مثال: عرض نهاية الأسبوع" />
      <label className="lb">القناة *</label>
      <div className="grid grid-cols-2 gap-2">
        {(["sms", "email"] as Channel[]).map((k) => (
          <button key={k} type="button" disabled={!providers[k]} aria-pressed={channel === k} onClick={() => setChannel(k)} className={`btn ${channel === k ? "" : "btn-white"}`}>
            {k === "sms" ? "SMS" : "بريد إلكتروني"}
            {!providers[k] && <span className="text-[10px] font-normal">(غير مربوط)</span>}
          </button>
        ))}
      </div>
      {prov && <p className="sub">المزود: {prov.name}{prov.sender ? ` · المرسل ${prov.sender}` : ""}{prov.balance !== null ? ` · الرصيد ${prov.balance.toLocaleString("en-US")}` : ""}</p>}
      <label className="lb">الجمهور</label>
      <p className="sub mt-0">بدون شروط تصل الحملة لكل العملاء الموافقين على الرسائل التسويقية{channel === "email" ? " ولديهم بريد" : ""}.</p>
      <RuleBuilder fields={fields} rules={rules} onChange={setRules} extra={extra} />
      <AudienceCount count={count} noConsent={noConsent} loading={loading} error={error} />
      {channel === "email" && (
        <>
          <label className="lb" htmlFor="camp-subj">عنوان البريد *</label>
          <input id="camp-subj" value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} className="inp" />
        </>
      )}
      <MessageField id="camp-msg" value={message} onChange={setMessage} max={channel === "sms" ? 480 : 2000} rows={channel === "sms" ? 3 : 6} label="نص الحملة" sync={false} />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-am" disabled={pending || !!reason} onClick={() => start(async () => { const r = await createCampaign({ name, channel, rules, subject, message }); setRes(r); if (r.ok) { setName(""); setMessage(""); setSubject(""); } })}>
          {pending ? "جاري الإرسال…" : "إرسال الحملة"}
        </button>
        {reason && <span className="text-xs text-mut">{reason}</span>}
      </div>
      <Notice res={res} onClose={() => setRes(null)} />
    </Modal>
  );
}

export function CampaignsClient({
  customers, pushThisMonth, providers, fields, extra,
}: { customers: number; pushThisMonth: number; providers: Providers; fields: FieldLite[]; extra: ExtraOptions }) {
  const [modal, setModal] = useState<"" | "connect" | "create">("");
  const connected = !!(providers.sms || providers.email);
  const close = () => setModal("");
  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">الحملات</h1>
          <p className="sub">حملات SMS والبريد لعملائك الموافقين على الرسائل التسويقية.</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <button type="button" className="btn" disabled={!connected} onClick={() => setModal("create")}>
            <Icon name="plus" size={14} /> إنشاء حملة
          </button>
          {!connected && <span className="max-w-[260px] text-end text-[11px] text-mut" data-testid="create-reason">غير متاح: اربط مزود SMS أو بريد أولا لإنشاء حملة.</span>}
        </div>
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="box"><div className="kv en">{customers.toLocaleString("en-US")}</div><div className="kl">إجمالي العملاء</div></div>
        <div className="box"><div className="kv">مجاني</div><div className="kl">الإشعارات بلا حدود · أُرسل <span className="en">{pushThisMonth.toLocaleString("en-US")}</span> هذا الشهر</div></div>
        <div className="box relative pe-11">
          <button type="button" onClick={() => setModal("connect")} className="absolute end-2 top-2 grid h-9 w-9 place-items-center rounded-md border border-line text-mut hover:text-navy max-md:h-11 max-md:w-11" aria-label="إعداد مزود SMS"><Icon name="gear" size={14} /></button>
          {providers.sms ? <div className="kv en">{providers.sms.balance === null ? "—" : providers.sms.balance.toLocaleString("en-US")}</div> : <div className="kv text-mut">—</div>}
          <div className="kl">رصيد <bdi>SMS</bdi>{providers.sms?.test ? " (تجريبي)" : providers.sms ? "" : " · غير مربوط"}</div>
        </div>
        <div className="box relative pe-11">
          <button type="button" onClick={() => setModal("connect")} className="absolute end-2 top-2 grid h-9 w-9 place-items-center rounded-md border border-line text-mut hover:text-navy max-md:h-11 max-md:w-11" aria-label="إعداد مزود البريد"><Icon name="gear" size={14} /></button>
          {providers.email ? <div className="kv en">{providers.email.balance === null ? "—" : providers.email.balance.toLocaleString("en-US")}</div> : <div className="kv text-mut">—</div>}
          <div className="kl">رصيد البريد{providers.email?.test ? " (تجريبي)" : providers.email ? "" : " · غير مربوط"}</div>
        </div>
      </div>
      {!connected ? (
        <div className="my-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber px-4 py-3 text-navy" data-testid="provider-banner">
          <span className="text-sm font-semibold">لإنشاء الحملات، اربط مزود SMS أو بريد إلكتروني.</span>
          <button type="button" className="btn bg-navy py-2 text-white" onClick={() => setModal("connect")}>اربط مزود SMS أو بريد</button>
        </div>
      ) : (
        <div className="my-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm">
          <span>
            متصل: {[providers.sms && `SMS (${providers.sms.name})`, providers.email && `البريد (${providers.email.name})`].filter(Boolean).join(" · ")}
          </span>
          <button type="button" className="btn btn-white py-1.5 text-xs" onClick={() => setModal("connect")}>إدارة المزودين</button>
        </div>
      )}
      {modal === "connect" && <ConnectModal providers={providers} onClose={close} />}
      {modal === "create" && <CreateModal providers={providers} fields={fields} extra={extra} onClose={close} />}
    </>
  );
}
