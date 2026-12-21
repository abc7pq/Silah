"use server";

import { revalidatePath } from "next/cache";
import { syncWallets } from "@/lib/wallet/sync";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { withMerchantLock } from "@/lib/limits";
import { configFromRow, fixedExpiryPassed, initialState, parseMultiRewards } from "@/lib/cardModel";
import { newRefCode, newScanCode, serialCode } from "@/lib/ids";
import { logSend } from "@/lib/outbox";
import { countSegment, parseRules, type Rule } from "@/lib/segments";
import { arCount } from "@/components/dashboard/plural";
import { recordConsents } from "@/lib/consent";
import { NO_OFFERS_MSG } from "@/lib/sendGuard";
import { purgeCustomers } from "./[id]/data";
import { parseNumberInput } from "@/lib/digits";
import { customerPhone, PHONE_SCIENTIFIC_TEXT } from "@/components/customers/phoneInput";
import { cleanName } from "@/lib/phone";
import { riyadhDateKey } from "@/lib/pushRules";
import { pickSendCard, sendBlock } from "@/lib/sendGuard";
import { BIRTHDAY_ERROR, importCellProblem, normBirthday } from "@/lib/birthday";
import { CARD_BUSY, CardBusyError, CONFLICT, freshRefCode, isUniqueViolation, withCardRetry, writeCardGuarded } from "@/lib/scanner";

const TEST_LIMIT = 10; // same as the public issue page: inactive cards allow 10 test cards
const LIST = "/dashboard/customers";

/** Customer names / e-mails: longer input is refused with a message (never cut mid-word without a word). */
const NAME_MAX = 120;
const EMAIL_MAX = 120;

// customer phones (add, edit, CSV) go through customerPhone (components/customers/phoneInput): the join route's form and
// rules, Excel's scientific notation and a «+» inside the number refused (review 2026-12-21C, INPUT-2)

function normGender(g: string) {
  const s = String(g ?? "").trim().toLowerCase();
  if (["m", "male", "man", "ذكر", "رجل", "م"].includes(s)) return "m";
  if (["f", "female", "woman", "أنثى", "انثى", "امرأة", "ث"].includes(s)) return "f";
  return "";
}

/** `activate` = the card id when the issue was stopped by the test-mode limit (the UI links to its activation dialog). */
type IssueResult = { ok: true; created: boolean } | { ok: false; error: string; activate?: string; removed?: string };

/** A card the customer removed from their phone is restored, not issued again (review 2026-12-21C, LC-1). */
const REMOVED_CARD_TEXT = "أزال العميل هذه البطاقة من جواله، ورصيدها محفوظ. استعدها من ملفه بزر «استعادة البطاقة».";

async function issueCard(merchantId: string, customerId: string, cardId: string, note = "إصدار من لوحة التحكم"): Promise<IssueResult> {
  const card = await db.card.findFirst({ where: { id: cardId, merchantId } });
  if (!card) return { ok: false, error: "البطاقة غير موجودة" };
  const have = await db.customerCard.findFirst({ where: { cardId, customerId }, select: { id: true, status: true } });
  if (have) return have.status === "removed" ? { ok: false, error: REMOVED_CARD_TEXT, removed: have.id } : { ok: true, created: false };
  // a paused card issues nothing (as on the join page); it is not a test card either (review 2026-12-19, L1)
  if (card.status === "paused") return { ok: false, error: `«${card.name}» موقوفة مؤقتًا. أعد تفعيلها لإصدار بطاقات جديدة.` };
  const cfg = configFromRow(card);
  // a passed fixed expiry issues nothing here either: the join page refuses it, and a card issued now would be expired
  // at birth (review 2026-12-21, DI-8)
  if (fixedExpiryPassed(cfg.settings)) return { ok: false, error: `انتهت صلاحية «${card.name}»: حدّد تاريخ انتهاء جديدًا قبل إصدار بطاقات منها.` };
  const init = initialState(cfg);
  let code = serialCode();
  while (await db.customerCard.findUnique({ where: { code } })) code = serialCode();
  // a card that is not active is in test mode: the customer card is marked test and so is its transaction
  const test = card.status !== "active";
  const refCode = await freshRefCode();
  try {
    // the limit counts, the card and its «issue» row commit together under this card's issue lock (round 26): two adds
    // at the same moment cannot both pass the test-mode limit or the merchant's own «حد الإصدار»
    const refused = await withMerchantLock(merchantId, `issue:${cardId}`, async (tx): Promise<IssueResult | null> => {
      if (test && (await tx.customerCard.count({ where: { cardId } })) >= TEST_LIMIT)
        return { ok: false, error: `«${card.name}» غير مفعّلة ووصلت إلى حد ${TEST_LIMIT} بطاقات تجريبية. فعّلها لإصدار المزيد.`, activate: card.id };
      if (cfg.settings.maxCards > 0 && (await tx.customerCard.count({ where: { cardId } })) >= cfg.settings.maxCards)
        return { ok: false, error: `اكتمل العدد المتاح من «${card.name}»` };
      const cc = await tx.customerCard.create({
        data: { code, refCode, scanCode: newScanCode(), cardId, customerId, stamps: init.stamps ?? 0, points: init.points ?? 0, balance: init.balance ?? 0, rewardsAvailable: init.rewardsAvailable ?? 0, rewardsRedeemed: init.rewardsRedeemed ?? 0, expiresAt: init.expiresAt, extra: JSON.stringify(test ? { test: true } : {}) },
      });
      await tx.transaction.create({
        data: { merchantId, customerCardId: cc.id, kind: "issue", isNew: true, amount: init.stamps ?? init.points ?? 0, balance: init.stamps ?? init.points ?? init.balance ?? 0, device: "dashboard", note, test },
      });
      return null;
    });
    if (refused) return refused;
  } catch (e) {
    // a double click: the other request issued this customer's card a moment ago (@@unique([cardId, customerId]))
    if (isUniqueViolation(e) && (await db.customerCard.findFirst({ where: { cardId, customerId }, select: { id: true } }))) return { ok: true, created: false };
    throw e;
  }
  return { ok: true, created: true };
}

