/**
 * Round 34 (review 2026-12-19B: send-time guards, promotions, segment dates). No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round34.test.ts
 *
 *  - sendBlock / pickSendCard / waitOrSkip (lib/sendGuard.ts): the one answer every send path gives to «may this push go
 *    to this customer card now?» (M12, L13, L16, L32);
 *  - promoPushAt: the 09:00 / 17:00 default of a promotion push (L10);
 *  - riyadhDateBound and daysToNextBirthday: segment date filters on the Riyadh calendar, 29/02 → 28/02 (L17);
 *  - pendingPromotionJobsOf: the where-clause both delete paths and the card delete share (L12, L15).
 */
import { BLOCK_WAIT_MS, canStillWait, pickSendCard, sendBlock, skipMessage, waitOrSkip } from "../../src/lib/sendGuard";
import { promoPushAt, riyadhDateBound } from "../../src/lib/cardModel";
import { daysToNextBirthday } from "../../src/lib/pushRules";
import { pendingPromotionJobsOf } from "../../src/lib/scheduler";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const iso = (d: Date | null) => (d ? d.toISOString() : "null");
const H = 36e5;

// ---- sendBlock: the order of the reasons is the order a merchant can act on them
const live = { status: "active", pushOptIn: true };
const yes = { marketing: true };
check("live card, consent, active programme → no block", sendBlock(live, yes, { status: "active" }) === null);
check("no programme scope (undefined) → no block", sendBlock(live, yes, undefined) === null);
check("programme deleted (null) → card_gone, before anything else", sendBlock({ status: "removed" }, { marketing: false }, null) === "card_gone");
check("customer card removed → removed", sendBlock({ status: "removed" }, yes, { status: "active" }) === "removed");
check("no customer card at all → removed", sendBlock(null, yes, { status: "active" }) === "removed");
check("consent withdrawn → no_consent (even on a paused card)", sendBlock(live, { marketing: false }, { status: "paused" }) === "no_consent");
check("no customer loaded → no_consent", sendBlock(live, null, { status: "active" }) === "no_consent");
check("paused programme → card_paused", sendBlock(live, yes, { status: "paused" }) === "card_paused");
check("test programme (inactive) → card_test", sendBlock(live, yes, { status: "inactive" }) === "card_test");
check("push off is NOT a block (the pass gets it, the log says «لم يفعّل الإشعارات»)", sendBlock({ status: "active", pushOptIn: false }, yes, { status: "active" }) === null);
check("skip message is «لم تُرسل: …»", skipMessage("card_paused") === "لم تُرسل: البطاقة موقوفة" && skipMessage("no_consent").startsWith("لم تُرسل: "));

// ---- waitOrSkip: only a paused card waits, and only within 48 h of the due time
const due = Date.UTC(2026, 11, 20, 6, 0);
check("paused, 1 h after due → wait", waitOrSkip("card_paused", due, due + H) === "wait");
check("paused, 47 h 59 min after due → wait", waitOrSkip("card_paused", due, due + BLOCK_WAIT_MS - 60e3) === "wait");
check("paused, exactly 48 h after due → skip", waitOrSkip("card_paused", due, due + BLOCK_WAIT_MS) === "skip");
check("paused, 3 days after due → skip", waitOrSkip("card_paused", due, due + 72 * H) === "skip");
check("paused, due in the future → wait", waitOrSkip("card_paused", due, due - H) === "wait");
check("no_consent → skip at once", waitOrSkip("no_consent", due, due) === "skip");
check("removed → skip at once", waitOrSkip("removed", due, due) === "skip");
check("card_test → skip at once", waitOrSkip("card_test", due, due) === "skip");
check("card_gone → skip at once", waitOrSkip("card_gone", due, due) === "skip");
check("canStillWait with a Date", canStillWait(new Date(due), due + H) && !canStillWait(new Date(due), due + 49 * H));
check("canStillWait with no due time → false (never waits blindly)", !canStillWait(null, due) && !canStillWait(undefined, due));

// ---- pickSendCard: first still-held card with push on, else the first still-held card, else null
const cards = [
  { id: "a", status: "removed", pushOptIn: true },
  { id: "b", status: "active", pushOptIn: false },
  { id: "c", status: "active", pushOptIn: true },
];
check("prefers the held card with push on, past a removed one", pickSendCard(cards)?.id === "c");
check("falls back to the first held card when none has push on", pickSendCard(cards.slice(0, 2))?.id === "b");
check("a removed card alone → null", pickSendCard(cards.slice(0, 1)) === null && pickSendCard([]) === null);
check("keeps input order among equals", pickSendCard([cards[2], { id: "d", status: "active", pushOptIn: true }])?.id === "c");

