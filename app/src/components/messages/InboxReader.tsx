"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { toggleStar, setRead, replyInbox } from "@/app/dashboard/messages/actions";
import { Notice, type Res } from "./RunNow";
import { formatPhone } from "@/lib/phone";
import { fmtDateTime } from "./time";

export type ThreadMsg = { id: string; direction: "in" | "out"; subject: string; body: string; createdAt: string; opened: boolean };

export function InboxReader({
  msg,
  customer,
  thread,
}: {
  msg: { id: string; direction: "in" | "out"; subject: string; read: boolean; starred: boolean; replied: boolean };
  customer: { id: string; name: string; phone: string; email: string };
  thread: ThreadMsg[];
}) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Res>(null);
  const [reply, setReply] = useState("");
  // opening an unread incoming message marks it read
  useEffect(() => {
    if (msg.direction === "in" && !msg.read) start(async () => void (await setRead(msg.id, true)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msg.id]);

  return (
    <div className="flex h-full flex-col" data-testid="inbox-reader">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="h2 break-words text-[16px]" dir="auto">{msg.subject || "بدون عنوان"}</h2>
          <p className="sub mt-0.5">
            {customer.id ? (
              <Link href={`/dashboard/customers/${customer.id}`} className="break-words font-semibold text-info hover:underline" dir="auto">{customer.name}</Link>
            ) : (
              <b dir="auto" className="break-words">{customer.name}</b>
            )}
            {/* .en sets direction:ltr, which flips logical margins: the gap goes on a wrapper in the page direction */}
            {customer.phone && <span className="ms-2 inline-block"><bdi className="en" dir="ltr">{formatPhone(customer.phone)}</bdi></span>}
            {customer.email && <span className="ms-2 inline-block break-all"><bdi className="en" dir="ltr">{customer.email}</bdi></span>}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" disabled={pending} onClick={() => start(async () => setRes(await toggleStar(msg.id)))} aria-pressed={msg.starred} className={`btn btn-white py-1.5 text-xs ${msg.starred ? "text-amber-700" : ""}`}>
            <Icon name="star" size={14} /> {msg.starred ? "في المفضلة" : "إلى المفضلة"}
          </button>
          {msg.direction === "in" && (
            <button type="button" disabled={pending} onClick={() => start(async () => setRes(await setRead(msg.id, !msg.read)))} className="btn btn-white py-1.5 text-xs">
              <Icon name="eye" size={14} /> {msg.read ? "تعليم كغير مقروءة" : "تعليم كمقروءة"}
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto bg-surface px-5 py-4" aria-label="المحادثة">
        {thread.map((t) => (
          <div key={t.id} className={`flex ${t.direction === "out" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${t.direction === "out" ? "rounded-ee-md bg-navy text-white" : "rounded-es-md border border-line bg-white text-ink"} ${t.id === msg.id ? "ring-2 ring-amber/60" : ""}`}>
              {t.subject && <div className={`mb-0.5 text-[11px] font-semibold ${t.direction === "out" ? "text-white/70" : "text-mut"}`}>{t.subject}</div>}
              <p className="whitespace-pre-wrap break-words">{t.body}</p>
              <div className={`mt-1 flex items-center gap-1.5 text-[10.5px] ${t.direction === "out" ? "text-white/60" : "text-mut"}`}>
                <span className="en">{fmtDateTime(t.createdAt)}</span>
                {t.direction === "out" && <span>· {t.opened ? "فتحها العميل" : "أُرسلت"}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <footer className="border-t border-line px-5 py-3">
        <label className="lb mt-0 break-words" htmlFor="inbox-reply">الرد على <bdi>{customer.name}</bdi></label>
        <textarea id="inbox-reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={2000} className="inp resize-y" placeholder="اكتب ردك هنا…" />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn btn-am"
            disabled={pending || !reply.trim()}
            onClick={() => start(async () => { const r = await replyInbox(msg.id, reply); setRes(r); if (r.ok) setReply(""); })}
          >
            <Icon name="upload" size={14} /> {pending ? "جاري الإرسال…" : "إرسال الرد"}
          </button>
          {!reply.trim() && <span className="text-xs text-mut">اكتب نص الرد لتفعيل الإرسال.</span>}
          <span className="text-[11px] text-mut">يُسجَّل الرد في سجل الإرسال، ويصل بالبريد بعد ربط مزوّد البريد.</span>
        </div>
        <Notice res={res} onClose={() => setRes(null)} />
      </footer>
    </div>
  );
}