/** Customer cards created per lock transaction by issueCardsBatch. */
const ISSUE_CHUNK = 200;

/** `n` fresh serial / referral / scan codes, checked against the table (and each other) with one query per pass. */
async function freshCodes(n: number) {
  const codes = Array.from({ length: n }, () => ({ code: serialCode(), refCode: newRefCode(), scanCode: newScanCode() }));
  const fresh = { code: serialCode, refCode: newRefCode, scanCode: newScanCode } as const;
  for (let pass = 0; pass < 5; pass++) {
    const taken = await db.customerCard.findMany({
      where: { OR: [{ code: { in: codes.map((c) => c.code) } }, { refCode: { in: codes.map((c) => c.refCode) } }, { scanCode: { in: codes.map((c) => c.scanCode) } }] },
      select: { code: true, refCode: true, scanCode: true },
    });
    const used = new Set<string>(taken.flatMap((t) => [t.code, t.refCode ?? "", t.scanCode ?? ""]).filter(Boolean));
    const seen = new Set<string>();
    let clash = false;
    for (const c of codes)
      for (const k of ["code", "refCode", "scanCode"] as const) {
        if (used.has(c[k]) || seen.has(c[k])) {
          c[k] = fresh[k]();
          clash = true;
        }
        seen.add(c[k]);
      }
    if (!clash) break;
  }
  return codes;
}

/**
 * The CSV import's and the bulk «إصدار بطاقة»'s issue (review 2026-12-21C, PERF-7): the card and its config are read
 * once, the customers that already hold it with one query, and the cards are created in chunks of ISSUE_CHUNK under the
 * card's issue lock with ONE holder count per chunk (the same test-mode and «حد الإصدار» limits as issueCard). It used
 * to call issueCard per customer, about 10 round trips each: minutes for 5,000 rows inside one server action.
 */
/** Customers of a bulk issue / import whose card of this program was removed from their phone (round 41, UI-7). */
const removedHoldersText = (n: number) =>
  n === 1
    ? "عميل واحد أزال هذه البطاقة من جواله: استعدها من ملفه بزر «استعادة البطاقة»."
    : `${n} من العملاء أزالوا هذه البطاقة من جوالاتهم: استعدها من ملف كل عميل بزر «استعادة البطاقة».`;

