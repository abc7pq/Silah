/**
 * Round 32 (review 2: M2, L5, L1, L29): starting balances from one initial state, day-based validity to the end of the
 * Riyadh day. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round32.test.ts
 */
import { defaultConfig, endOfRiyadhDayAfter, initialState } from "../../src/lib/cardModel";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// 14:37 Riyadh on 2026-12-19 = 11:37Z
const joinAt = new Date("2026-12-19T11:37:00Z");
const e30 = endOfRiyadhDayAfter(joinAt, 30);
check("30 days after a 14:37 join ends at 23:59:59.999 Riyadh of 2027-01-18", e30.toISOString() === "2027-01-18T20:59:59.999Z", e30.toISOString());
const late = new Date("2026-12-19T20:30:00Z"); // 23:30 Riyadh, still the 19th
check("a 23:30 Riyadh join counts from the 19th, not the 20th", endOfRiyadhDayAfter(late, 1).toISOString() === "2026-12-20T20:59:59.999Z", endOfRiyadhDayAfter(late, 1).toISOString());
check("0 days = the end of the same Riyadh day", endOfRiyadhDayAfter(joinAt, 0).toISOString() === "2026-12-19T20:59:59.999Z");

// stamp card: welcome stamps that fill the card keep the reward (M2)
const stamp = defaultConfig("stamp", "أختام");
stamp.design.stampCount = 10;
stamp.settings.welcomeStamps = 10;
stamp.settings.utmLinks = [{ source: "IG", welcomeStamps: 3, expiryDays: 60 }, { source: "tw", welcomeStamps: -1, expiryDays: 0 }];
stamp.settings.expiry = { mode: "days", date: "", days: 30 };
const s0 = initialState(stamp, joinAt, { selfJoin: true });
check("welcome 10 on a 10-card: 0 stamps and 1 reward", s0.stamps === 0 && s0.rewardsAvailable === 1, JSON.stringify(s0));
check("days validity ends at the end of the Riyadh day", s0.expiresAt?.toISOString() === "2027-01-18T20:59:59.999Z", String(s0.expiresAt));
const s1 = initialState(stamp, joinAt, { selfJoin: true, utm: "ig" });
check("campaign link (case-insensitive) replaces the welcome: 3 stamps, no reward", s1.stamps === 3 && !s1.rewardsAvailable, JSON.stringify(s1));
check("campaign link validity: 60 days, end of the Riyadh day", s1.expiresAt?.toISOString() === "2027-02-17T20:59:59.999Z", String(s1.expiresAt));
const s2 = initialState(stamp, joinAt, { selfJoin: true, utm: "tw" });
check("«افتراضي البطاقة» link keeps the card's welcome", s2.stamps === 0 && s2.rewardsAvailable === 1, JSON.stringify(s2));
stamp.info.autoRedeem = true;
const s3 = initialState(stamp, joinAt, { selfJoin: true });
check("with «صرف تلقائي» the filled card counts as redeemed", s3.stamps === 0 && s3.rewardsRedeemed === 1 && !s3.rewardsAvailable, JSON.stringify(s3));

// points card: the link's value replaces «نقاط عند الإصدار» (L5)
const reward = defaultConfig("reward", "نقاط");
reward.settings.welcomeStamps = 50;
reward.settings.utmLinks = [{ source: "ig", welcomeStamps: 5, expiryDays: 0 }];
check("points card: 50 welcome points", initialState(reward, joinAt, { selfJoin: true }).points === 50);
check("points card through the link: 5, not 55", initialState(reward, joinAt, { selfJoin: true, utm: "ig" }).points === 5);

// membership: granted → end of the Riyadh day N days out; not granted → now (pending), link or not
const mem = defaultConfig("membership", "عضوية");
mem.settings.membershipDays = 30;
mem.settings.utmLinks = [{ source: "ig", welcomeStamps: -1, expiryDays: 60 }];
mem.settings.selfJoinValue = true;
check("granted membership: 30 days to the end of the Riyadh day", initialState(mem, joinAt, { selfJoin: true }).expiresAt?.toISOString() === "2027-01-18T20:59:59.999Z");
mem.settings.selfJoinValue = false;
const pending = initialState(mem, joinAt, { selfJoin: true, utm: "ig" });
check("membership not granted to self-joins stays pending even through a link", pending.expiresAt?.getTime() === joinAt.getTime(), String(pending.expiresAt));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
