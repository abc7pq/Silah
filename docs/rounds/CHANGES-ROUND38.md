# Round 38: the deploy script and the watchdog (owner: «ابدأ», 2026-12-21)

The «سكربت النشر» round of the approved fix plan (`docs/PLAN-2026-12-REVIEW2-FIXES.md` §3, round 38; findings M17 and
L33 in `docs/REVIEW-2026-12-19B-FLOWS.md`). Server files, plus one app line the drill forced. No migration.

## 1. What was done

| Item | Change | Files |
| --- | --- | --- |
| **M17** (`deploy.sh` ran `npm ci` under the live service before knowing the build would pass, and deleted the old build 3 s after the restart without a check) | Rewritten. `npm ci` runs **only when `package-lock.json` changed** (its sha256 is kept in `node_modules/.silah-lock-sha256`); before it runs, a **hard-link copy** of `node_modules` is kept at `/opt/silah/repo/.node_modules.old` (same inodes; `npm ci` unlinks the tree it replaces, so the copy survives). `prisma generate` always runs before the build. The build goes to `.next.new` as before; after the swap the previous build stays as `.next.old` and the script **polls `/api/health` for up to 45 s** (one probe waits 10 s; the route itself waits up to 8 s for the database). Only `{"ok":true}` deletes `.next.old` and the modules copy. Otherwise **`rollback()`**: the failed build is kept as `.next.failed`, `.next.old` comes back, the modules copy comes back when `npm ci` had run, the service restarts, the health check runs again honestly, and the script prints the old and new revisions with the exact `sudo -u silah git reset --hard` line for the case where `next.config.ts`, `public/` or this run's migrations trouble the old build. A failed `npm ci`, `prisma generate`, build or `migrate deploy` restores the modules and says what the service kept running on (not «untouched» when the modules were replaced for the length of the run). A trap restores the modules on Ctrl-C or a dropped ssh; a leftover copy without a stamp is reused as the rollback copy. One deploy at a time (`flock` on `/run/lock/silah-deploy.lock`). The database URLs are read from `app/.env` with `sed`, no longer sourced as root (the file is writable by `silah`). Drill overrides `REPO SERVICE PORT HEALTH_WAIT SKIP_PULL`; `DEPLOY_FAIL=build\|health` is validated and **refused for `SERVICE=silah`**. The root-owned `/opt/silah/deploy.sh` **never self-updates** (a repo commit must not gain root): when the repo copy differs the script prints a `NOTE:` with the `diff` line and, separately, the `install` line | `deploy/deploy.sh` |
| **L33a** (the watchdog was silent when `/api/health` said `scheduler: disabled`) | The health check counts `"scheduler":"disabled"` as a failure with its own sentence («…معطّلة على الخادم (SCHEDULER_DISABLED=1 في .env.local): لا إشعارات ولا تحديث للبطاقات حتى يُحذف السطر وتُعاد الخدمة») | `deploy/silah-watch.sh` |
| **L33b** (nothing warned before the Apple pass certificate expires, 2028-01-06) | New `apple` check: reads `APPLE_PASS_CERT` from `.env.local` in every shape the app accepts (a path relative to the env file's folder as `wallet:install` writes it, an absolute path, the PEM text in either quote style, or base64), computes the days left with OpenSSL and alerts once a day from **60 days** before with the date («تنتهي يوم 2027-11-07 (بعد N يوم)…») and a pointer to the renewal steps; a value that is set but unreadable alerts too («تعذّرت قراءة شهادة…»), so the notice can never silently not exist; a server without `APPLE_PASS_CERT` is not watched. «🟢 … سليمة من جديد» when fixed | `deploy/silah-watch.sh`, `deploy/silah-watch.service` (description) |
| **Found by the drill** (`/api/health` answered `{"scheduler":"stopped"}` 503 with `SCHEDULER_DISABLED=1`) | `instrumentation.ts` returns before `startScheduler()`, which was the only place that set the `disabled` flag, so a deliberately disabled scheduler looked like a dead one (the PC, any test server, the drill unit). `schedulerStatus()` now reads `SCHEDULER_DISABLED` itself. On production nothing changes (the scheduler runs); the watchdog's new `disabled` branch is what makes a leaked `SCHEDULER_DISABLED=1` visible | `src/lib/scheduler.ts`, `tests/unit/round38.test.ts` (6 checks), comment in `api/health/route.ts` |
| **Renewal steps** | `WALLETS.md` › «Renewing the Pass Type ID certificate»: new key + CSR on the server, the same Pass Type ID, `wallet:install`, restart, `wallet:preflight -- --live`, the watchdog's 🟢 | `app/docs/WALLETS.md` |
| **Housekeeping** | `.gitignore` lines for `.next.new` / `.next.old` / `.next.failed` (app) and `/.node_modules.old/` (root); ESLint ignores the two new build folders | `app/.gitignore`, `.gitignore`, `app/eslint.config.mjs` |
| **Docs** | `app/docs/DEPLOY.md` (Layout row for the root script, «Update to the latest main» rewritten with the failure table, the hand install and the drill, Watchdog paragraph, the watchdog test bullet), `app/README.md`, `CLAUDE.md` §2 / §4 / §5 / §8 / §10, `docs/PROJECT-STATE.md`, `docs/GAPS.md` | |

## 2. Not done

- The plan's 30-s health wait became **45 s**: the review showed a 5-s probe could never see the route's own 8-s
  database timeout, so one probe is 10 s and three fit in the window.
- The root copy still runs as root and still reads a `silah`-owned file (now with `sed`, never sourced); running the
  whole deploy as `silah` with a narrow `sudo` rule for `systemctl restart silah` is a later hardening, not in this plan.
- The watchdog's unit file on the server keeps its old description (a comment-level change; no reinstall).
- The after-launch list of the plan (M11, M18, L2, L3, L14, L40) is unchanged. SIL-02 / SIL-10 and the QA footprint
  clean-up stay with the owner, as do the owner steps of rounds 35, 36 and 37.

## 3. Verification

PC: `bash -n` on both scripts; `npx tsc --noEmit` exit 0; `npx eslint` on the changed app files exit 0;
`tests/unit/round38.test.ts` 6 / 6. The watchdog's Apple branch exercised locally (Git Bash + OpenSSL) with a 10-day
certificate as base64, single-quoted inline PEM, double-quoted inline PEM, relative path and a missing file: the four
readable shapes alert with the date, the missing file alerts «تعذّرت قراءة…» and logs a `[watch] apple:` line.

### Drill 1 (first draft; copy `/opt/silah/r38`, unit `silah-drill` on :3102, 01:05–01:15Z)

Four deploy runs, **every build died after «Compiled successfully» with a Node out-of-memory error**, so only the
«build failed → service untouched → modules restored → exit 1» path was exercised (it worked four times). The drill unit
also never became healthy: `{"scheduler":"stopped"}` with `SCHEDULER_DISABLED=1`. A plain build of a fresh copy with no
`node_modules.old` beside it passed (exit 0, 2.3 GB free at the peak), which pointed at the copy itself.

### Adversarial review (Workflow: 3 lenses + a refuter each, 6 agents, ~12 min, in parallel with drill 1)

25 findings; 1 high, 7 medium, 13 low, 4 nits; 1 refuted (`.next.failed/types` is never type-checked: `**/*.ts` skips
dot-folders). Fixed before drill 2:

| Id | Sev. | Finding | Fix |
| --- | --- | --- | --- |
| R38-1 | **high** | The hard-link copy `app/node_modules.old` sits inside the Next project; tsconfig's `**/*.ts` excludes only `node_modules` exactly, so the build's type check walked ~6,800 extra files and ran out of heap: **the first deploy with the new script (no stamp yet) could never pass** — exactly what drill 1 showed | The copy lives at `$REPO/.node_modules.old` (outside `app/`, dot-prefixed); the root `.gitignore` ignores it |
| R38-2 | low | `rollback()` re-checked health with `DEPLOY_FAIL=health` still set, so the drill could never prove the rollback brought the service back | `DEPLOY_FAIL=""` as the first statement of `rollback()` |
| R38-3 | nit | With no `.next.old` (first deploy on an empty server) the rollback said «previous build» about the new one | `restored` flag words both messages |
| R38-4 (both lenses) | low | `APPLE_PASS_CERT` as base64 (what the dev-keys script writes) or a single-quoted inline PEM was read as a file name and failed silently: the 60-day notice could silently not exist | Base64 branch, both quote kinds stripped, an alert + journal line when the value is set but unreadable |
| R38-4 (lens 2) | medium | The rollback never said which revision the restored build came from | `OLD_REV` recorded before the pull and printed with the `sudo -u silah git reset --hard` line |
| R38-5 | medium | «the live service was not touched» was false when `npm ci` had run (the modules were replaced for the length of the run) | `deps_note()` says what the service kept running on |
| R38-6 | medium | No trap: Ctrl-C or a dropped ssh during `npm ci` left a half tree, and the next run deleted the good copy | `trap … INT TERM HUP` restores the modules; a leftover copy without a stamp is reused |
| R38-7 | medium→low | `DEPLOY_FAIL` was neither validated nor refused on production | `build\|health` only; refused with `SERVICE=silah` |
| R38-8 | low | Two deploys at once (PC, Remote Control, a linked session) corrupt each other | `flock -n` on `/run/lock/silah-deploy.lock` |
| R38-9 | low | `curl --max-time 5` was shorter than the route's 8-s database timeout | 10 s per probe, 45 s window |
| R38-3 (lens 2) | medium (pre-existing) | `. "$APP/.env"` sourced a `silah`-writable file as root | Values read with `sed` |
| R38-11 / CMT-2 | nit | The `NOTE` printed `diff; install` on one pasteable line and claimed «this run uses the installed copy» even when run from the repo | Two numbered lines, `$0` named, guarded by `-f` |
| R38-12 | nit | A failing `systemctl restart` or `cp -al` left no line about the state | `\|\| echo` on both |
| CMT-1, CMT-3 | low | A comment misattributed the round-16 tsc breakage; the recovery `git reset` as root fails with «dubious ownership» | Both corrected (script and DEPLOY.md) |
| COPY-1, COPY-2, WATCH-1 | low / nit | Apple alert without the date; the `disabled` sentence said only «معطّلة»; the Apple comment under-described the accepted shapes | Date added; fuller sentence; comment |
| DOC-1…5, OWNER-1, GIT-1, LINT-1 | medium / low | CLAUDE.md §4 / §5 / §8, PROJECT-STATE, README, the health route comment, the Layout row, the test bullet, the `bash -x` hazard, the ignore lines | All written |

### Drill 2 (final scripts + the scheduler patch applied to the copy; 01:22–01:31Z)

| Step | Result |
| --- | --- |
| Guards | `DEPLOY_FAIL=health SERVICE=silah` → «refused with SERVICE=silah», exit 1; `DEPLOY_FAIL=helath` → «must be empty, build or health», exit 1; a held lock → «another deploy is running», exit 1 |
| C1 plain, no stamp | `npm ci` (30 s) + copy, `prisma generate`, build, no pending migrations, swap, health ok in the first probe, stamp written, exit 0, **111 s**; the drill unit now answers `{"ok":true,"db":true,"scheduler":"disabled"}` |
| A `DEPLOY_FAIL=health`, stamp removed | `npm ci` + copy, new build `co-ZqbusqjLtyh_NbQR4P`, swap, 20 s of forced failure, **`== ROLLBACK`**: previous build `0zFbp31igmYgUG5-G-o9Z` back, «previous node_modules restored», «service back on the previous build: local health ok», the revision lines printed, `.next.failed` kept, no `.node_modules.old` left, stamp none, exit 1, 134 s |
| B `DEPLOY_FAIL=build` | «build failed: the running service kept serving (its modules are loaded in memory); node_modules were replaced during this run and are restored now», unit pid unchanged (698286), exit 1, 103 s |
| D plain | `npm ci` once more (no stamp after A's restore), new build, health ok, stamp written, exit 0, 112 s |
| E plain | «package-lock.json unchanged: npm ci skipped», no copy, new build, health ok, exit 0, **80 s** |
| Watchdog | run 1 nothing (threshold 2); run 2 the 🔴 `disabled` sentence; a 10-day certificate → «🟠 … تنتهي يوم 2026-12-31 (بعد 10 يوم)…»; the real certificate again → «🟢 … سليمة من جديد»; `openssl x509` as user `silah` reads the production certificate (`notAfter=Jan 6 12:43:06 2028 GMT`); a run against production with the real env and a throw-away state printed nothing |
| Clean-up | Unit stopped, disabled and deleted; copy, env files, patch and logs deleted; `/opt/silah` holds `backup.sh deploy.sh repo set-telegram-token.sh`; port 3102 free; `silah` active; live `local http 200`. The live checkout (ae6ec62) and `/opt/silah/deploy.sh` untouched |

## 4. Deploy

**Deployed 2026-12-21 (ae32ba0)** on the owner's «نعم، ارفع وانشر», in three runs:

1. The **old** root script once (01:42Z): `npm ci`, build `U073l3JHMMh5tlU95jvzI`, no pending migrations, `local http 200`.
   The new watchdog and the scheduler line went live here; a watchdog run started by hand right after exited 0 with no
   alert line. Live checks: pages 200, `/dashboard` 307, cross-site POST 403, health `ok` / `running`, 4 services
   active, 0 warnings, `showcase:check` OK.
2. Verified before asking: the server's `deploy/deploy.sh` byte-identical to the commit (same sha256 as the PC copy), the
   installed root script byte-identical to the pre-round-38 commit, the diff = the 210-line rewrite. The owner:
   «نعم، ركّبه» → `install -o root -g root -m 750 /opt/silah/repo/deploy/deploy.sh /opt/silah/deploy.sh`
   (`root:root 750 11909 bytes`, `cmp` equal, `bash -n` ok).
3. The **new** script twice (01:46Z and 01:48Z): run 1 printed no `NOTE:`, ran `npm ci` once and wrote the stamp,
   «Generated Prisma Client», build `fQxfDQtB2z-fOaRc_OiKR`, «waiting for /api/health (up to 45s)», no `== ROLLBACK`,
   `local http 200`; run 2 skipped `npm ci` (the `node_modules` mtime stayed at 01:45:46), build `2tgv5Ilo0L4rG1LoHUle8`,
   healthy. Afterwards: no `.next.old`, `.next.failed` or `.node_modules.old`; stamp present; root script == repo copy;
   pages 200, `/dashboard` 307, cross-site POST 403, health ok, 0 warnings / 0 errors, 0 watchdog alert lines in 15
   minutes, `showcase:check` OK.

## 5. Owner steps after the deploy

None left: the install was done on your yes. The watchdog's two new checks run by themselves every 2 minutes;
`journalctl -u silah-watch --since -1h` should keep showing no `[watch]` line. The next Apple-certificate alert, if
nothing is renewed, is due on 2027-11-07.
