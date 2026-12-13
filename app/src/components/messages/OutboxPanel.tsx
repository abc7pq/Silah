import { db } from "@/lib/db";
import { Icon } from "@/components/Icon";
import { relTime, fmtDateTime } from "./time";
import { DEV_TOOLS } from "@/components/ui/devTools";
import { fixTanween } from "@/lib/cardModel";
import { formatPhone } from "@/lib/phone";

/** Phone numbers («+9665…») keep the plus on the left inside RTL text; names and e-mails take their own direction. */
const toDir = (s: string) => (/^\+?[\d\s()-]+$/.test(s) ? "ltr" : "auto");

const CH: Record<string, [string, string]> = {
  push: ["إشعار", "bd-bl"],
  email: ["بريد", "bd-ok"],
  sms: ["SMS", "bd-am"],
  http: ["HTTP", "bd-gr"],
  meta: ["Meta", "bd-gr"],
};

const PUSH_STATUS: Record<string, [string, string]> = {
  sent: ["وصل للجهاز", "bd-ok"],
  no_subscription: ["لم يفعّل الإشعارات", "bd-gr"],
  failed: ["تعذّر التوصيل", "bd-red"],
  scheduled: ["مجدول", "bd-am"],
};

function sourceLabel(s: string) {
  if (s.startsWith("rule:")) return "قاعدة تلقائية";
  // the promotion prefix first: it also starts with "push:" (review 2026-12-12: promotions showed as «إشعار يدوي»)
  if (s.startsWith("push:promo-")) return "عرض ترويجي";
  if (s.startsWith("push:")) return "إشعار يدوي";
  if (s.startsWith("automation:")) return "أتمتة";
  if (s.startsWith("push-opt-in")) return "ترحيب بعد التفعيل";
  return s ? "أخرى" : "—";
}

/** Latest OutboxLog rows: every push delivered and every e-mail / SMS / HTTP / Meta message recorded. */
export async function OutboxPanel({ merchantId, channels, take = 12, title = "التوصيل لكل عميل" }: { merchantId: string; channels?: string[]; take?: number; title?: string }) {
  const where = { merchantId, ...(channels ? { channel: { in: channels } } : {}) };
  const [rows, total] = await Promise.all([db.outboxLog.findMany({ where, orderBy: { createdAt: "desc" }, take }), db.outboxLog.count({ where })]);
  const now = new Date();
  const pushOnly = !!channels && channels.every((c) => c === "push");
  return (
    // round 22: folded by default; it is the per-customer detail under «الإشعارات المرسلة», not a second history
    <details className="box group mt-3.5" data-testid="outbox-panel">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <h2 className="h2 flex items-center gap-2">
          {title}
          <span className="text-mut transition-transform group-open:rotate-180" aria-hidden><Icon name="chev" size={16} /></span>
        </h2>
        <span className="text-xs text-mut">
          {total ? `أحدث ${Math.min(take, total)} من أصل ${total.toLocaleString("en-US")} في السجل` : ""}
        </span>
      </summary>
      <p className="sub mb-2 mt-2">
        الإشعارات تصل فعليًا إلى أجهزة العملاء الذين فعّلوا الإشعارات أو أضافوا البطاقة إلى المحفظة.
        {/* round 16: the merchant pages show push only; other channels are log-only until a provider exists */}
        {pushOnly ? null : <> أما رسائل البريد و <bdi>SMS</bdi> و <bdi>HTTP</bdi> و <bdi>Meta</bdi> فتُسجَّل هنا{DEV_TOOLS ? " فقط دون إرسال (نسخة التطوير)" : " ولا تُرسل قبل ربط مزوّد الإرسال"}.</>}
      </p>
      {rows.length === 0 ? (
        <div className="py-8 text-center text-sm text-mut">لا توجد رسائل مسجّلة بعد. تظهر هنا كل رسالة تُرسل من الإشعارات اليدوية والتلقائية.</div>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const [chl, tone] = CH[r.channel] ?? [r.channel, "bd-gr"];
            return (
              <li key={r.id} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start sm:gap-3">
                <span className={`bd ${tone} self-start`}>{chl}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-mut">
                    <bdi className="font-bold text-ink" dir={toDir(r.to || "")}>{toDir(r.to || "") === "ltr" ? formatPhone(r.to) : r.to || "—"}</bdi>
                    {r.subject && <span>· <bdi>{fixTanween(r.subject)}</bdi></span>}
                    <span>· {sourceLabel(r.source)}</span>
                    {r.channel === "push" && PUSH_STATUS[r.status] && <span className={`bd ${PUSH_STATUS[r.status][1]}`} data-push-status={r.status}>{PUSH_STATUS[r.status][0]}</span>}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[13px] text-ink" dir="auto">{fixTanween(r.body)}</p>
                </div>
                <time className="whitespace-nowrap text-xs text-mut" dateTime={r.createdAt.toISOString()} title={fmtDateTime(r.createdAt)}>
                  {relTime(r.createdAt, now)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