async function issueCardsBatch(merchantId: string, customerIds: string[], cardId: string, note: string): Promise<{ issued: number; already: number; removed: number; error?: string; activate?: string }> {
  const out = { issued: 0, already: 0, removed: 0 };
  const ids = [...new Set(customerIds)];
  if (!ids.length) return out;
  const card = await db.card.findFirst({ where: { id: cardId, merchantId } });
  if (!card) return { ...out, error: "البطاقة غير موجودة" };
  const heldRows = await db.customerCard.findMany({ where: { cardId, customerId: { in: ids } }, select: { customerId: true, status: true } });
  const held = new Set(heldRows.map((r) => r.customerId));
  out.already = held.size;
  // a card the customer removed is held but not usable: said apart so the merchant restores it (review R41 UI-7)
  out.removed = heldRows.filter((r) => r.status === "removed").length;
  const todo = ids.filter((id) => !held.has(id));
  if (!todo.length) return out;
  if (card.status === "paused") return { ...out, error: `«${card.name}» موقوفة مؤقتًا. أعد تفعيلها لإصدار بطاقات جديدة.` };
  const cfg = configFromRow(card);
  if (fixedExpiryPassed(cfg.settings)) return { ...out, error: `انتهت صلاحية «${card.name}»: حدّد تاريخ انتهاء جديدًا قبل إصدار بطاقات منها.` };
  const init = initialState(cfg);
  const test = card.status !== "active";
  const maxCards = cfg.settings.maxCards;
  for (let at = 0; at < todo.length; at += ISSUE_CHUNK) {
    const chunk = todo.slice(at, at + ISSUE_CHUNK);
    const codes = await freshCodes(chunk.length);
    let take: string[] = [];
    let made: { id: string; customerId: string }[] = [];
    const refused = await withMerchantLock(merchantId, `issue:${cardId}`, async (tx) => {
      const count = test || maxCards > 0 ? await tx.customerCard.count({ where: { cardId } }) : 0;
      const room = Math.min(test ? TEST_LIMIT - count : Infinity, maxCards > 0 ? maxCards - count : Infinity);
      take = chunk.slice(0, Math.max(0, room));
      if (take.length) {
        // skipDuplicates: a customer issued this card a moment ago (a double click) is left as it is
        made = await tx.customerCard.createManyAndReturn({
          data: take.map((customerId, i) => ({
            ...codes[i], cardId, customerId, stamps: init.stamps ?? 0, points: init.points ?? 0, balance: init.balance ?? 0, rewardsAvailable: init.rewardsAvailable ?? 0, rewardsRedeemed: init.rewardsRedeemed ?? 0, expiresAt: init.expiresAt, extra: JSON.stringify(test ? { test: true } : {}),
          })),
          skipDuplicates: true,
          select: { id: true, customerId: true },
        });
        if (made.length)
          await tx.transaction.createMany({
            data: made.map((cc) => ({ merchantId, customerCardId: cc.id, kind: "issue", isNew: true, amount: init.stamps ?? init.points ?? 0, balance: init.stamps ?? init.points ?? init.balance ?? 0, device: "dashboard", note, test })),
          });
      }
      if (take.length >= chunk.length) return null;
      return test
        ? { error: `«${card.name}» غير مفعّلة ووصلت إلى حد ${TEST_LIMIT} بطاقات تجريبية. فعّلها لإصدار المزيد.`, activate: card.id }
        : { error: `اكتمل العدد المتاح من «${card.name}»` };
    });
    out.issued += made.length;
    // a skipped row: the customer got this card meanwhile, or (never seen) a code collided; the latter goes one by one
    const got = new Set(made.map((m) => m.customerId));
    const missing = take.filter((id) => !got.has(id));
    if (missing.length) {
      const now = new Set((await db.customerCard.findMany({ where: { cardId, customerId: { in: missing } }, select: { customerId: true } })).map((r) => r.customerId));
      for (const id of missing) {
        if (now.has(id)) {
          out.already++;
          continue;
        }
        const r = await issueCard(merchantId, id, cardId, note);
        if (!r.ok) return { ...out, error: r.error, activate: r.activate };
        if (r.created) out.issued++;
        else out.already++;
      }
    }
    if (refused) return { ...out, ...refused };
  }
  return out;
}

/* ---------- Add customer (modal) ---------- */
export async function addCustomerAction(input: { name: string; phone: string; email?: string; birthday?: string; gender?: string; marketing?: boolean; cardId?: string }) {
  const m = await requireMerchant();
  const name = cleanName(input.name);
  const ph = customerPhone(input.phone);
  if (!name) return { error: "أدخل اسم العميل" };
  if (name.length > NAME_MAX) return { error: `الاسم أطول من ${NAME_MAX} حرفًا` };
  if (ph.error !== undefined) return { error: ph.error };
  const phone = ph.phone;
  const email = String(input.email ?? "").trim();
  if (email.length > EMAIL_MAX) return { error: `البريد الإلكتروني أطول من ${EMAIL_MAX} حرفًا` };
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "البريد الإلكتروني غير صحيح" };
  if (input.birthday && !normBirthday(input.birthday)) return { error: BIRTHDAY_ERROR };
  if (await db.customer.findUnique({ where: { merchantId_phone: { merchantId: m.id, phone } } })) return { error: "يوجد عميل بنفس رقم الجوال" };
  let c;
  try {
    c = await db.customer.create({
      data: { merchantId: m.id, name, phone, email, birthday: normBirthday(input.birthday ?? ""), gender: normGender(input.gender ?? ""), marketing: !!input.marketing, utm: "dashboard|manual|", device: "" },
    });
  } catch (e) {
    // a double click: the other submit saved the same phone a moment ago (merchantId_phone is unique; review 2026-12-19, M8)
    if (isUniqueViolation(e)) return { error: "يوجد عميل بنفس رقم الجوال" };
    throw e;
  }
  // the box is pre-ticked since 2026-12-20: an untick is the merchant recording the customer's wish, so both states are logged
  await recordConsents(m.id, c.id, [{ kind: "marketing", granted: !!input.marketing }], "dashboard");
  let warning = "";
  let activate = "";
  if (input.cardId) {
    const r = await issueCard(m.id, c.id, input.cardId, "إضافة يدوية");
    if (!r.ok) {
      warning = r.error;
      activate = r.activate ?? "";
    }
  }
  revalidatePath(LIST);
  return { ok: true, id: c.id, warning, activate };
}

