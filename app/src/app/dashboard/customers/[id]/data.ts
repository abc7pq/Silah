import "server-only";
import { syncWallets, voidWalletPasses } from "@/lib/wallet/sync";
import { walletState } from "@/lib/wallet/state";
import { db } from "@/lib/db";
import { deleteJobsNaming } from "@/lib/scheduler";
import { listConsents, POLICY_VERSION, CONSENT_KIND_LABEL, CONSENT_SOURCE_LABEL } from "@/lib/consent";
import { Prisma } from "@/generated/prisma/client";

/**
 * PDPL helpers for one customer's data: everything Silah holds about them (export = right of access) and the full
 * removal (right of erasure). Rows linked by a relation cascade from Customer in the database (cards → transactions,
 * Web Push subscriptions, Apple Wallet registrations, wallet sync logs; feedback; consent records). Rows that only
 * point at the customer by value (outbox log addressed to their phone / e-mail / card serial, per-customer push
 * messages) are found here and removed with them.
 */

type Who = { id: string; phone: string; email: string; cards: { code: string }[] };

/** Outbox rows addressed to this customer: `to` is their phone, e-mail or card serial, or «name · serial|phone». */
function outboxWhere(merchantId: string, list: Who[]): Prisma.OutboxLogWhereInput {
  const exact = new Set<string>();
  const tails = new Set<string>();
  for (const c of list) {
    for (const v of [c.phone, c.email, ...c.cards.map((x) => x.code)]) {
      if (!v) continue;
      exact.add(v);
      tails.add(`· ${v}`);
    }
  }
  return { merchantId, OR: [{ to: { in: [...exact] } }, ...[...tails].map((t) => ({ to: { endsWith: t } }))] };
}

/** The values a customer's outbox rows are addressed by: phone, e-mail, card serials. */
const outboxValues = (list: Who[]) => [...new Set(list.flatMap((c) => [c.phone, c.email, ...c.cards.map((x) => x.code)]).filter(Boolean))];

/**
 * The same rows as outboxWhere, as one SQL condition: `to` is one of the values, or its part after the last «· » is
 * (what `endsWith("· value")` matched; the values never contain «·»). One hashed IN per statement instead of ~450
 * `LIKE '%· …'` per chunk of 200 customers over 180 days of the merchant's log (review 2026-12-21C, PERF-4).
 */
