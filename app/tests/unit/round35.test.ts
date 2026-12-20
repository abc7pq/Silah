/**
 * Round 35 (review 2026-12-19B, wallet state): where a card is comes from the evidence (M4 / L9), a membership awaiting
 * activation is not an expired pass (M3), the payload-based job purge leaves google_void jobs alone (M19), the privacy
 * policy carries the voided-pass disclosure (L36). No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round35.test.ts
 */
import { walletState } from "../../src/lib/wallet/state";
import { googleTracked } from "../../src/lib/wallet/google";
import { passContent, type PassRow } from "../../src/lib/wallet/content";
import { defaultConfig, awaitingActivation } from "../../src/lib/cardModel";
import { scheduledJobsOf } from "../../src/lib/scheduler";
import { POLICY_VERSION } from "../../src/lib/policyVersion";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- M4 / L9: walletState truth table
const confirmed = JSON.stringify({ googleConfirmedAt: "2026-12-20T10:00:00.000Z" });
const cases: { name: string; row: Parameters<typeof walletState>[0]; want: { apple: boolean; google: boolean; web: boolean; via: string } }[] = [
  { name: "a registered iPhone = Apple, whatever the word says", row: { installedVia: "", extra: "{}", appleDevices: 1 }, want: { apple: true, google: false, web: false, via: "apple" } },
  { name: "the word «apple» with 0 devices is stale: not in Apple Wallet", row: { installedVia: "apple", extra: "{}", appleDevices: 0 }, want: { apple: false, google: false, web: false, via: "" } },
  { name: "no device count loaded: the word stands in", row: { installedVia: "apple", extra: "{}" }, want: { apple: true, google: false, web: false, via: "apple" } },
  { name: "a confirmed Google save behind the word «apple» (both wallets)", row: { installedVia: "apple", extra: confirmed, appleDevices: 2 }, want: { apple: true, google: true, web: false, via: "apple" } },
  { name: "a confirmed Google save after the last iPhone left: Google", row: { installedVia: "apple", extra: confirmed, appleDevices: 0 }, want: { apple: false, google: true, web: false, via: "google" } },
  { name: "a legacy row: the word «google» alone is still evidence", row: { installedVia: "google", extra: "{}", appleDevices: 0 }, want: { apple: false, google: true, web: false, via: "google" } },
  { name: "a save intent (googleSavedAt) alone is not a save", row: { installedVia: "", extra: JSON.stringify({ googleSavedAt: "2026-12-20T10:00:00.000Z" }), appleDevices: 0 }, want: { apple: false, google: false, web: false, via: "" } },
  { name: "the web card from the home screen", row: { installedVia: "pwa", extra: "{}", appleDevices: 0 }, want: { apple: false, google: false, web: true, via: "pwa" } },
  { name: "nothing", row: { installedVia: "", extra: "", appleDevices: 0 }, want: { apple: false, google: false, web: false, via: "" } },
  { name: "a web card later added to Apple Wallet: Apple outranks the word", row: { installedVia: "pwa", extra: "{}", appleDevices: 1 }, want: { apple: true, google: false, web: true, via: "apple" } },
  { name: "the word «» with a registered iPhone (a Google delete after an Apple add): Apple", row: { installedVia: "", extra: "{}", appleDevices: 1 }, want: { apple: true, google: false, web: false, via: "apple" } },
  { name: "broken extra JSON is no evidence", row: { installedVia: "", extra: "{oops", appleDevices: 0 }, want: { apple: false, google: false, web: false, via: "" } },
];
for (const c of cases) {
  const got = walletState(c.row);
  const ok = got.apple === c.want.apple && got.google === c.want.google && got.web === c.want.web && got.via === c.want.via && got.inWallet === (c.want.apple || c.want.google);
  check(`walletState: ${c.name}`, ok, JSON.stringify(got));
}

// ---- L9: the Google sync keeps following a confirmed save after Apple took the word
check("googleTracked: confirmed save + installedVia apple", googleTracked({ installedVia: "apple", extra: confirmed }));
check("googleTracked: legacy word «google»", googleTracked({ installedVia: "google", extra: "{}" }));
check("googleTracked: a 40-day-old intent alone is not tracked", !googleTracked({ installedVia: "", extra: JSON.stringify({ googleSavedAt: new Date(Date.now() - 40 * 864e5).toISOString() }) }));
check("googleTracked: a fresh intent is tracked (the save callback may still come)", googleTracked({ installedVia: "", extra: JSON.stringify({ googleSavedAt: new Date().toISOString() }) }));