/* ---------- CSV import ---------- */
export type ImportRow = { name: string; phone: string; email?: string; birthday?: string; gender?: string };
const IMPORT_MAX_ROWS = 5000;
/** Customers are created in transactions of this many rows: a failure mid-file leaves whole chunks, never half a row. */
const IMPORT_CHUNK = 200;
/** A cell of the CSV as a bounded string (a number / boolean parsed by the client is kept, anything else is ""). */
const cell = (v: unknown, max: number) => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "").slice(0, max);

/**
 * Result: `created` new customers, `updated` (always 0: the import never changes an existing customer), `skipped` =
 * duplicates + invalid rows, `errors` = every Arabic message (a chunk that could not be saved, a card that could not be
 * issued). The older counters stay for the dialog (HeaderActions.tsx).
 */
export async function importCustomers(rows: ImportRow[], cardId?: string) {
  const m = await requireMerchant();
  // dropped = rows saved without a bad e-mail / birthday cell, so nothing is lost silently (QA 2026-12-08)
  const res = { total: 0, created: 0, updated: 0, skipped: 0, duplicates: 0, invalid: 0, issued: 0, scientificRows: [] as number[], errors: [] as string[], issueErrors: [] as string[], invalidRows: [] as number[], dropped: [] as string[], droppedCount: 0, activate: "" };
  // the action body is whatever the client sent: not an array of objects → refused, not a 500 on `r.name`
  if (!Array.isArray(rows) || !rows.every((r) => r && typeof r === "object" && !Array.isArray(r))) return { ...res, error: "ملف الاستيراد غير صالح: أعد تصدير الملف بصيغة CSV وجرّب مرة أخرى" };
  res.total = rows.length;
  if (rows.length > IMPORT_MAX_ROWS) return { ...res, error: `الحد الأقصى ${IMPORT_MAX_ROWS} صف في الملف الواحد (الملف يحتوي ${rows.length.toLocaleString("en-US")} صفًا). قسّمه إلى ملفات أصغر.` };
  const cardIdStr = typeof cardId === "string" && cardId ? cardId.slice(0, 64) : undefined;
  const seen = new Set<string>();
  const existing = new Set((await db.customer.findMany({ where: { merchantId: m.id }, select: { phone: true } })).map((c) => c.phone));
  const toIssue: string[] = [];
  const dupPhones: string[] = []; // existing customers in the file: resolved to ids with one query (PERF-7)
  const stamp = riyadhDateKey(new Date());
  type Data = { merchantId: string; name: string; phone: string; email: string; birthday: string; gender: string; utm: string; device: string; extra: string };
  const toCreate: Data[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] as Record<string, unknown>;
    const name = cleanName(cell(r.name, 400)).slice(0, NAME_MAX);
    const ph = customerPhone(cell(r.phone, 40));
    if (!name || ph.error !== undefined) {
      res.invalid++;
      if (res.invalidRows.length < 20) res.invalidRows.push(i + 2); // +1 header, +1 human numbering
      // Excel's «9.66512E+11» lost the number's last digits: said with its own sentence (review 2026-12-21C, INPUT-2)
      if (ph.error === PHONE_SCIENTIFIC_TEXT && res.scientificRows.length < 20) res.scientificRows.push(i + 2);
      continue;
    }
    const phone = ph.phone;
    if (seen.has(phone) || existing.has(phone)) {
      res.duplicates++;
      if (cardIdStr && existing.has(phone) && !seen.has(phone)) dupPhones.push(phone);
      seen.add(phone);
      continue;
    }
    seen.add(phone);
    const email = cell(r.email, 400).trim();
    const bad = (["email", "birthday"] as const).map((k) => importCellProblem(k, cell(r[k], 400))).filter(Boolean);
    if (bad.length) {
      res.droppedCount++;
      if (res.dropped.length < 20) res.dropped.push(`الصف ${i + 2}: ${bad.join(" و")}`);
    }
    toCreate.push({
      merchantId: m.id, name, phone, email: email.length <= EMAIL_MAX && /^\S+@\S+\.\S+$/.test(email) ? email : "", birthday: normBirthday(cell(r.birthday, 40)), gender: normGender(cell(r.gender, 20)),
      utm: "import|csv|", device: "", extra: JSON.stringify({ _import: stamp }),
    });
  }
  // issueErrors is the list the import dialog shows (HeaderActions); errors gets it appended below
  for (let at = 0; at < dupPhones.length; at += 1000)
    for (const c of await db.customer.findMany({ where: { merchantId: m.id, phone: { in: dupPhones.slice(at, at + 1000) } }, select: { id: true } })) toIssue.push(c.id);
  // all-or-nothing per chunk; a failed chunk is reported with its row span and the import stops there
  for (let at = 0; at < toCreate.length; at += IMPORT_CHUNK) {
    const chunk = toCreate.slice(at, at + IMPORT_CHUNK);
    try {
      const made = await db.$transaction(chunk.map((data) => db.customer.create({ data, select: { id: true } })));
      res.created += made.length;
      if (cardIdStr) for (const c of made) toIssue.push(c.id);
    } catch (e) {
      console.error("[import] chunk failed", { merchantId: m.id, from: at, size: chunk.length }, e);
      res.errors.push(`تعذّر حفظ ${arCount(chunk.length, ["عميل واحد", "عميلين", "عملاء", "عميلا"])} (من العميل الجديد ${at + 1} إلى ${at + chunk.length})؛ لم يُحفظ أي منهم. حُفظ ${res.created.toLocaleString("en-US")} قبل ذلك. أعد استيراد الباقي.`);
      break;
    }
  }
  if (cardIdStr && toIssue.length) {
    const r = await issueCardsBatch(m.id, toIssue, cardIdStr, "استيراد CSV");
    res.issued += r.issued;
    if (r.removed) res.errors.push(removedHoldersText(r.removed));
    if (r.error) {
      res.issueErrors.push(r.error);
      res.activate = r.activate ?? "";
    }
  }
  res.skipped = res.duplicates + res.invalid;
  res.errors.push(...res.issueErrors.filter((e) => !res.errors.includes(e)));
  revalidatePath(LIST);
  return res;
}

