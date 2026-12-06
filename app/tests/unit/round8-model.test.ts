/**
 * Pure checks for round 8 — dates on the card model follow the Riyadh calendar whatever the host's time zone, and the
 * small arithmetic fixes of the round hold.
 *
 *   npx tsx --conditions=react-server tests/unit/round8-model.test.ts
 *
 * Re-runs itself in child processes with TZ=UTC, TZ=Pacific/Kiritimati (UTC+14) and TZ=America/Los_Angeles and
 * expects the same answers (a printed date and an expiry instant must not move with the server). No database.
 */
import { spawnSync } from "node:child_process";
import { defaultConfig, endOfRiyadhDay, fmtDate, initialState, passView, stampsPhrase, type CardState } from "../../src/lib/cardModel";
import { nextOccurrence, type Occasion } from "../../src/lib/hijri";
import { arCount } from "../../src/components/dashboard/plural";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

function checks(tag: string) {
  // --- expiry date: the whole printed day, on the Riyadh clock --------------------------------------------------
  const end = endOfRiyadhDay("2026-03-10");
  check(`[${tag}] endOfRiyadhDay = 23:59:59.999 Riyadh = 20:59:59.999Z`, end.toISOString() === "2026-03-10T20:59:59.999Z", end.toISOString());
  const tenAm = new Date(Date.UTC(2026, 2, 10, 7, 0)); // 10:00 Riyadh on the printed last day
  check(`[${tag}] a card «صالحة حتى 10/03/2026» is still valid at 10:00 on the 10th`, !(end < tenAm));
  const cfg = defaultConfig("stamp", "اختبار");
  cfg.settings.expiry = { mode: "date", date: "2026-03-10", days: 0 };
  const st = initialState(cfg, new Date(Date.UTC(2026, 0, 1)));
  check(`[${tag}] initialState uses the end of the Riyadh day`, st.expiresAt?.toISOString() === "2026-03-10T20:59:59.999Z", String(st.expiresAt));
  check(`[${tag}] endOfRiyadhDay falls back for other strings`, !Number.isNaN(endOfRiyadhDay("2026-03-10T05:00:00Z").getTime()));

  // --- printed dates: the Riyadh calendar day, not the host's ----------------------------------------------------
  // 21:30Z on the 10th = 00:30 Riyadh on the 11th → «11/03/2026» on every host
  check(`[${tag}] fmtDate prints the Riyadh day (00:30 Riyadh = 11/03)`, fmtDate(new Date("2026-03-10T21:30:00Z")) === "11/03/2026", fmtDate(new Date("2026-03-10T21:30:00Z")));
  check(`[${tag}] fmtDate of the end-of-day expiry prints the printed day`, fmtDate(end) === "10/03/2026", fmtDate(end));
  check(`[${tag}] fmtDate YYYY-MM-DD input`, fmtDate("2026-03-10") === "10/03/2026", fmtDate("2026-03-10"));

  // --- occasions: "today" is the Riyadh date (from 21:00Z the UTC date is still yesterday) -----------------------
  const o = { key: "t", days: 2, gregorian: { month: 2, day: 22 }, title: "", description: "", pushStart: "", pushEnd: "", image: "" } as unknown as Occasion;
  // 23 Feb 22:00Z = 24 Feb 01:00 Riyadh: the 22–23 Feb window is over → next year
  const w = nextOccurrence(o, new Date("2026-02-23T22:00:00Z"));
  check(`[${tag}] nextOccurrence past the window at 01:00 Riyadh rolls to next year`, w.start.getUTCFullYear() === 2027, w.start.toISOString());
  const w2 = nextOccurrence(o, new Date("2026-02-23T08:00:00Z")); // 11:00 Riyadh on the 23rd: still inside
  check(`[${tag}] nextOccurrence inside the window keeps this year`, w2.start.getUTCFullYear() === 2026, w2.start.toISOString());
  const w3 = nextOccurrence({ ...o, gregorian: { month: 1, day: 1 } } as Occasion, new Date("2025-12-31T21:30:00Z")); // 00:30 Riyadh, 1 Jan 2026
  check(`[${tag}] nextOccurrence on 1 Jan 00:30 Riyadh uses the new year`, w3.start.getUTCFullYear() === 2026, w3.start.toISOString());
}

function pureChecks() {
  // --- Arabic counts on the pass -------------------------------------------------------------------------------
  check("stampsPhrase(2) = ختمان", stampsPhrase(2) === "ختمان");
  const cfg = defaultConfig("stamp", "اختبار");
  cfg.design.stampCount = 10;
  const view = passView(cfg, { stamps: 8, points: 0, balance: 0, totalSpend: 0, visits: 0, rewardsAvailable: 0, rewardsRedeemed: 0, used: false, expiresAt: null } as CardState);
  const left = view.fields.map((f) => f.value).join(" | ");
  check("pass field says «ختمان» for 2 remaining (was «2 ختم»)", left.includes("ختمان"), left);
  check("arCount seconds: 1", arCount(1, ["ثانية واحدة", "ثانيتين", "ثوان", "ثانية"]) === "ثانية واحدة");
  check("arCount seconds: 5", arCount(5, ["ثانية واحدة", "ثانيتين", "ثوان", "ثانية"]) === "5 ثوان");
  check("arCount days: 1 (pass membership)", arCount(1, ["يوم واحد", "يومان", "أيام", "يومًا"]) === "يوم واحد");

  // --- welcome stamps follow the bonus rule (autoRedeem, cap) ----------------------------------------------------
  const w = defaultConfig("stamp", "ترحيب");
  w.design.stampCount = 10;
  w.settings.welcomeStamps = 12;
  const a = initialState(w);
  check("welcome 12/10 → 2 stamps + 1 reward available", a.stamps === 2 && a.rewardsAvailable === 1 && !a.rewardsRedeemed, JSON.stringify(a));
  w.info.autoRedeem = true;
  const b = initialState(w);
  check("welcome with autoRedeem → the completed card counts as redeemed", b.stamps === 2 && b.rewardsRedeemed === 1 && !b.rewardsAvailable, JSON.stringify(b));
  w.info.autoRedeem = false;
  w.settings.welcomeStamps = 1e15;
  const c = initialState(w);
  check("welcome 1e15 is capped (100 rewards, not a frozen loop or a huge balance)", c.rewardsAvailable === 100 && c.stamps === 0, JSON.stringify(c));
}

const TAG = process.env.R8_TZ_TAG;
if (TAG) {
  checks(TAG);
} else {
  checks(process.env.TZ || "host");
  pureChecks();
  for (const tz of ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"]) {
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1]], { env: { ...process.env, TZ: tz, R8_TZ_TAG: tz }, encoding: "utf8" });
    process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    check(`child process with TZ=${tz} agrees`, r.status === 0, `exit ${r.status}`);
  }
}
console.log(`\n${failed ? "FAIL" : "PASS"} — ${passed} passed, ${failed} failed`);
if (TAG) process.exit(failed ? 1 : 0);
process.exit(failed ? 1 : 0);
