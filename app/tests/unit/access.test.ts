/**
 * Account access and activation codes (lib/access.ts, round 13). Pure, no database.
 *
 *   npx tsx --conditions=react-server tests/unit/access.test.ts
 */
import { accessOf, addRiyadhMonths, extendPaidUntil, fmtDateRiyadh, formatCode, GRACE_DAYS, isLocked, LOCKED_PLAN, normalizeCode, planNow, priceFor, REQUEST_MONTHS } from "../../src/lib/access";
import { PLAN } from "../../src/config/plans";
import { checkRequest } from "../../src/lib/subscriptions";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

const DAY = 864e5;
const N = Date.parse("2026-12-08T09:00:00Z"); // 12:00 Riyadh
const m = (o: { trial: boolean; trialEndsAt?: number | null; paidUntil?: number | null; plan?: string }) => ({
  plan: o.plan ?? "business",
  trial: o.trial,
  trialEndsAt: o.trialEndsAt == null ? null : new Date(o.trialEndsAt),
  paidUntil: o.paidUntil == null ? null : new Date(o.paidUntil),
});

// ---- states ----
check("trial running", accessOf(m({ trial: true, trialEndsAt: N + 5 * DAY }), N).state === "trial");
// days left are Riyadh calendar days to the end's day (round 41, R41-REG-1): a 14-day trial made at 10:00 Riyadh ends at the
// end of the Riyadh day 14 days later and says 14, its last day says 1 (never 0 while it runs)
{
  const end = Date.parse("2027-01-04T20:59:59.999Z");
  const left = (now: string) => (accessOf(m({ trial: true, trialEndsAt: end }), Date.parse(now)) as { daysLeft: number }).daysLeft;
  check("a fresh 14-day trial says 14 days left", left("2026-12-21T07:00:00Z") === 14, String(left("2026-12-21T07:00:00Z")));
  check("its last day says 1", left("2027-01-04T07:00:00Z") === 1);
  check("just after midnight Riyadh the count moves by one", left("2026-12-21T21:30:00Z") === 13);
}
check("trial ended → grace", accessOf(m({ trial: true, trialEndsAt: N - DAY }), N).state === "grace");
check("grace days left", (accessOf(m({ trial: true, trialEndsAt: N - DAY }), N) as { daysLeft: number }).daysLeft === GRACE_DAYS - 1);
check("trial ended > grace → locked", accessOf(m({ trial: true, trialEndsAt: N - (GRACE_DAYS * DAY + 1) }), N).state === "locked");
check("trial without end date is NOT endless (locked)", isLocked(m({ trial: true }), N));
check("subscriber with no end date → paid forever", accessOf(m({ trial: false }), N).state === "paid" && !isLocked(m({ trial: false }), N + 3650 * DAY));
check("subscriber running", accessOf(m({ trial: false, paidUntil: N + 40 * DAY }), N).state === "paid");
check("subscription ended → grace", accessOf(m({ trial: false, paidUntil: N - 1 }), N).state === "grace");
check("subscription ended long ago → locked", isLocked(m({ trial: false, paidUntil: N - 10 * DAY }), N));
check("paidUntil is ignored during a trial", accessOf(m({ trial: true, trialEndsAt: N + DAY, paidUntil: N - 99 * DAY }), N).state === "trial");

// ---- plan in force ----
check("trial → the one plan (every feature)", planNow(m({ trial: true, trialEndsAt: N + DAY, plan: "start" }), N).id === "full" && planNow(m({ trial: true, trialEndsAt: N + DAY }), N).features.length === 8);
check("trial grace → still every feature", planNow(m({ trial: true, trialEndsAt: N - DAY, plan: "start" }), N).id === "full");
check("paid with an old plan id → the one plan", planNow(m({ trial: false, paidUntil: N + DAY, plan: "grow" }), N).id === "full");
check("paid grace → the one plan", planNow(m({ trial: false, paidUntil: N - DAY, plan: "grow" }), N).id === "full");
check("locked → no features, no limits", planNow(m({ trial: false, paidUntil: N - 9 * DAY, plan: "business" }), N) === LOCKED_PLAN && LOCKED_PLAN.features.length === 0 && LOCKED_PLAN.limits.cards === 0);
check("price for a month / a year / two years", priceFor(PLAN, 1) === 69.99 && priceFor(PLAN, 12) === 499.99 && priceFor(PLAN, 24) === 999.98);
check("a merchant asks for a month or a year", JSON.stringify(REQUEST_MONTHS) === "[1,12]");