/* ---------- Bulk actions ---------- */
export async function deleteCustomers(ids: string[]) {
  const m = await requireMerchant();
  const r = await purgeCustomers(m.id, ids.slice(0, 5000).map(String), "bulk");
  revalidatePath(LIST);
  return { deleted: r.deleted };
}

export async function issueCards(ids: string[], cardId: string) {
  const m = await requireMerchant();
  const res = { issued: 0, already: 0, removed: 0, error: "", activate: "" };
  const own = await db.customer.findMany({ where: { merchantId: m.id, id: { in: (Array.isArray(ids) ? ids : []).slice(0, 5000).map(String) } }, select: { id: true } });
  const r = await issueCardsBatch(m.id, own.map((c) => c.id), String(cardId ?? ""), "إصدار من لوحة التحكم");
  res.issued = r.issued;
  res.already = r.already;
  res.removed = r.removed;
  if (r.error) {
    res.error = r.error;
    res.activate = r.activate ?? "";
  }
  revalidatePath(LIST);
  return res;
}

/* ---------- Saved filters / segments ---------- */
export async function saveFilter(name: string, kind: "filter" | "segment", rules: Rule[]) {
  const m = await requireMerchant();
  const n = String(name ?? "").trim().slice(0, 60);
  if (!n) return { error: "أدخل اسمًا" };
  const clean = parseRules(JSON.stringify(rules));
  if (!clean.length) return { error: "أضف شرطًا واحدًا على الأقل" };
  const row = await db.savedFilter.create({ data: { merchantId: m.id, name: n, kind: kind === "segment" ? "segment" : "filter", rules: JSON.stringify(clean) } });
  revalidatePath(LIST);
  return { ok: true, id: row.id };
}

export async function deleteSavedFilter(id: string) {
  const m = await requireMerchant();
  await db.savedFilter.deleteMany({ where: { id, merchantId: m.id } });
  revalidatePath(LIST);
  return { ok: true };
}

export async function countRules(rules: Rule[]) {
  const m = await requireMerchant();
  return countSegment(m.id, parseRules(JSON.stringify(rules)));
}

/* ---------- Profile ---------- */
const ADJUSTABLE = { stamps: "رصيد الأختام", points: "رصيد النقاط", balance: "الرصيد", rewardsAvailable: "المكافآت المتاحة", referralStamps: "أختام الإحالة" } as const;
/** Largest single manual adjustment per field (a typo such as an extra zero must not create a fortune). */
const ADJUST_MAX: Record<keyof typeof ADJUSTABLE, number> = { stamps: 1_000, rewardsAvailable: 100, referralStamps: 1_000, points: 1_000_000, balance: 1_000_000 };

/**
 * +/− manual adjust on a balance-type tile; writes an "adjust" Transaction with device="dashboard".
 * On a card that is not active (test mode) the transaction is a test one (left out of stats, wiped on activation).
 */
