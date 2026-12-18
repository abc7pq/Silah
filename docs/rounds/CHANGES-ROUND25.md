# Round 25: a watchdog that alerts the owner, and a PC backup copy that catches up (2026-12-18)

Owner: «وش اللي بعده؟» → two items from the list, «خلنا نسوي 1 و2»: (1) an alert when the site breaks,
(2) fix the PC backup copy.

## 1. Evaluation

- **No alert of any kind.** If the site, the database or the nightly backup stopped, nobody would know until a
  merchant complained. The owner had said "skip alerting for now" in round 11; this round is their go-ahead.
- **The PC copy skipped Dec 15–18 without a word.** The Windows task «Silah backup copy» ran only at 10:00 Riyadh.
  The PC was off or restarting at that time on those days, and "start when available" did not catch up (the PC was
  booted at 18:02 on Dec 18 and still had not run by 20:05). A manual run on 2026-12-18 copied Dec 15–18 (SHA-256
  checked). The server's own nightly dumps never stopped.

| Finding | Severity |
| --- | --- |
| No alert when the site, database, scheduler, disk, backup or certificate fails | Medium |
| PC copy silently stops when the PC is off at 10:00 | Medium (the server copy was fine) |
| No outside check: if the whole server is down, nothing on it can report it | Low, recorded (below) |

## 2. What was done

- **`GET /api/health`** (`app/src/app/api/health/route.ts`): 200 `{"ok":true,"db":true,"scheduler":"running"}` when
  the database answers `SELECT 1` (8 s limit) and the scheduler ticked within 5 intervals; 503 otherwise. It shows
  only yes / no per part (no timings, versions or counts). `scheduler` is `disabled` on the PC and still counts as ok.
- **Watchdog** `deploy/silah-watch.sh` + `silah-watch.service` / `silah-watch.timer`, every 2 minutes as user
  `silah`. It alerts on Telegram (the existing owner bot) and sends a «🟢» message when the problem is fixed:

  | Check | Alerts when | Repeats while it lasts |
  | --- | --- | --- |
  | site | `https://silah.win/` is not 200 two runs in a row (~4 min) | every 60 min |
  | health | `/api/health` not ok two runs in a row (only checked while the site answers) | every 60 min |
  | disk | root disk ≥ 85 % | daily |
  | backup | newest dump in `/var/lib/silah/backups` ≥ 26 h old | daily |
  | cert | HTTPS certificate valid < 14 days | daily |
  | pccopy | the PC has not copied the dumps for ≥ 3 days | daily |

  The token is read from `app/.env.local` and passed to curl on stdin, so it never appears in `ps`. State lives in
  `/var/lib/silah/watch`. `bash silah-watch.sh --test` sends one test message.
- **PC copy** (`deploy/pull-backups.ps1`, the same file in `C:\Users\Agent\Silah-backups\`):
  - the task now runs **5 minutes after log on and every 3 hours from 10:00**; the script only fetches what is missing,
    so extra runs cost one ssh call;
  - after each good run it touches `/var/lib/silah/backups/.pc-copy` on the server, which the watchdog's `pccopy` check
    reads.

## 3. Not done

- **An outside check** (if the whole VPS is down, the watchdog is down too). Options: a scheduled GitHub Action on
  the public repo, or a free uptime service. Both need the Telegram token stored outside the server, so it is the
  owner's call.

## 4. Verification

- `npx tsc --noEmit` and `eslint` clean; the script has LF line endings and passes `bash -n` on the server.
- Watchdog logic on the server, with Telegram blanked (alerts only logged) and a throw-away state folder:
  - a fake health answer `db:false, scheduler:stale` → one «🔴 … قاعدة البيانات لا تجيب، المهام المجدولة متوقفة» on the
    2nd run, no repeat on the 3rd, «🟢» when healthy again;
  - a closed port → «🔴 الموقع لا يعمل (… لا يرد)» on the 2nd run, «🟢» when back;
  - a 30-hour-old dump and a 4-day-old PC marker → both «🟠» at once, no repeat on the next run, both «🟢» when fresh;
  - live silah.win before the deploy: only `health` failed (the endpoint was not deployed yet), as expected.
- One real `--test` message was sent to the owner's Telegram (Telegram answered 200). No other real alerts were sent.
  Test files on the server were deleted.
- PC task: `Export-ScheduledTask` shows a time trigger from 2026-12-19 10:00 repeating every 3 h and a log-on trigger
  with a 5 min delay; a manual run logged `ok: 0 new` and created `.pc-copy` on the server (`silah` can read it).
- **Deployed 2026-12-18** (9e2e9c0, owner: «ارفع وانشر»). Live: pages 200, `/dashboard` 307, cross-site POST 403,
  0 warnings; `https://silah.win/api/health` → `{"ok":true,"db":true,"scheduler":"running"}` 200. Watchdog installed
  (`silah-watch.timer` active, every 2 min); its first runs had 0 failures on every check and sent no alert.