// ---- promoPushAt (L10): typed time wins; a date alone or nothing → 09:00 / 17:00 of the day
check("typed time is kept", promoPushAt("start", "2026-12-20T11:30", "2026-12-20") === "2026-12-20T11:30");
check("empty start → 09:00 of the first day (string day)", promoPushAt("start", "", "2026-12-20") === "2026-12-20T09:00");
check("empty end → 17:00 of the last day (string day with time)", promoPushAt("end", "", "2026-12-25T23:59:59") === "2026-12-25T17:00");
check("empty start → 09:00 of the Riyadh day of a Date", promoPushAt("start", "", new Date("2026-12-19T21:30:00Z")) === "2026-12-20T09:00");
check("empty end → 17:00 of the Riyadh day of a Date (23:59:59 Riyadh = 20:59:59Z)", promoPushAt("end", "", new Date("2026-12-25T20:59:59Z")) === "2026-12-25T17:00");
check("a typed date without a time gets the default hour", promoPushAt("start", "2026-12-21", "2026-12-20") === "2026-12-21T09:00");
check("junk time → default, not skipped", promoPushAt("end", "tomorrow", "2026-12-25") === "2026-12-25T17:00");
check("nothing at all → empty string", promoPushAt("start", "", "") === "" && promoPushAt("start", "", null) === "" && promoPushAt("start", "", new Date(NaN)) === "");

// ---- riyadhDateBound (L17): a bare date is a Riyadh day; «before» = its first instant, «after» = its last
check("before 2026-12-20 = 2026-12-19T21:00Z", iso(riyadhDateBound("2026-12-20", "start")) === "2026-12-19T21:00:00.000Z", iso(riyadhDateBound("2026-12-20", "start")));
check("after 2026-12-20 = 2026-12-20T20:59:59.999Z", iso(riyadhDateBound("2026-12-20", "end")) === "2026-12-20T20:59:59.999Z", iso(riyadhDateBound("2026-12-20", "end")));
check("a full timestamp is read as it is", iso(riyadhDateBound("2026-12-20T10:00:00Z", "end")) === "2026-12-20T10:00:00.000Z");
check("empty / junk → null", riyadhDateBound("", "start") === null && riyadhDateBound("yesterday", "end") === null);
// the customer who joined at 01:00 Riyadh on the 20th: «قبل 2026-12-20» must NOT match, «بعد 2026-12-19» must
const joined = +new Date("2026-12-19T22:00:00Z");
check("joined 01:00 Riyadh on the 20th is not «before the 20th»", !(joined < +riyadhDateBound("2026-12-20", "start")!));
check("…and is «after the 19th»", joined > +riyadhDateBound("2026-12-19", "end")!);

// ---- daysToNextBirthday (L17): 29/02 is celebrated on 28/02 in a common year
const feb29 = { d: 29, m: 1 };
check("29/02 seen on 2027-02-27 Riyadh → 1 day (28 Feb 2027)", daysToNextBirthday(feb29, new Date("2027-02-27T06:00:00Z")) === 1, String(daysToNextBirthday(feb29, new Date("2027-02-27T06:00:00Z"))));
check("29/02 seen on 2027-02-28 → 0 (today)", daysToNextBirthday(feb29, new Date("2027-02-28T06:00:00Z")) === 0);
check("29/02 seen on 2027-03-01 → next year's 29 Feb 2028 (365 days)", daysToNextBirthday(feb29, new Date("2027-03-01T06:00:00Z")) === 365, String(daysToNextBirthday(feb29, new Date("2027-03-01T06:00:00Z"))));
check("29/02 in a leap year stays 29 Feb", daysToNextBirthday(feb29, new Date("2028-02-28T06:00:00Z")) === 1);
check("an ordinary birthday: 05/01 seen on 2026-12-20 → 16", daysToNextBirthday({ d: 5, m: 0 }, new Date("2026-12-20T06:00:00Z")) === 16);
check("Riyadh day, not UTC: 21:30Z on the 19th is already the 20th in Riyadh", daysToNextBirthday({ d: 20, m: 11 }, new Date("2026-12-19T21:30:00Z")) === 0);

// ---- pendingPromotionJobsOf (L12 / L15): pending only, both prefixes, never «everything» for an empty list
const w = pendingPromotionJobsOf("m1", ["p1", "p2"]);
check("pending jobs of this merchant only", w.merchantId === "m1" && w.status === "pending");
check("both the start/end job and the fanned-out parts, per promotion", JSON.stringify(w.OR) === JSON.stringify([{ dedupeKey: { startsWith: "promo:p1:" } }, { dedupeKey: { startsWith: "promo-push:p1:" } }, { dedupeKey: { startsWith: "promo:p2:" } }, { dedupeKey: { startsWith: "promo-push:p2:" } }]));
check("an empty id list matches nothing (not every pending job)", JSON.stringify(pendingPromotionJobsOf("m1", []).OR) === JSON.stringify([{ id: "" }]));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