export async function adjustStat(fd: FormData) {
  const m = await requireMerchant();
  const field = String(fd.get("field") ?? "") as keyof typeof ADJUSTABLE;
  const amount = Math.abs(parseNumberInput(String(fd.get("amount") ?? "1")) ?? 0);
  const raw = fd.has("dir") ? (Number(fd.get("dir")) < 0 ? -amount : amount) : (parseNumberInput(String(fd.get("delta") ?? "0")) ?? NaN);
  const id = String(fd.get("id") ?? "");
  const first = await db.customerCard.findFirst({ where: { id, card: { merchantId: m.id } }, select: { id: true, customerId: true } });
  if (!first) return;
  const back = `/dashboard/customers/${first.customerId}?card=${first.id}`;
  const failTo = (e: string) => redirect(`${back}&error=${encodeURIComponent(e)}`);
  // counts are whole numbers; points / SAR keep 2 decimals; one adjustment moves at most ADJUST_MAX[field]
  const whole = field !== "points" && field !== "balance";
  const delta = whole ? raw : Math.round(raw * 100) / 100;
  if (!(field in ADJUSTABLE) || !Number.isFinite(delta) || delta === 0) failTo("قيمة غير صحيحة");
  if (whole && !Number.isInteger(delta)) failTo("أدخل عددًا صحيحًا");
  if (Math.abs(delta) > ADJUST_MAX[field]) failTo(`أقصى تعديل في المرة الواحدة: ${ADJUST_MAX[field].toLocaleString("en-US")}`);
  // optional idempotency key from the form (a double submit must not adjust twice)
  const rid = String(fd.get("requestId") ?? "").trim();
  const requestId = /^[A-Za-z0-9_-]{8,64}$/.test(rid) ? `dash_${rid}` : null;

  // read → compute → ONE guarded write with its Transaction row (CustomerCard.version), retried on a concurrent change
  let note = "";
  try {
    const r = await withCardRetry<{ error: string } | { note: string }>(async () => {
      const cc = await db.customerCard.findFirst({ where: { id, card: { merchantId: m.id } }, include: { card: true } });
      if (!cc) return { error: "البطاقة غير موجودة" };
      const cur = Number(cc[field] ?? 0);
      if (cur + delta < 0) return { error: `لا يمكن أن يصبح «${ADJUSTABLE[field]}» أقل من صفر` };
      const data: Record<string, number | Date> = { [field]: whole ? cur + delta : Math.round((cur + delta) * 100) / 100 };
      let after = data[field] as number;
      let n = `تعديل يدوي: ${ADJUSTABLE[field]} ${delta > 0 ? "+" : "−"}${Math.abs(delta)}`;
      if (field === "stamps" && cc.card.type === "stamp" && delta > 0) {
        // the same rule as the scanner (cardModel.applyScan): a full card and every «مكافآت متعددة» milestone earn a
        // reward, and with «صرف تلقائي» it counts as redeemed, not as available (review 2026-12-21, DI-6: the manual
        // adjust used to wrap the full card into rewardsAvailable only)
        const cfgC = configFromRow(cc.card);
        const total = Math.max(1, cfgC.design.stampCount);
        const milestones = parseMultiRewards(cfgC.info.multiRewards, total);
        let stamps = cur;
        let avail = cc.rewardsAvailable;
        let redeemed = cc.rewardsRedeemed;
        let earned = 0;
        for (let k = 0; k < delta; k++) {
          stamps++;
          let hitM = false;
          if (stamps >= total) {
            stamps = 0;
            hitM = true;
          } else if (milestones.includes(stamps)) hitM = true;
          if (hitM) {
            earned++;
            if (cfgC.info.autoRedeem) redeemed++;
            else avail++;
          }
        }
        after = stamps;
        data.stamps = stamps;
        if (earned) {
          data.rewardsAvailable = avail;
          data.rewardsRedeemed = redeemed;
          data.lastRewardAt = new Date();
          if (cfgC.info.autoRedeem) data.lastRedeemAt = new Date();
          n += ` — اكتملت ${arCount(earned, ["مكافأة واحدة", "مكافأتان", "مكافآت", "مكافأة"])}${cfgC.info.autoRedeem ? " (صُرفت تلقائيًا)" : ""}`;
        }
      }
      if (field === "rewardsAvailable" && delta > 0) data.lastRewardAt = new Date();
      const test = cc.card.status !== "active";
      if (test) n += " (وضع تجريبي)";
      try {
        const ok = await writeCardGuarded(cc, data, [
          { merchantId: m.id, customerCardId: cc.id, kind: "adjust", amount: delta, balance: after, device: "dashboard", note: n, test, requestId },
        ]);
        return ok ? { note: n } : CONFLICT;
      } catch (e) {
        if (requestId && isUniqueViolation(e)) return { note: "تم تنفيذ هذا التعديل مسبقًا ولم يُكرَّر" };
        throw e;
      }
    }, first.id);
    if ("error" in r) failTo(r.error);
    else note = r.note;
  } catch (e) {
    if (e instanceof CardBusyError) failTo(CARD_BUSY);
    throw e;
  }
  syncWallets(first.id, { reason: "dashboard:adjust" });
  revalidatePath(`/dashboard/customers/${first.customerId}`);
  redirect(`${back}&ok=${encodeURIComponent(note)}`);
}