// ---- M3: a membership awaiting activation
function row(type: "membership" | "stamp", o: { createdAt: Date; expiresAt: Date | null; status?: string }): PassRow {
  const cfg = defaultConfig(type, type === "membership" ? "عضوية الاختبار" : "أختام");
  return {
    id: "cc1",
    code: "123456-789-012",
    scanCode: "123456789012",
    cardId: "card1",
    customerId: "cust1",
    status: o.status ?? "active",
    expiresAt: o.expiresAt,
    extra: "{}",
    createdAt: o.createdAt,
    stamps: 0,
    points: 0,
    balance: 0,
    totalSpend: 0,
    visits: 0,
    rewardsAvailable: 0,
    rewardsRedeemed: 0,
    used: false,
    lastVisitAt: null,
    card: { id: "card1", slug: "test", name: cfg.name, type, status: "active", design: JSON.stringify(cfg.design), settings: JSON.stringify(cfg.settings), info: JSON.stringify(cfg.info), formFields: "[]", merchantId: "m1", merchant: { companyName: "مقهى الاختبار", name: "نورة" } },
    customer: { name: "سارة" },
  };
}
const now = new Date();
const pending = passContent(row("membership", { createdAt: new Date(+now - 5000), expiresAt: new Date(+now - 5000) }));
check("M3: awaitingActivation recognises the pending membership", awaitingActivation("membership", new Date(+now - 5000), new Date(+now - 5000)));
check("M3: a pending membership pass is not voided", !pending.voided, JSON.stringify({ voided: pending.voided, removed: pending.removed }));
check("M3: a pending membership pass has no expiry date (no Apple expirationDate / Google validTimeInterval)", pending.expiresAt === null, String(pending.expiresAt));
const validField = pending.aux.find((f) => f.key === "valid");
check("M3: the validity field says «بانتظار التفعيل»", validField?.value === "بانتظار التفعيل", JSON.stringify(validField));
check("M3: the header says «بانتظار التفعيل» too (passView, unchanged)", pending.header.value === "بانتظار التفعيل", JSON.stringify(pending.header));

const lapsed = passContent(row("membership", { createdAt: new Date(+now - 40 * 864e5), expiresAt: new Date(+now - 864e5) }));
check("M3: a membership that really lapsed is voided", lapsed.voided && lapsed.expiresAt !== null, JSON.stringify({ voided: lapsed.voided, expiresAt: lapsed.expiresAt }));
check("M3: a lapsed membership shows its date, not «بانتظار التفعيل»", lapsed.aux.find((f) => f.key === "valid")?.value !== "بانتظار التفعيل");

const live = passContent(row("membership", { createdAt: new Date(+now - 5000), expiresAt: new Date(+now + 30 * 864e5) }));
check("M3: a granted membership keeps its expiry", !live.voided && live.expiresAt !== null && live.aux.find((f) => f.key === "valid")?.value !== "بانتظار التفعيل");

const removedPending = passContent(row("membership", { createdAt: new Date(+now - 5000), expiresAt: new Date(+now - 5000), status: "removed" }));
check("M3: a removed pending membership is still voided (removed wins)", removedPending.voided && removedPending.removed);

const stampNoExp = passContent(row("stamp", { createdAt: new Date(+now - 5000), expiresAt: null }));
check("M3: a stamp card without expiry is unchanged («بدون تاريخ انتهاء»)", !stampNoExp.voided && stampNoExp.aux.find((f) => f.key === "valid")?.value !== "بانتظار التفعيل");
const stampJustExpired = passContent(row("stamp", { createdAt: new Date(+now - 5000), expiresAt: new Date(+now - 5000) }));
check("M3: only a membership gets the pending reading: a stamp card expiring at issue is expired", stampJustExpired.voided);

// ---- M19: the payload-based job purge spares google_void rows
const where = scheduledJobsOf("m1", ["cust1"], ["cc1"]) as { kind?: { not: string }; OR: unknown[] };
check("M19: scheduledJobsOf excludes kind google_void", where.kind?.not === "google_void", JSON.stringify(where.kind));
check("M19: scheduledJobsOf still matches payloads by customer and card id", where.OR.length === 2, JSON.stringify(where.OR));

// ---- L36: the policy version moved with the disclosure sentence
check("L36: POLICY_VERSION bumped for the voided-pass disclosure (or later)", POLICY_VERSION >= "2026-12-20", POLICY_VERSION);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
