import Link from "next/link";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { Icon } from "@/components/Icon";
import { InboxReader, type ThreadMsg } from "@/components/messages/InboxReader";
import { relTime, pl } from "@/components/messages/time";
import { configFromRow, fixTanween } from "@/lib/cardModel";
import { formatPhone } from "@/lib/phone";
import { cardTypeInfo } from "@/config/cardTypes";
import { inboxAddStamp } from "./inbox-actions";
import { loadStampLife } from "@/components/customer/server";
import { Stars } from "@/components/customers/Modal";
import { devProbe } from "@/lib/devProbe";

/** Idempotency key for the «+1» form: one per render, so a double submit of the same form is counted once (server dedupes). */
const newRequestId = () => globalThis.crypto.randomUUID();

const FOLDERS = [
  ["all", "كل الرسائل", "chat"],
  ["starred", "المفضلة", "star"],
  ["sent", "المرسلة", "upload"],
  ["received", "المستلمة", "download"],
  ["opened", "المفتوحة", "eye"],
  ["unread", "غير المقروءة", "bell"],
  ["replied", "المردود عليها", "check"],
] as const;
type Folder = (typeof FOLDERS)[number][0];

type Msg = { direction: string; starred: boolean; opened: boolean; read: boolean; replied: boolean };
const inFolder = (f: Folder, x: Msg) =>
  f === "all" ? true
  : f === "starred" ? x.starred
  : f === "sent" ? x.direction === "out"
  : f === "received" ? x.direction === "in"
  : f === "opened" ? x.opened
  : f === "unread" ? x.direction === "in" && !x.read
  : x.replied;