export async function sendCustomerPush(input: { customerId: string; cardId: string; message: string; scheduledAt?: string }) {
  const m = await requireMerchant();
  const c = await db.customer.findFirst({ where: { id: input.customerId, merchantId: m.id }, include: { cards: { include: { card: true } } } });
  if (!c) return { error: "العميل غير موجود" };
  // the chosen card, else the first card still held with push on (round 34, L16); a removed card is never «the first»
  const cc = c.cards.find((x) => x.cardId === input.cardId) ?? pickSendCard(c.cards);
  if (!cc) return { error: "لا توجد بطاقة لهذا العميل. أصدر له بطاقة أولا." };
  // a message the merchant writes to one customer is marketing like every other push (PDPL; review 2026-12-12)
  if (!c.marketing) return { error: NO_OFFERS_MSG };
  // the same guards the scheduler applies at send time, said up front (review 2026-12-19B, L32)
  const block = sendBlock(cc, c, cc.card);
  if (block === "removed") return { error: `أزال العميل بطاقة «${cc.card.name}» من محفظته، لذلك لا تصله إشعاراتها. اختر له بطاقة أخرى، أو استعد هذه البطاقة من ملفه إذا طلب ذلك.` };
  if (block === "card_paused") return { error: `البطاقة «${cc.card.name}» موقوفة مؤقتًا، لذلك لا تُرسل إشعارات لعملائها. فعّلها من صفحة البطاقات ثم أعد المحاولة.` };
  if (block === "card_test") return { error: `البطاقة «${cc.card.name}» تجريبية (غير مفعّلة)، لذلك لا تُرسل إشعارات لعملائها. فعّلها من صفحة البطاقات ثم أعد المحاولة.` };
  const message = String(input.message ?? "").trim().slice(0, 240);
  if (!message) return { error: "اكتب نص الرسالة" };
  let when: Date | null = null;
  if (input.scheduledAt) {
    when = new Date(input.scheduledAt);
    if (Number.isNaN(+when)) return { error: "موعد الجدولة غير صحيح" };
    if (+when < Date.now() - 60e3) return { error: "اختر موعدًا في المستقبل" };
  }
  const p = await db.pushMessage.create({
    data: { merchantId: m.id, cardId: cc.cardId, audience: `customer:${c.id}`, message, recipients: 1, status: when ? "scheduled" : "sent", scheduledAt: when },
  });
  // a scheduled message is sent (and logged) only by the scheduler at its time (sendDueScheduledPushes). Logging it here
  // delivered it at once as well, so the customer got it twice (review 2026-12-19, H1)
  if (!when) await logSend({ merchantId: m.id, channel: "push", customerCardId: cc.id, to: `${c.name} · ${cc.code}`, subject: cc.card.name, body: message, source: `push:${p.id}` });
  revalidatePath(`/dashboard/customers/${c.id}`);
  return { ok: true, scheduled: !!when };
}

export async function updateCustomer(fd: FormData) {
  const m = await requireMerchant();
  const id = String(fd.get("id") ?? "");
  const c = await db.customer.findFirst({ where: { id, merchantId: m.id } });
  if (!c) return;
  const back = `/dashboard/customers/${id}?tab=info`;
  const fail = (e: string) => redirect(`${back}&error=${encodeURIComponent(e)}`);
  const name = cleanName(String(fd.get("name") ?? ""));
  // an unchanged stored phone is kept as it is (a legacy row must not block a name edit)
  const rawPhone = String(fd.get("phone") ?? "").trim();
  const ph = rawPhone === c.phone ? { phone: c.phone, error: undefined } : customerPhone(rawPhone);
  const email = String(fd.get("email") ?? "").trim();
  const bdRaw = String(fd.get("birthday") ?? "").trim();
  if (!name) fail("أدخل اسم العميل");
  if (name.length > NAME_MAX) fail(`الاسم أطول من ${NAME_MAX} حرفًا`);
  if (email.length > EMAIL_MAX) fail(`البريد الإلكتروني أطول من ${EMAIL_MAX} حرفًا`);
  if (ph.error !== undefined) fail(ph.error);
  const phone = ph.phone!;
  if (email && !/^\S+@\S+\.\S+$/.test(email)) fail("البريد الإلكتروني غير صحيح");
  if (bdRaw && !normBirthday(bdRaw)) fail(BIRTHDAY_ERROR);
  if (phone !== c.phone && (await db.customer.findUnique({ where: { merchantId_phone: { merchantId: m.id, phone } } }))) fail("يوجد عميل آخر بنفس رقم الجوال");
  const extra = (() => {
    try {
      return JSON.parse(c.extra || "{}") as Record<string, string>;
    } catch {
      return {};
    }
  })();
  for (const [k, v] of fd.entries()) if (k.startsWith("x_")) extra[k.slice(2)] = String(v).slice(0, 200);
  const g = String(fd.get("gender") ?? "");
  const marketing = fd.get("marketing") === "on";
  try {
    await db.customer.update({
      where: { id },
      data: { name, phone, email, birthday: normBirthday(bdRaw), gender: ["m", "f"].includes(g) ? g : "", marketing, extra: JSON.stringify(extra) },
    });
  } catch (e) {
    // the same phone saved on another customer at the same moment (review 2026-12-19, M8)
    if (isUniqueViolation(e)) fail("يوجد عميل آخر بنفس رقم الجوال");
    throw e;
  }
  if (marketing !== c.marketing) await recordConsents(m.id, id, [{ kind: "marketing", granted: marketing }], "dashboard");
  // the name is printed on the wallet pass: refresh the passes of this customer that are in a wallet
  if (name !== c.name) for (const cc of await db.customerCard.findMany({ where: { customerId: id }, select: { id: true } })) syncWallets(cc.id, { reason: "customer renamed" });
  revalidatePath(`/dashboard/customers/${id}`);
  redirect(`${back}&ok=${encodeURIComponent("تم حفظ بيانات العميل")}`);
}