function outboxMatchSql(merchantId: string, list: Who[]) {
  const vals = outboxValues(list);
  return Prisma.sql`"merchantId" = ${merchantId} AND ("to" IN (SELECT unnest(${vals}::text[])) OR substring("to" from '· ([^·]*)$') IN (SELECT unnest(${vals}::text[])))`;
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const parse = (s: string) => {
  try {
    return JSON.parse(s || "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
};
const host = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return "";
  }
};

/** Everything about one customer of `merchantId`, as plain JSON (null when the customer is not theirs). */
export async function collectCustomerData(merchantId: string, customerId: string) {
  const c = await db.customer.findFirst({
    where: { id: customerId, merchantId },
    include: {
      merchant: { select: { companyName: true, name: true, email: true, phone: true } },
      feedbacks: { orderBy: { createdAt: "asc" } },
      cards: {
        orderBy: { createdAt: "asc" },
        include: {
          card: { select: { name: true, type: true } },
          transactions: { orderBy: { createdAt: "asc" } },
          subscriptions: { select: { endpoint: true, userAgent: true, createdAt: true, lastOkAt: true } },
          appleDevices: { select: { createdAt: true, lastPushAt: true } },
        },
      },
    },
  });
  if (!c) return null;
  const [consents, outbox, pushes] = await Promise.all([
    listConsents(merchantId, c.id),
    db.outboxLog.findMany({ where: outboxWhere(merchantId, [c]), orderBy: { createdAt: "asc" } }),
    db.pushMessage.findMany({ where: { merchantId, audience: `customer:${c.id}` }, orderBy: { createdAt: "asc" } }),
  ]);
  const [utmSource = "", utmMedium = "", utmCampaign = ""] = (c.utm || "").split("|");
  return {
    about: {
      description: "نسخة من البيانات الشخصية المحفوظة في صِلة عن هذا العميل، صُدّرت بطلب من النشاط التجاري.",
      controller: c.merchant.companyName || c.merchant.name,
      controllerContact: { email: c.merchant.email, phone: c.merchant.phone },
      processor: "صِلة",
      policyVersion: POLICY_VERSION,
      exportedAt: new Date().toISOString(),
      timeZone: "UTC (توقيت الرياض = UTC+3)",
    },
    customer: {
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      birthday: c.birthday,
      gender: c.gender === "m" ? "ذكر" : c.gender === "f" ? "أنثى" : "",
      marketingOptIn: c.marketing,
      source: { utmSource, utmMedium, utmCampaign },
      device: c.device,
      joinedAt: iso(c.createdAt),
      otherFields: parse(c.extra),
    },
    cards: c.cards.map((x) => {
      const ex = parse(x.extra);
      delete ex.walletMessage; // the last pass message is kept under messages below; the rest is card state
      return {
        serial: x.code,
        card: x.card.name,
        type: x.card.type,
        status: x.status,
        stamps: x.stamps,
        points: x.points,
        balance: x.balance,
        totalSpend: x.totalSpend,
        visits: x.visits,
        rewardsAvailable: x.rewardsAvailable,
        rewardsRedeemed: x.rewardsRedeemed,
        referralStamps: x.referralStamps,
        expiresAt: iso(x.expiresAt),
        lastVisitAt: iso(x.lastVisitAt),
        lastRewardAt: iso(x.lastRewardAt),
        lastRedeemAt: iso(x.lastRedeemAt),
        installedVia: x.installedVia,
        // the evidence behind the word: registered iPhones / a confirmed Google save (lib/wallet/state.ts, round 35)
        wallet: walletState({ installedVia: x.installedVia, extra: x.extra, appleDevices: x.appleDevices.length }),
        installedAt: iso(x.installedAt),
        pushOptIn: x.pushOptIn,
        source: x.utm,
        issuedAt: iso(x.createdAt),
        details: ex,
        transactions: x.transactions.map((t) => ({
          at: iso(t.createdAt),
          kind: t.kind,
          amount: t.amount,
          purchase: t.purchase,
          balanceAfter: t.balance,
          channel: t.device.split(":")[0],
          note: t.note,
          test: t.test,
        })),
        pushSubscriptions: x.subscriptions.map((s) => ({ service: host(s.endpoint), userAgent: s.userAgent, subscribedAt: iso(s.createdAt), lastDeliveredAt: iso(s.lastOkAt) })),
        appleWalletDevices: x.appleDevices.map((d) => ({ registeredAt: iso(d.createdAt), lastUpdateAt: iso(d.lastPushAt) })),
      };
    }),
    feedback: c.feedbacks.map((f) => ({ at: iso(f.createdAt), rating: f.rating, comment: f.comment, card: f.cardName })),
    consents: consents.map((r) => ({
      at: iso(r.createdAt),
      kind: r.kind,
      kindLabel: CONSENT_KIND_LABEL[r.kind] ?? r.kind,
      granted: r.granted,
      source: r.source,
      sourceLabel: CONSENT_SOURCE_LABEL[r.source] ?? r.source,
      policyVersion: r.version,
    })),
    messages: {
      notifications: pushes.map((p) => ({ at: iso(p.createdAt), message: p.message, status: p.status, scheduledAt: iso(p.scheduledAt) })),
      sent: outbox.map((o) => ({ at: iso(o.createdAt), channel: o.channel, to: o.to, subject: o.subject, body: o.body, status: o.status })),
    },
  };
}

export type CustomerExport = NonNullable<Awaited<ReturnType<typeof collectCustomerData>>>;

/** Flat CSV (UTF-8 with BOM so Excel shows Arabic): one row per value — section, item, field, value. */
export function exportCsv(data: CustomerExport) {
  const rows: string[][] = [["القسم", "العنصر", "الحقل", "القيمة"]];
  const walk = (section: string, item: string, v: unknown, prefix = "") => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(section, item, x, prefix ? `${prefix}.${k}` : k);
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => walk(section, `${item ? item + " › " : ""}${prefix} ${i + 1}`.trim(), x));
    } else rows.push([section, item, prefix, v === null || v === undefined ? "" : String(v)]);
  };
  walk("about", "", data.about);
  walk("customer", "", data.customer);
  data.cards.forEach((card, i) => walk("cards", `${i + 1} (${card.serial})`, card));
  walk("feedback", "", { feedback: data.feedback });
  walk("consents", "", { consents: data.consents });
  walk("messages", "", data.messages);
  const cell = (s: string) => {
    // spreadsheet formula injection guard + quoting
    const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** What deleting these customers removes (for the confirmation dialog and the audit line). */
export async function customerFootprint(merchantId: string, ids: string[]) {
  const list = await db.customer.findMany({ where: { merchantId, id: { in: ids } }, select: { id: true, phone: true, email: true, cards: { select: { id: true, code: true } } } });
  const ccIds = list.flatMap((c) => c.cards.map((x) => x.id));
  const cids = list.map((c) => c.id);
  const [transactions, feedback, subscriptions, walletDevices, outbox, pushes, consents] = await Promise.all([
    db.transaction.count({ where: { customerCardId: { in: ccIds } } }),
    db.feedback.count({ where: { customerId: { in: cids } } }),
    db.pushSubscription.count({ where: { customerCardId: { in: ccIds } } }),
    db.appleDeviceRegistration.count({ where: { customerCardId: { in: ccIds } } }),
    list.length ? db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "OutboxLog" WHERE ${outboxMatchSql(merchantId, list)}`.then((r) => Number(r[0]?.n ?? 0)) : 0,
    db.pushMessage.count({ where: { merchantId, audience: { in: cids.map((id) => `customer:${id}`) } } }),
    // (wrapped: a dev server still running a Prisma client generated before the ConsentRecord model has no delegate)
    Promise.resolve()
      .then(() => db.consentRecord.count({ where: { merchantId, customerId: { in: cids } } }))
      .catch(() => 0),
  ]);
  return { list, counts: { customers: list.length, cards: ccIds.length, transactions, feedback, consents, subscriptions, walletDevices, messages: outbox + pushes } };
}

/** Undo voidWalletPasses for cards whose delete failed (PERF-4): status and push consent as they were, no Google void
 *  job left pending, no kept voided Apple pass, and a sync so both wallets get the live card back. */
async function restoreVoided(before: { id: string; status: string; pushOptIn: boolean }[], codes: string[]) {
  if (!before.length) return;
  const groups = new Map<string, string[]>();
  for (const c of before) {
    const k = `${c.status}|${c.pushOptIn ? 1 : 0}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(c.id);
  }
  for (const [k, ids] of groups) {
    const [status, push] = k.split("|");
    await db.customerCard.updateMany({ where: { id: { in: ids } }, data: { status, pushOptIn: push === "1" } });
  }
  await db.scheduledJob.deleteMany({ where: { kind: "google_void", status: "pending", dedupeKey: { in: before.map((c) => `gvoid:${c.id}`) } } });
  if (codes.length) await db.voidedPass.deleteMany({ where: { serial: { in: codes } } });
  for (const c of before) syncWallets(c.id, { reason: "customer delete failed, restored" });
}

/**
 * Delete customers of `merchantId` and everything about them. Logs one audit line to the server console (there is no
 * audit table): merchant id and counts only, never names, phones or e-mails.
 */
export async function purgeCustomers(merchantId: string, ids: string[], via: string) {
  let deleted = 0;
  const total = { cards: 0, transactions: 0, feedback: 0, consents: 0, subscriptions: 0, walletDevices: 0, messages: 0 };
  for (let i = 0; i < ids.length; i += 200) {
    const { list, counts } = await customerFootprint(merchantId, ids.slice(i, i + 200));
    if (!list.length) continue;
    const cids = list.map((c) => c.id);
    // the cards as they are before the voiding below marks them removed: put back if the delete fails (PERF-4)
    const before = await db.customerCard.findMany({ where: { customerId: { in: cids } }, select: { id: true, status: true, pushOptIn: true } });
    const ccIds = before.map((c) => c.id);
    // passes in Apple / Google Wallet are voided first (Google at once; iPhones get a refresh push, see voidWalletPasses):
    // it needs the rows, so it cannot wait for the delete
    await voidWalletPasses(cids).catch(() => 0);
    try {
      // scheduled jobs (delayed pushes) point at a customer or a customer card in their JSON payload; jobs and outbox
      // rows go with one set-based statement each (review 2026-12-21C, PERF-4: hundreds of LIKE patterns per chunk could
      // reach the query timeout after the passes were already voided)
      await db.$transaction([
        deleteJobsNaming(merchantId, cids, ccIds),
        db.$executeRaw`DELETE FROM "OutboxLog" WHERE ${outboxMatchSql(merchantId, list)}`,
        db.pushMessage.deleteMany({ where: { merchantId, audience: { in: cids.map((id) => `customer:${id}`) } } }),
        // cascades: cards → transactions, push subscriptions, Apple registrations, wallet logs; feedback; consent records
        db.customer.deleteMany({ where: { merchantId, id: { in: cids } } }),
      ]);
    } catch (e) {
      // the customers are still here: their cards must not stay voided. Put status / push back, drop the Google void
      // jobs and the kept voided Apple passes, and re-sync, so the wallets show the live card again; then report the failure
      await restoreVoided(before, list.flatMap((c) => c.cards.map((x) => x.code))).catch((r) => console.error("[pdpl] restore after a failed delete", r instanceof Error ? r.message : r));
      throw e;
    }
    deleted += list.length;
    for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += counts[k];
  }
  if (deleted)
    console.info(
      `[pdpl:audit] ${new Date().toISOString()} customer data deleted merchant=${merchantId} via=${via} customers=${deleted} ` +
        Object.entries(total).map(([k, v]) => `${k}=${v}`).join(" "),
    );
  return { deleted, ...total };
}
