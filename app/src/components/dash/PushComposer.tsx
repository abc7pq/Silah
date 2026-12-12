"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { sendPushAction } from "@/app/dashboard/messages/actions";
import { MessageField } from "@/components/messages/MessageField";
import { RuleBuilder, useSegmentCount, AudienceCount, type ExtraOptions } from "@/components/messages/RuleBuilder";
import { Notice, type Res } from "@/components/messages/RunNow";
import { usePreview } from "@/components/messages/Preview";
import { isComplete, type FieldLite, type RuleLite } from "@/components/messages/ops";
import { DateField } from "@/components/ui/DateField";
import { fromRiyadhInput, riyadhInput } from "@/components/ui/riyadh";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { fmtRiyadhShort } from "@/lib/pushRules";

/** «عميل واحد / عميلين / 5 عملاء / 131 عميلا» (after «إلى»; no tanween after lam-alef). */
const customersAr = (n: number) =>
  n === 1 ? "عميل واحد" : n === 2 ? "عميلين" : n % 100 >= 3 && n % 100 <= 10 ? `${n.toLocaleString("en-US")} عملاء` : `${n.toLocaleString("en-US")} عميلا`;

type CardLite = { id: string; name: string; status: string };


/** Send push: card → audience (all / segment rule builder with live count) → schedule → message → send. */
// initialRules / initialText: prefilled from the URL (e.g. a «ملخص الأسبوع» action on the dashboard)
export function PushComposer({ cards, fields, extra, defaultCardId, initialRules, initialText }: { cards: CardLite[]; fields: FieldLite[]; extra: ExtraOptions; defaultCardId: string; initialRules?: RuleLite[]; initialText?: string }) {
  const [cardId, setCardId] = useState(defaultCardId);
  const [aud, setAud] = useState<"all" | "segment">(initialRules?.length ? "segment" : "all");
  const [rules, setRules] = useState<RuleLite[]>(initialRules ?? []);
  const [sched, setSched] = useState(false);
  const [when, setWhen] = useState("");
  const [minWhen, setMinWhen] = useState("");
  const [text, setText] = useState(initialText ?? "");
  const [res, setRes] = useState<Res>(null);
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState(false);
  const { setPreview } = usePreview();
  // a prefilled draft (from «ملخص الأسبوع») shows on the phone preview straight away
  useEffect(() => setPreview(initialText ?? ""), [setPreview, initialText]);
  // switching to "schedule": earliest = in a minute, default = in an hour (Riyadh wall-clock time)
  const pickSchedule = () => {
    setSched(true);
    setMinWhen(riyadhInput(new Date(Date.now() + 60_000)));
    if (!when) setWhen(riyadhInput(new Date(Date.now() + 60 * 60_000)));
  };

  const card = cards.find((c) => c.id === cardId);
  const inactive = !!card && card.status !== "active";
  const { count, noConsent, loading, error, incomplete } = useSegmentCount({ cardId, rules: aud === "segment" ? rules : [], fields, skip: !cardId });
  const segEmpty = aud === "segment" && rules.filter((r) => isComplete(r, fields)).length === 0;

  const reason = !cardId
    ? "اختر البطاقة أولا."
    : inactive
      ? `البطاقة «${card!.name}» غير مفعّلة — لا يمكن إرسال إشعارات لعملائها حتى تفعّلها.`
      : segEmpty
        ? "أضف شرطًا مكتملا واحدًا على الأقل للشريحة."
        : count === 0
          ? "لا يوجد عملاء مطابقون لهذا الجمهور."
          : !text.trim()
            ? "اكتب نص الرسالة."
            : sched && !fromRiyadhInput(when)
              ? "حدد وقت الجدولة."
              : "";

  const submit = () =>
    start(async () => {
      setAsk(false);
      const r = await sendPushAction({ cardId, audience: aud, rules, scheduledAt: sched && when ? fromRiyadhInput(when)?.toISOString() : undefined, message: text });
      setRes(r);
      if (r.ok) {
        setText("");
        setPreview("");
      }
    });

  return (
    <div className="mt-3" data-testid="push-composer">
      <label className="lb mt-0" htmlFor="push-card">البطاقة *</label>
      <select id="push-card" value={cardId} onChange={(e) => setCardId(e.target.value)} className="inp">
        <option value="">اختر البطاقة</option>
        {cards.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {c.status === "paused" ? " (موقوفة)" : c.status !== "active" ? " (تجريبية)" : ""}
          </option>
        ))}
      </select>
      {inactive && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">
          <span>{card?.status === "paused" ? "هذه البطاقة موقوفة، لذلك لا تصل إشعاراتها لأي عميل. أعد تفعيلها أولا ثم أرسل." : "هذه البطاقة تجريبية (غير مفعّلة)، لذلك لا تصل إشعاراتها لأي عميل. فعّلها أولا ثم أرسل."}</span>
          <Link href={`/dashboard/cards?activate=${encodeURIComponent(card!.id)}`} className="btn btn-white py-1.5 text-xs" data-testid="activate-card-link">فعّل البطاقة</Link>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" onClick={() => setAud("all")} aria-pressed={aud === "all"} className={`btn ${aud === "all" ? "" : "btn-white"}`}>كل العملاء</button>
        <button type="button" onClick={() => { setAud("segment"); if (!rules.length) setRules([{ field: "visits", op: "gte", value: "3" }]); }} aria-pressed={aud === "segment"} className={`btn ${aud === "segment" ? "" : "btn-white"}`}>
          شريحة محددة
        </button>
      </div>
      {aud === "segment" && (
        <>
          <p className="sub">يستلم الإشعار العملاء الذين تنطبق عليهم كل الشروط معًا.</p>
          <RuleBuilder fields={fields} rules={rules} onChange={setRules} extra={extra} />
        </>
      )}
      {cardId ? <AudienceCount count={count} noConsent={noConsent} loading={loading} error={error} /> : <p className="mt-2 text-center text-[13px] text-mut">اختر البطاقة لمعرفة عدد المستلمين.</p>}
      {aud === "segment" && incomplete > 0 && <p className="text-center text-[11px] text-amber-800">لم يُحتسب {incomplete === 1 ? "شرط واحد غير مكتمل" : `${incomplete} شروط غير مكتملة`}.</p>}

      <div className="mt-3 border-t border-line pt-3">
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-0"><input type="radio" name="when" checked={!sched} onChange={() => setSched(false)} className="h-4 w-4 accent-navy" /> إرسال الآن</label>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-0"><input type="radio" name="when" checked={sched} onChange={pickSchedule} className="h-4 w-4 accent-navy" /> جدولة لوقت لاحق</label>
        </div>
        {sched && (
          <>
          <DateField withTime className="mt-2" label="وقت الجدولة (بتوقيت الرياض)" value={when} min={minWhen || undefined} onChange={setWhen} testId="push-when" />
          <p className="sub mt-1">يُرسل تلقائيًا عند حلول الموعد. تابع حالته في «المهام المجدولة» أسفل الصفحة.</p>
          </>
        )}
      </div>

      <MessageField id="push-text" value={text} onChange={setText} />

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-am" disabled={pending || !!reason} onClick={() => setAsk(true)} data-testid="push-send">
          <Icon name={sched ? "clock" : "bell"} size={15} />
          {pending ? "جاري الإرسال…" : sched ? "جدولة الإشعار" : "إرسال الإشعار"}
        </button>
        {reason && <span className="text-xs text-mut" data-testid="send-reason" aria-live="polite">{reason}</span>}
      </div>
      <Notice res={res} onClose={() => setRes(null)} />
      <ConfirmDialog
        open={ask}
        busy={pending}
        onCancel={() => setAsk(false)}
        onConfirm={submit}
        title={sched ? "جدولة الإشعار؟" : "إرسال الإشعار الآن؟"}
        confirmLabel={sched ? "جدولة" : "إرسال الآن"}
        body={
          <>
            {sched ? "سيُرسل" : "سيصل"} إلى <b data-testid="push-confirm-count">{count === null || loading ? "…" : customersAr(count)}</b>
            {aud === "segment" ? " من الشريحة المحددة" : " (كل عملاء البطاقة)"}
            {card ? <> من بطاقة «{card.name}»</> : null}
            {sched && fromRiyadhInput(when) ? <> في <bdi className="en" dir="ltr">{fmtRiyadhShort(fromRiyadhInput(when)!)}</bdi> بتوقيت الرياض</> : null}. لا يمكن سحب الإشعار بعد وصوله.
          </>
        }
      >
        <p className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm text-ink" dir="auto" data-testid="push-confirm-text">{text}</p>
      </ConfirmDialog>
    </div>
  );
}