/** Issue one card to one customer from the profile page (form action). */
export async function issueOneCard(fd: FormData) {
  const m = await requireMerchant();
  const customerId = String(fd.get("customerId") ?? "");
  const c = await db.customer.findFirst({ where: { id: customerId, merchantId: m.id } });
  if (!c) return;
  const r = await issueCard(m.id, c.id, String(fd.get("cardId") ?? ""));
  revalidatePath(`/dashboard/customers/${c.id}`);
  // a removed card: open it, where «استعادة البطاقة» is (review 2026-12-21C, LC-1)
  if (!r.ok) redirect(`/dashboard/customers/${c.id}?${r.removed ? `card=${r.removed}&` : ""}error=${encodeURIComponent(r.error)}${r.activate ? `&activate=${encodeURIComponent(r.activate)}` : ""}`);
  const cc = await db.customerCard.findFirst({ where: { customerId: c.id, cardId: String(fd.get("cardId") ?? "") } });
  redirect(`/dashboard/customers/${c.id}?card=${cc?.id ?? ""}&ok=${encodeURIComponent(r.created ? "تم إصدار البطاقة" : "العميل يملك هذه البطاقة مسبقًا")}`);
}

/**
 * «استعادة البطاقة» on the customer's profile (review 2026-12-21C, LC-1): a card the customer removed comes back on its
 * own only on the phone that held it (issue route, same device), so a lost or wiped phone stranded its balance. The
 * merchant checks the person at the counter and restores it here (the same write as the join route's restore), then
 * sends them the card link. Push stays off until the customer turns it on again.
 */
export async function restoreCustomerCard(fd: FormData) {
  const m = await requireMerchant();
  const id = String(fd.get("id") ?? "");
  const cc = await db.customerCard.findFirst({ where: { id, card: { merchantId: m.id } }, select: { id: true, customerId: true, status: true } });
  if (!cc) return;
  const back = `/dashboard/customers/${cc.customerId}?card=${cc.id}`;
  // version bump: a scan read before must not overwrite this; only a card still removed is changed (a double submit is a no-op)
  const r = await db.customerCard.updateMany({ where: { id: cc.id, status: "removed" }, data: { status: "active", version: { increment: 1 } } });
  if (r.count) syncWallets(cc.id, { reason: "restored" });
  revalidatePath(`/dashboard/customers/${cc.customerId}`);
    // a double tap: the second submit finds the card active; it keeps the success text (review R41 UI-8)
  redirect(`${back}&ok=${encodeURIComponent(r.count || cc.status === "removed" ? "تمت استعادة البطاقة. أرسل للعميل «رابط تثبيت البطاقة» ليفتحه على جواله." : "البطاقة نشطة مسبقًا")}`);
}

/**
 * «حذف بيانات العميل» (PDPL right of erasure): the merchant confirms by typing «حذف» or the customer's phone number
 * (checked here too, not only in the dialog). Removes the customer and everything about them (see purgeCustomers).
 */
export async function deleteCustomerAction(id: string, confirm: string) {
  const m = await requireMerchant();
  const c = await db.customer.findFirst({ where: { id: String(id ?? ""), merchantId: m.id }, select: { id: true, phone: true } });
  if (!c) return { error: "العميل غير موجود أو حُذف مسبقًا" };
  if (!deleteConfirmed(String(confirm ?? ""), c.phone)) return { error: "اكتب «حذف» أو رقم جوال العميل للتأكيد" };
  await purgeCustomers(m.id, [c.id], "profile");
  revalidatePath(LIST);
  return { ok: true };
}

/** «حذف», or the phone typed in any common form (05…, 5…, 9665…, +9665…, Arabic-Indic digits). */
function deleteConfirmed(typed: string, phone: string) {
  const t = typed.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
  if (t === "حذف") return true;
  const a = t.replace(/\D/g, "").replace(/^0+/, "");
  const b = phone.replace(/\D/g, "");
  return a.length >= 9 && b.endsWith(a) && b.length - a.length <= 3; // the whole national number, country code optional
}

/** Merchant setting «إخفاء أرقام الجوال في التصدير» (Merchant.settings.exportMaskPhones, default off). */
export async function setExportMaskPhones(on: boolean) {
  const m = await requireMerchant();
  const fresh = await db.merchant.findUniqueOrThrow({ where: { id: m.id }, select: { settings: true } });
  let cur: Record<string, unknown> = {};
  try {
    cur = JSON.parse(fresh.settings || "{}");
  } catch {}
  await db.merchant.update({ where: { id: m.id }, data: { settings: JSON.stringify({ ...cur, exportMaskPhones: !!on }) } });
  revalidatePath(LIST);
  return { ok: true, on: !!on };
}
