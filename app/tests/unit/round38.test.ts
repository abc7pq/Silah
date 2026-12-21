/**
 * Round 38 — the one app-side change of the deploy-script round: `schedulerStatus()` reports "disabled" from the
 * environment too. instrumentation.ts returns before startScheduler() when SCHEDULER_DISABLED=1, so the state flag was
 * never set and /api/health answered {"scheduler":"stopped"} (503) for a deliberately disabled scheduler. Found in the
 * round 38 drill (the drill unit ran with SCHEDULER_DISABLED=1 and never became healthy).
 *
 *   npx tsx --conditions=react-server tests/unit/round38.test.ts
 *
 * No database: schedulerStatus() only reads the in-process state and the env.
 */
import { schedulerStatus } from "../../src/lib/scheduler";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

const before = process.env.SCHEDULER_DISABLED;

delete process.env.SCHEDULER_DISABLED;
let s = schedulerStatus();
check("no env, loop never started: not running, not disabled", !s.running && !s.disabled, JSON.stringify(s));

process.env.SCHEDULER_DISABLED = "1";
s = schedulerStatus();
check("SCHEDULER_DISABLED=1 without startScheduler(): disabled", s.disabled === true, JSON.stringify(s));
check("…and still not running", s.running === false, JSON.stringify(s));

process.env.SCHEDULER_DISABLED = "0";
s = schedulerStatus();
check("SCHEDULER_DISABLED=0 is not disabled", s.disabled === false, JSON.stringify(s));

// what /api/health derives from it (mirrors src/app/api/health/route.ts)
const health = (st: ReturnType<typeof schedulerStatus>) => (st.disabled ? "disabled" : !st.running ? "stopped" : "running");
process.env.SCHEDULER_DISABLED = "1";
check("health would say \"disabled\" (ok) on a disabled machine", health(schedulerStatus()) === "disabled");
delete process.env.SCHEDULER_DISABLED;
check("health says \"stopped\" (not ok) when the loop is simply not running", health(schedulerStatus()) === "stopped");

if (before === undefined) delete process.env.SCHEDULER_DISABLED;
else process.env.SCHEDULER_DISABLED = before;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