// ---- extending ----
const ymd = (d: Date) => fmtDateRiyadh(d);
check("+1 month from now ends at the end of that Riyadh day", addRiyadhMonths(N, 1).toISOString() === "2027-01-08T20:59:59.999Z", addRiyadhMonths(N, 1).toISOString());
check("31 Jan + 1 month = 28 Feb", ymd(addRiyadhMonths(Date.parse("2027-01-31T12:00:00+03:00"), 1)) === "28/02/2027");
check("late evening UTC is already the next Riyadh day", ymd(addRiyadhMonths(Date.parse("2026-12-31T22:30:00Z"), 1)) === "01/02/2027");
check("+12 months", ymd(addRiyadhMonths(N, 12)) === "08/12/2027");
check("paying during the trial keeps the trial days", ymd(extendPaidUntil(m({ trial: true, trialEndsAt: N + 10 * DAY }), 3, N)) === "18/03/2027");
check("renewing early adds to the current end", ymd(extendPaidUntil(m({ trial: false, paidUntil: Date.parse("2027-02-01T20:59:59.999Z") }), 12, N)) === "01/02/2028");
check("renewing after it ended starts today", ymd(extendPaidUntil(m({ trial: false, paidUntil: N - 2 * DAY }), 1, N)) === "08/01/2027");
check("no-end subscriber given months starts today", ymd(extendPaidUntil(m({ trial: false }), 6, N)) === "08/06/2027");

// ---- codes ----
check("normalize: prefix, dashes, lower case", normalizeCode("slh-abcd-efgh") === "ABCDEFGH");
check("normalize: spaces and no prefix", normalizeCode("  abcd efgh ") === "ABCDEFGH");
check("normalize: Arabic-Indic digits", normalizeCode("SLH-٢٣٤٥-٦٧٨٩") === "23456789");
check("normalize: confusable characters refused (0, O, 1, I, L)", normalizeCode("SLH-ABC0-EFGH") === "" && normalizeCode("ABCDEFGO") === "" && normalizeCode("ABCDEFG1") === "" && normalizeCode("ABCDEFGL") === "");
check("normalize: wrong length refused", normalizeCode("SLH-ABCD-EFG") === "" && normalizeCode("ABCDEFGHJ") === "");
check("format", formatCode("ABCDEFGH") === "SLH-ABCD-EFGH");
check("round trip", normalizeCode(formatCode("XY23ZW45")) === "XY23ZW45");

// ---- request form (one plan since round 20: a month or a year) ----
const ok = checkRequest({ plan: "grow", months: 12, phone: "0551234567", contactTime: "مساءً (4–9)", note: "  فرعان  " });
check("request: valid, any plan id becomes the one plan", ok.ok && ok.data.plan === "full" && ok.data.phone === "+966551234567" && ok.data.note === "فرعان", JSON.stringify(ok));
const badPhone = checkRequest({ plan: "full", months: 1, phone: "12345", contactTime: "", note: "" });
check("request: bad phone names the field", !badPhone.ok && badPhone.field === "phone");
const badMonths = checkRequest({ plan: "full", months: 3, phone: "0551234567", contactTime: "", note: "" });
check("request: only 1 or 12 months", !badMonths.ok && badMonths.field === "months");
const oddTime = checkRequest({ plan: "full", months: 1, phone: "0551234567", contactTime: "<script>", note: "" });
check("request: unknown contact time falls back", oddTime.ok && oddTime.data.contactTime === "أي وقت");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
