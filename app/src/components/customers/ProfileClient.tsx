"use client";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { LockPreview } from "@/components/dash/LockPreview";
import { deleteCustomerAction, sendCustomerPush } from "@/app/dashboard/customers/actions";
import { Modal } from "./Modal";
import { DateField } from "@/components/ui/DateField";
import { fromRiyadhInput } from "@/components/ui/riyadh";
import { ACTION_FAILED, attempt } from "@/components/ui/States";

export function CopyLink({ url, label }: { url: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="box">
      <div className="kl mb-1.5">{label}</div>
      <div className="flex items-center gap-2">
        <a href={url} target="_blank" rel="noreferrer" className="en min-w-0 flex-1 truncate py-1 text-xs text-info underline max-md:py-3.5" dir="ltr">{url}</a>
        <button
          type="button"
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-mut hover:text-navy max-md:min-h-11"
          aria-live="polite"
          onClick={() => {
            navigator.clipboard?.writeText(url).catch(() => {});
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          }}
        >
          <Icon name={ok ? "check" : "copy"} size={13} />
          {ok ? "تم النسخ" : "نسخ"}
        </button>
      </div>
    </div>
  );
}

/**
 * «حذف بيانات العميل»: the dialog lists what goes (with counts), says it cannot be undone, and stays disabled until
 * the merchant types «حذف» or the customer's phone number (checked again on the server).
 */
export function DeleteCustomer({ id, name, phone, items }: { id: string; name: string; phone: string; items: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const inputId = useId();
  const hintId = useId();
  const ready = typed.trim().length > 0;
  const close = () => {
    setOpen(false);
    setTyped("");
    setErr("");
  };
  return (
    <>
      <button type="button" className="btn btn-danger" onClick={() => setOpen(true)} data-testid="delete-customer">
        <Icon name="trash" size={15} /> حذف بيانات العميل
      </button>
      <Modal open={open} onClose={close} title="حذف بيانات العميل" width={460}>
        <form method="post"
          onSubmit={(e) => {
            e.preventDefault();
            setErr("");
            if (!ready) return setErr("اكتب «حذف» أو رقم جوال العميل للتأكيد");
            start(async () => {
              const r = await attempt(deleteCustomerAction(id, typed));
              if (r === null) return setErr(ACTION_FAILED);
              if ("error" in r && r.error) return setErr(r.error);
              router.push("/dashboard/customers");
              router.refresh();
            });
          }}
        >
          <p className="text-sm leading-7">
            ستُحذف كل البيانات المحفوظة عن <bdi dir="auto" className="font-semibold">{name}</bdi> نهائيًا:
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink/85" data-testid="delete-items">
            {items.map((x) => <li key={x}>{x}</li>)}
          </ul>
          <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">لا يمكن التراجع عن الحذف. صدّر بيانات العميل أولا إذا احتجت نسخة منها.</p>
          <label className="lb" htmlFor={inputId}>
            للتأكيد اكتب «حذف» أو رقم جوال العميل (<bdi className="en" dir="ltr">{phone}</bdi>)
          </label>
          <input
            id={inputId}
            className="inp"
            dir="auto"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-describedby={err ? hintId : undefined}
            aria-invalid={err ? true : undefined}
            data-testid="delete-confirm"
          />
          {err && <p id={hintId} role="alert" className="mt-2 text-sm text-bad">{err}</p>}
          <div className="mt-4 flex gap-2">
            <button className="btn flex-1 !bg-bad disabled:opacity-50" disabled={!ready || pending}>
              {pending ? "جاري الحذف…" : "حذف نهائيًا"}
            </button>
            <button type="button" className="btn btn-gh" onClick={close}>إلغاء</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function CustomerPush({
  customerId,
  brand,
  cards,
}: {
  customerId: string;
  brand: string;
  cards: { cardId: string; name: string; installed: boolean; push: boolean }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cardId, setCardId] = useState(cards[0]?.cardId ?? "");
  const [mode, setMode] = useState<"now" | "later">("now");
  const [when, setWhen] = useState("");
  const [msg, setMsg] = useState("");
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const card = cards.find((c) => c.cardId === cardId);

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
      <div className="box">
        <h2 className="h2">إرسال إشعار لهذا العميل <span className="bd bd-bl ms-1">مجاني</span></h2>
        <p className="sub">تظهر الرسالة على شاشة قفل جوال العميل وفي ظهر البطاقة.</p>
        {cards.length === 0 ? (
          <p className="mt-4 rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber-800">لا يمكن الإرسال: لا توجد بطاقة لهذا العميل. أصدر له بطاقة من تبويب «الملف» أولا.</p>
        ) : (
          <form method="post"
            onSubmit={(e) => {
              e.preventDefault();
              setRes(null);
              if (!msg.trim()) return setRes({ ok: false, text: "اكتب نص الرسالة" });
              const at = mode === "later" ? fromRiyadhInput(when) : null;
              if (mode === "later" && !at) return setRes({ ok: false, text: "اختر موعد الإرسال" });
              start(async () => {
                const r = await attempt(sendCustomerPush({ customerId, cardId, message: msg, scheduledAt: at ? at.toISOString() : undefined }));
                if (!r) return setRes({ ok: false, text: ACTION_FAILED });
                if ("error" in r && r.error) return setRes({ ok: false, text: r.error });
                setRes({ ok: true, text: "scheduled" in r && r.scheduled ? "تمت جدولة الإشعار." : "أُرسل الإشعار إلى أجهزة العميل المشتركة في الإشعارات." });
                setMsg("");
                router.refresh();
              });
            }}
          >
            <label className="lb" htmlFor="cp-card">البطاقة</label>
            <select id="cp-card" className="inp" value={cardId} onChange={(e) => setCardId(e.target.value)}>
              {cards.map((c) => <option key={c.cardId} value={c.cardId}>{c.name}</option>)}
            </select>
            {card && !card.installed && <p className="mt-1.5 text-xs text-amber-700">ملاحظة: لم يثبّت العميل هذه البطاقة بعد، لذا لن تظهر الرسالة على جواله حتى يثبّتها.</p>}
            <label className="lb">موعد الإرسال</label>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex min-h-11 items-center gap-1.5 md:min-h-0"><input type="radio" name="cp-when" checked={mode === "now"} onChange={() => setMode("now")} className="h-4 w-4 accent-[#0E3B43]" /> الآن</label>
              <label className="flex min-h-11 items-center gap-1.5 md:min-h-0"><input type="radio" name="cp-when" checked={mode === "later"} onChange={() => setMode("later")} className="h-4 w-4 accent-[#0E3B43]" /> جدولة</label>
            </div>
            {mode === "later" && <DateField withTime className="mt-2" label="موعد الجدولة (بتوقيت الرياض)" value={when} onChange={setWhen} />}
            <label className="lb" htmlFor="cp-msg">نص الرسالة *</label>
            <textarea id="cp-msg" dir="auto" className="inp h-28 resize-none" maxLength={240} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="مثال: لديك مكافأة بانتظارك، نراك قريبًا!" />
            <div className="mt-1 text-end text-[11px] text-mut en">{msg.length}/240</div>
            <button className="btn btn-am mt-2 w-full">{pending ? "جاري الإرسال…" : mode === "later" ? "جدولة" : "إرسال"}</button>
            {res && <p role={res.ok ? "status" : "alert"} className={`mt-2 text-sm ${res.ok ? "text-ok" : "text-bad"}`}>{res.text}</p>}
          </form>
        )}
      </div>
      <LockPreview brand={brand} text={msg || "اكتب رسالتك لترى المعاينة هنا"} />
    </div>
  );
}