export default async function Inbox({ searchParams }: { searchParams: Promise<{ f?: string; id?: string; q?: string; qa?: string; ok?: string }> }) {
  const m = await requireMerchant();
  await devProbe("messages");
  const sp = await searchParams;
  const folder: Folder = (FOLDERS.find(([k]) => k === sp.f)?.[0] ?? "all") as Folder;
  const q = (sp.q ?? "").trim();
  // customer- and merchant-typed text: WebKit-safe tanween at render (rows saved before the rule, customers' own text)
  const msgs = (await db.inboxMessage.findMany({ where: { merchantId: m.id }, orderBy: { createdAt: "desc" } })).map((x) => ({ ...x, subject: fixTanween(x.subject), body: fixTanween(x.body) }));
  const custIds = [...new Set(msgs.map((x) => x.customerId).filter(Boolean))] as string[];
  const customers = await db.customer.findMany({ where: { merchantId: m.id, id: { in: custIds } }, select: { id: true, name: true, phone: true, email: true } });
  const cu = new Map(customers.map((c) => [c.id, c]));
  const who = (id: string | null) => (id && cu.get(id)?.name) || "عميل غير معروف";
  const counts = Object.fromEntries(FOLDERS.map(([k]) => [k, msgs.filter((x) => inFolder(k, x)).length]));
  const list = msgs.filter((x) => inFolder(folder, x)).filter((x) => !q || `${who(x.customerId)} ${x.subject} ${x.body}`.includes(q));
  const sel = msgs.find((x) => x.id === sp.id) ?? null;
  const thread: ThreadMsg[] = sel
    ? msgs
        .filter((x) => (sel.customerId ? x.customerId === sel.customerId : x.id === sel.id))
        .sort((a, b) => +a.createdAt - +b.createdAt)
        .map((x) => ({ id: x.id, direction: x.direction as "in" | "out", subject: x.subject, body: x.body, createdAt: x.createdAt.toISOString(), opened: x.opened }))
    : [];
  const now = new Date();
  const href = (p: { f?: string; id?: string }) => {
    const u = new URLSearchParams();
    const f = p.f ?? folder;
    if (f !== "all") u.set("f", f);
    if (q) u.set("q", q);
    if (p.id) u.set("id", p.id);
    const s = u.toString();
    return `/dashboard/messages${s ? `?${s}` : ""}`;
  };
  const selCu = sel?.customerId ? cu.get(sel.customerId) : undefined;
  const details = selCu
    ? await db.customer.findUnique({
        where: { id: selCu.id },
        include: {
          cards: { include: { card: true }, orderBy: { createdAt: "desc" } },
          feedbacks: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      })
    : null;
  const backHref = href({ id: sel?.id });
  const lives = new Map(
    details ? await Promise.all(details.cards.map(async (cc) => [cc.id, await loadStampLife(cc, configFromRow(cc.card))] as const)) : [],
  );

  return (
    <main className={`grid min-h-[calc(100vh-118px)] bg-white lg:grid-cols-[210px_300px_minmax(0,1fr)] xl:grid-cols-[190px_270px_minmax(0,1fr)_270px]`} data-testid="inbox">
      {/* folders (phones: hidden while a conversation is open; the reader has a back link) */}
      <nav className={`min-w-0 border-b border-line p-4 lg:border-b-0 lg:border-e lg:bg-canvas ${sel ? "max-lg:hidden" : ""}`} aria-label="مجلدات الوارد">
        <h1 className="h1 mb-3">البريد الوارد</h1>
        <form className="relative mb-3" role="search">
          {folder !== "all" && <input type="hidden" name="f" value={folder} />}
          <input name="q" defaultValue={q} placeholder="بحث" aria-label="بحث في الرسائل" className="inp py-2 pe-9 text-[13px]" />
          <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-mut"><Icon name="search" size={15} /></span>
        </form>
        <ul className="flex gap-1 overflow-x-auto lg:block">
          {FOLDERS.map(([k, label, ic]) => (
            <li key={k}>
              <Link href={href({ f: k })} className={`flex min-h-11 items-center justify-between gap-3 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] lg:min-h-0 ${folder === k ? "bg-canvas font-semibold text-navy lg:bg-(--hc-chip)" : "text-ink hover:bg-canvas/60 lg:hover:bg-(--hc-chip)/60"}`} aria-current={folder === k ? "page" : undefined}>
                <span className="flex items-center gap-2"><Icon name={ic} size={15} />{label}</span>
                <span className={`en text-xs ${k === "unread" && counts[k] ? "rounded-full bg-amber px-1.5 font-bold text-navy" : "text-mut"}`} data-testid={`count-${k}`}>{counts[k]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* list */}
      <section className={`min-w-0 border-b border-line lg:border-b-0 lg:border-e ${sel ? "max-lg:hidden" : ""}`} aria-label="الرسائل">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="h2">{FOLDERS.find(([k]) => k === folder)?.[1]}</h2>
          <span className="en text-xs text-mut">{list.length}</span>
        </div>
        {list.length === 0 ? (
          <div className="grid place-items-center gap-2 px-4 py-16 text-center text-sm text-mut">
            <Icon name="chat" size={26} />
            {/* its own wrapping block: as a bare text node it ran past the narrow column (QA 2026-12-08) */}
            <p className="w-full min-w-0 max-w-[280px] break-words leading-6">
              {q ? "لا توجد رسائل تطابق البحث." : msgs.length ? "لا توجد رسائل في هذا المجلد." : "لا توجد رسائل بعد. ستظهر هنا ردود عملائك ورسائلهم."}
            </p>
            {q || msgs.length ? (
              <Link href="/dashboard/messages" className="btn btn-white mt-1">عرض كل الرسائل</Link>
            ) : (
              <Link href="/dashboard/messages/push" className="btn mt-1">أرسل أول إشعار لعملائك</Link>
            )}
          </div>
        ) : (
          <ul className="max-h-[calc(100vh-170px)] overflow-y-auto">
            {list.map((x) => {
              const on = sel?.id === x.id;
              const unread = x.direction === "in" && !x.read;
              return (
                <li key={x.id}>
                  <Link href={href({ id: x.id })} className={`block border-b border-line px-4 py-3 transition ${on ? "bg-navy/[.06]" : "hover:bg-canvas/60"}`} data-testid="inbox-item">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`flex min-w-0 items-center gap-1.5 text-[13px] ${unread ? "font-bold text-navy" : "text-ink"}`}>
                        {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-amber" aria-label="غير مقروءة" />}
                        <span className="truncate" dir="auto" title={who(x.customerId)}>{x.direction === "out" ? `إلى: ${who(x.customerId)}` : who(x.customerId)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[11px] text-mut">
                        {x.starred && <span className="text-amber"><Icon name="star" size={12} /></span>}
                        {relTime(x.createdAt, now)}
                      </span>
                    </div>
                    <div className={`mt-0.5 truncate text-[12.5px] ${unread ? "font-semibold text-ink" : "text-ink"}`}>{x.subject || "بدون عنوان"}</div>
                    <div className="truncate text-xs text-mut">{x.body}</div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* reading pane */}
      <section className="min-w-0" aria-label="قراءة الرسالة">
        {sel && (
          <Link href={href({})} className="flex min-h-11 items-center gap-1.5 border-b border-line px-4 text-[13px] font-semibold text-navy lg:hidden" data-testid="inbox-back">
            <Icon name="prev" size={16} /> كل الرسائل
          </Link>
        )}
        {sel ? (
          <InboxReader
            key={sel.id}
            msg={{ id: sel.id, direction: sel.direction as "in" | "out", subject: sel.subject, read: sel.read, starred: sel.starred, replied: sel.replied }}
            customer={{ name: who(sel.customerId), phone: selCu?.phone ?? "", email: selCu?.email ?? "", id: sel.customerId ?? "" }}
            thread={thread}
          />
        ) : (
          <div className="grid h-full min-h-[300px] place-items-center text-center text-sm text-mut">
            <span className="grid justify-items-center gap-2"><Icon name="chat" size={26} />اختر رسالة لقراءتها والرد عليها.</span>
          </div>
        )}
      </section>

      {/* customer details pane: on wide screens the 4th column is always there (placeholder until a message is open) */}
      {!details && (
        <aside className="hidden min-w-0 border-s border-line xl:grid xl:place-items-center" aria-label="تفاصيل العميل">
          <span className="grid justify-items-center gap-2 px-4 text-center text-sm text-mut"><Icon name="users" size={26} />{sel ? "لا توجد تفاصيل لهذا المرسل." : "تظهر هنا بيانات العميل وبطاقاته."}</span>
        </aside>
      )}
      {details && (
        <aside className="min-w-0 border-t border-line bg-canvas/40 p-4 lg:col-span-3 xl:col-span-1 xl:border-s xl:border-t-0" aria-label="تفاصيل العميل" data-testid="inbox-details" id="inbox-details">
          {sp.qa && (
            <p role="status" data-testid="inbox-qa" className={`mb-3 rounded-lg px-3 py-2 text-xs ${sp.ok ? "bg-ok-soft text-ok" : "bg-amber/15 text-navy"}`}>{sp.qa}</p>
          )}
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy text-base font-bold text-white" aria-hidden>{details.name.trim().charAt(0) || "؟"}</span>
            <div className="min-w-0">
              <div className="line-clamp-2 break-words font-semibold text-navy" dir="auto" title={details.name}>{details.name}</div>
              {details.phone && <bdi className="en block truncate text-xs text-mut" dir="ltr">{formatPhone(details.phone)}</bdi>}
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-white p-2"><dt className="text-mut">انضم</dt><dd className="mt-0.5 font-medium text-ink">{relTime(details.createdAt, now)}</dd></div>
            <div className="rounded-lg bg-white p-2"><dt className="text-mut">آخر تقييم</dt><dd className="mt-0.5 font-medium text-ink">{details.feedbacks[0] ? <Stars value={details.feedbacks[0].rating} size={13} /> : "لا يوجد"}</dd></div>
          </dl>

          <div className="mt-4 grid gap-2">
            <Link href={`/dashboard/customers/${details.id}`} className="btn btn-white justify-center text-[13px]"><Icon name="users" size={15} />فتح ملف العميل</Link>
            <Link href={`/dashboard/customers/${details.id}?tab=push`} className="btn btn-white justify-center text-[13px]"><Icon name="bell" size={15} />إرسال إشعار</Link>
          </div>

          <h3 className="mt-5 mb-2 text-xs font-semibold text-mut">البطاقات ({details.cards.length})</h3>
          {details.cards.length === 0 ? (
            <p className="rounded-lg bg-white p-3 text-xs text-mut">لا يملك هذا العميل أي بطاقة بعد.</p>
          ) : (
            <ul className="grid gap-2">
              {details.cards.map((cc) => {
                const t = cardTypeInfo(cc.card.type);
                const total = cc.card.type === "stamp" ? Math.max(1, configFromRow(cc.card).design.stampCount) : 0;
                const stat =
                  cc.card.type === "stamp" ? `${lives.get(cc.id)?.active ?? cc.stamps} من ${pl(total, "ختم واحد", "ختمين", "أختام", "ختمًا")}`
                  : cc.card.type === "reward" ? pl(cc.points, "نقطة واحدة", "نقطتان", "نقاط", "نقطة")
                  : cc.card.type === "cashback" || cc.card.type === "gift" ? `${cc.balance} ر.س`
                  : pl(cc.visits, "زيارة واحدة", "زيارتان", "زيارات", "زيارة");
                const blocked = cc.status === "removed" ? "حذفها العميل من جواله" : "";
                const testMode = cc.card.status !== "active";
                return (
                  <li key={cc.id} className="rounded-xl border border-line bg-white p-3" data-testid="inbox-card">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-navy"><Icon name={t.icon} size={15} /><span className="truncate">{cc.card.name}</span></span>
                      <span className="shrink-0 rounded-full bg-canvas px-2 py-0.5 text-[11px] text-mut">{t.name}</span>
                    </div>
                    {cc.card.type === "stamp" && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-label="تقدّم الأختام" aria-valuemin={0} aria-valuemax={total} aria-valuenow={lives.get(cc.id)?.active ?? cc.stamps}>
                        <div className="h-full rounded-full bg-amber" style={{ width: `${Math.min(100, ((lives.get(cc.id)?.active ?? cc.stamps) / total) * 100)}%` }} />
                      </div>
                    )}
                    <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11.5px]">
                      <dt className="text-mut">الرصيد</dt><dd className="font-medium text-ink">{stat}</dd>
                      <dt className="text-mut">مكافآت متاحة</dt><dd className="font-medium text-ink">{cc.rewardsAvailable}</dd>
                      <dt className="text-mut">آخر زيارة</dt><dd className="font-medium text-ink">{cc.lastVisitAt ? relTime(cc.lastVisitAt, now) : "لم يزر بعد"}</dd>
                      <dt className="text-mut">الرقم</dt><dd className="en font-medium text-ink" dir="ltr">{cc.code}</dd>
                    </dl>
                    {blocked ? (
                      <p className="mt-2 rounded-md bg-canvas px-2 py-1.5 text-[11px] text-mut">لا يمكن إضافة ختم: {blocked}.</p>
                    ) : (
                      <form action={inboxAddStamp} className="mt-2">
                        {testMode && <p className="mb-1.5 text-[11px] text-amber-800">البطاقة غير مفعّلة: تُسجَّل الإضافة كعملية تجريبية لا تدخل في الإحصاءات.</p>}
                        <input type="hidden" name="id" value={cc.id} />
                        <input type="hidden" name="back" value={backHref} />
                        <input type="hidden" name="requestId" value={newRequestId()} />
                        <button className="btn btn-am w-full justify-center py-1.5 text-[12.5px]" data-testid="inbox-add-stamp">
                          <Icon name="plus" size={14} />{cc.card.type === "stamp" ? "إضافة ختم" : "إضافة زيارة"}
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      )}
    </main>
  );
}
