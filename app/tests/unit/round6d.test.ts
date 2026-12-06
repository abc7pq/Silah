/**
 * Pure checks for round 6 part D — the server's time zone must not change business rules, and one phone number must
 * normalise to one customer whatever way it was typed.
 *
 *   npx tsx --conditions=react-server tests/unit/round6d.test.ts
 *
 * Re-runs itself in child processes with TZ=UTC, TZ=Pacific/Kiritimati (UTC+14) and TZ=America/Los_Angeles and
 * expects the same answers. Prints PASS/FAIL per check and exits 1 on any failure. No database.
 */
import { spawnSync } from "node:child_process";
import { inHappyHours, riyadhClock, type CardConfig } from "../../src/lib/cardModel";
import { normPhone } from "../../src/components/customer/lib";
import { isPushServiceEndpoint } from "../../src/lib/http";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

function checks(tag: string) {
  // Sunday 2026-12-06, happy hours 09:00–11:00 on Sundays (day 0), Riyadh clock
  const cfg = { settings: { happyHours: { enabled: true, days: [0], from: "09:00", to: "11:00" } } } as unknown as CardConfig;
  check(`[${tag}] 10:00 Riyadh Sunday is inside`, inHappyHours(cfg, new Date(Date.UTC(2026, 11, 6, 7, 0))));
  check(`[${tag}] 01:30 Riyadh Sunday is outside (hours)`, !inHappyHours(cfg, new Date(Date.UTC(2026, 11, 5, 22, 30))));
  check(`[${tag}] 00:30 Riyadh Monday is outside (weekday)`, !inHappyHours(cfg, new Date(Date.UTC(2026, 11, 6, 21, 30))));
  check(`[${tag}] 10:59 Riyadh Sunday is inside`, inHappyHours(cfg, new Date(Date.UTC(2026, 11, 6, 7, 59))));
  check(`[${tag}] 11:00 Riyadh Sunday is outside (end excluded)`, !inHappyHours(cfg, new Date(Date.UTC(2026, 11, 6, 8, 0))));
  const c = riyadhClock(new Date(Date.UTC(2026, 11, 5, 22, 30)));
  check(`[${tag}] riyadhClock rolls the date forward past UTC midnight`, c.d === 6 && c.h === 1 && c.wd === 0, JSON.stringify(c));

  const cases: [string, string][] = [
    ["0501234567", "+966501234567"],
    ["501234567", "+966501234567"],
    ["00966501234567", "+966501234567"],
    ["+966 50 123 4567", "+966501234567"],
    ["966501234567", "+966501234567"], // country code typed without "+"
    ["+966 0501234567", "+966501234567"], // trunk zero kept after the code
    ["9660501234567", "+966501234567"],
    ["+971501234567", "+971501234567"], // another country, untouched
  ];
  for (const [raw, want] of cases) check(`[${tag}] normPhone(${JSON.stringify(raw)}) = ${want}`, normPhone(raw, "+966") === want, normPhone(raw, "+966"));
  check(`[${tag}] a short national number is not mistaken for a code`, normPhone("96650", "+966") === "+96696650", normPhone("96650", "+966"));

  check(`[${tag}] FCM endpoint allowed`, isPushServiceEndpoint("https://fcm.googleapis.com/fcm/send/abc:def"));
  check(`[${tag}] Apple endpoint allowed`, isPushServiceEndpoint("https://web.push.apple.com/QW9X"));
  check(`[${tag}] Mozilla endpoint allowed`, isPushServiceEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x"));
  check(`[${tag}] internal address refused`, !isPushServiceEndpoint("https://10.0.0.5:8443/x"));
  check(`[${tag}] metadata host refused`, !isPushServiceEndpoint("https://169.254.169.254/latest/meta-data/"));
  check(`[${tag}] look-alike host refused`, !isPushServiceEndpoint("https://fcm.googleapis.com.evil.example/x"));
  check(`[${tag}] http refused`, !isPushServiceEndpoint("http://fcm.googleapis.com/x"));
  check(`[${tag}] odd port refused`, !isPushServiceEndpoint("https://fcm.googleapis.com:8443/x"));
  check(`[${tag}] credentials in URL refused`, !isPushServiceEndpoint("https://u:p@fcm.googleapis.com/x"));
}

if (process.env.R6D_CHILD) {
  checks(process.env.R6D_CHILD);
  process.exit(failed ? 1 : 0);
}

checks(`TZ=${process.env.TZ || "local"}`);
for (const tz of ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"]) {
  const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1]], { env: { ...process.env, TZ: tz, R6D_CHILD: tz }, encoding: "utf8" });
  process.stdout.write(r.stdout);
  check(`child process with TZ=${tz} agrees`, r.status === 0, r.stderr.slice(0, 300));
}
console.log(`\n${failed ? "FAIL" : "PASS"} — ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
