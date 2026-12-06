# Round 9: SQLite → Supabase Postgres (2026-12-06, night)

Companion to `CHANGES-ROUND8.md`. The owner chose Supabase for the launch database; this round moved the schema, the raw
statistics queries and the production server to it. One session did the whole round (no peer session was editing); the
Supabase dashboard was driven through the browser for the parts that need an account (project creation, password), and
the database password went from the dashboard's clipboard straight into the two env files: it is in no chat message, no
commit and no log.

## 1. Evaluation (before any change)

| Check | Result |
| --- | --- |
| Production database | SQLite `/var/lib/silah/silah.db`, 1 merchant (the showcase), 8 cards, **0 customers, 0 transactions** → nothing to migrate, re-seed instead |
| Raw SQL in `src/` | 6 `$queryRaw` statements, all in `src/components/dashboard/stats.ts` (`json_extract`, `strftime`, `CAST … AS REAL`, integer-millisecond dates, `0`/`1` booleans); 2 `PRAGMA`s in `src/lib/db.ts` |
| SQLite-only behaviour the code relied on | `LIKE` folds ASCII case (scanner search, segment filters, campaigns search); `COUNT` as number or bigint; `NULL` ordering (one `orderBy` already says `nulls: "last"`) |
| The owner's Supabase project `lrjtzfjdxktcbqhhvnwn` | Postgres 17.12, empty — but in **ap-southeast-1 (Singapore)**: TCP connect from the Hetzner server (Germany) 165–270 ms, against 9–11 ms to `eu-central-1` (Frankfurt), measured three times each |
| Safety net | `tests/perf/compare-stats.ts`: the aggregate statistics against the row-based legacy loader for every merchant, period and card filter |

**Decision on the region (owner, asked with the numbers above):** a new project `silah-eu` in Frankfurt (ref
`ovjjwhoyvbdaegeutbmc`, free plan, Data API switched off because nothing uses PostgREST and the Prisma tables carry no
RLS). The Singapore project is unused and can be deleted from the dashboard.

## 2. Changes

### A. Schema and migrations

| Change | Files |
| --- | --- |
| `provider = "postgresql"`, `url = env("DATABASE_URL")` (transaction pooler, `pgbouncer=true`), `directUrl = env("DIRECT_URL")` (session pooler, used by the Prisma CLI) | `prisma/schema.prisma` |
| One Postgres baseline migration generated from the schema (`prisma migrate diff --from-empty --to-schema-datamodel`); `migrate diff --from-migrations … --to-schema-datamodel` against the live database: "No difference detected" | `prisma/migrations/20261206210000_postgres_baseline/`, `migration_lock.toml` |
| The 12 SQLite migrations kept for history, not applied by anything | `prisma/migrations-sqlite/` (moved with `git mv`) |
| Row Level Security enabled on all 25 application tables, no policies (the app connects as the owner role, which also has `BYPASSRLS`; Supabase's `anon` / `authenticated` hold no grant, revoked explicitly where those roles exist). Applied first by the owner's session through the Supabase MCP, then recorded as a Prisma migration so a fresh database gets it too | `prisma/migrations/20261206230000_rls_all_tables/` |
| `.env` needs `DATABASE_URL` + `DIRECT_URL`; the Prisma CLI reads `.env`, not `.env.local`, so that is where they live | `.env.example`, `README.md`, `app/README.md` |

Why one baseline and not a Postgres replay of the 12 SQLite files: those files are SQLite dialect (`PRAGMA foreign_keys`,
`CREATE TABLE "new_…"` + copy + rename for every column change) and the production data did not need preserving; a
baseline is what `prisma migrate` would generate for a fresh provider anyway, and the history stays readable in git.

### B. The six raw queries (`src/components/dashboard/stats.ts`)

| SQLite | Postgres |
| --- | --- |
| `t."createdAt" >= ${from.getTime()}` (integer ms) | `t."createdAt" >= (${iso}::timestamptz AT TIME ZONE 'UTC')` — the ISO text is cast explicitly, so the comparison never depends on the connection's `TimeZone` |
| hour bucket `((createdAt + OFF) % DAY) / 3600000` | `EXTRACT(HOUR FROM (t."createdAt" + INTERVAL '3 hours'))::int` |
| day bucket `CAST((createdAt + OFF) / DAY AS INTEGER) - startDay` | `((t."createdAt" + INTERVAL '3 hours')::date - DATE '1970-01-01') - startDay` |
| month bucket `strftime('%Y' …) * 12 + strftime('%m' …)` | `EXTRACT(YEAR …)::int * 12 + EXTRACT(MONTH …)::int - 1` |
| `json_valid(extra)` + `json_extract(extra, '$.dob')` | `CROSS JOIN LATERAL (SELECT CASE WHEN pg_input_is_valid(c."extra", 'jsonb') THEN c."extra"::jsonb END AS j)`, then `jsonb_typeof(j->'dob') = 'string'` / `jsonb_typeof(j->'birthYear') = 'number'` — a JSON string counts as dob and a JSON number as birthYear, exactly like `ageFrom()` on the parsed object (`pg_input_is_valid` needs Postgres 16+; Supabase is on 17) |
| `t."test" = 0`, `WHEN (0) AND …` | `= false`, `FALSE` |
| `CAST(… AS REAL)`, `0` / `NULL` constants in a `GROUP BY` list | `::float8`, `0::int` / `NULL::text` |
| `GROUP BY cc."customerId"` with `c."name"` in the select | `GROUP BY cc."customerId", c."name"` (Postgres refuses an ungrouped column) |
| booleans came back as `0` / `1` | real booleans; `bool()` accepts both, `num()` still folds `COUNT`'s bigint |

`tests/perf/compare-stats.ts` after the rewrite, against the Frankfurt database: **21 cases over 1 merchant (7 periods × 3
card filters): 0 mismatching.** The legacy loader is pure Prisma and did not change, so every number on the dashboard home
is the same on Postgres as it was on SQLite.

### C. Everything else in `src/`

| Change | Files |
| --- | --- |
| `db.ts`: no PRAGMAs (WAL / busy_timeout were SQLite file-lock tuning; Postgres has MVCC). `dbReady` stays exported as a resolved promise | `src/lib/db.ts` |
| Case-insensitive text search where SQLite's ASCII folding was relied on: scanner search by name / e-mail, the 22-filter segment engine's `contains` on customer text columns and UTM, the campaigns search → `mode: "insensitive"` (ILIKE) | `src/lib/scanner.ts`, `src/lib/segments.ts`, `src/app/dashboard/messages/campaigns/page.tsx` |
| Comment updates: the in-process card locks (written for SQLite deadlocks, kept because same-card operations still serialise per process), the engine test header | `src/lib/scanner.ts`, `tests/automations/branches.test.ts` |

### D. Server (`deploy/`, `app/docs/DEPLOY.md`)

| Change | Where |
| --- | --- |
| `deploy.sh` sources `app/.env` (`DATABASE_URL`, `DIRECT_URL`), runs build → `prisma migrate deploy` → restart; the SQLite "stop the service only for pending migrations" dance is gone | `deploy/deploy.sh` = `/opt/silah/deploy.sh` |
| `silah.service` reads the URLs with `EnvironmentFile=/opt/silah/repo/app/.env` instead of an `Environment=DATABASE_URL=…` line | `deploy/silah.service` = `/etc/systemd/system/silah.service` |
| Nightly backup is `pg_dump` through the session pooler, gzip, 14 days; `postgresql-client` 18 installed | `deploy/backup.sh` = `/opt/silah/backup.sh`, `silah-backup.timer` unchanged (03:00 UTC) |
| The SQLite file and its backups stay under `/var/lib/silah/` (`silah-pre-postgres-2026-12-06.db` added), read by nothing | — |
| DEPLOY.md: layout table, the "Database" section (what each URL is for, pausing, connection limits, backups, latency, secrets), lessons | `app/docs/DEPLOY.md` |
| `.mcp.json` points at the Frankfurt project | `.mcp.json` |

## 3. Verification

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npx eslint .` | 0 problems |
| `prisma migrate deploy` on the empty Frankfurt database | 1 migration applied |
| `prisma migrate diff --from-migrations --to-schema-datamodel` (shadow = the live database) | No difference detected |
| `npm run seed` | demo merchant, showcase merchant, 8 showcase cards, 76 history customers (8 min 26 s from this PC — see latency below) |
| `tests/perf/compare-stats.ts` | **21 cases, 0 mismatching** |
| `npm run test:unit` (run **on the server**, 10 ms from the database; from this PC the engine test alone had not finished after 50 min) | all 4 files passed: engine 58, round6d 27, round8-model 51 (×3 time zones), round8-scheduler 37 |
| Desktop e2e, run **on the VPS** (Playwright's Chromium, `E2E_CHANNEL=chromium`, dev server `:3101` with the test origin as app URL and throw-away wallet keys; DEPLOY.md has the procedure) | first full run **76 passed, 7 failed, 3 skipped** (7.4 min) → the hard-coded serial (3 tests) and the wallet credentials (4 tests) fixed → second full run **83 passed, 1 failed, 2 skipped** (7.9 min), the one failure being the reset-spec race → spec fixed, **10 / 10 across two repeats** of `auth-account.spec.ts`. Every spec has now passed on Postgres; 3 skipped = phone-only tests |
| Data after the sweep | `demo@silah.sa` (public README password) and the 7 `@silah.test` merchants left by the runs deleted with their cascades; remaining: `showcase@silah.local` with its 8 cards and one visitor card on `demo-stamp` (joined from the live site at 21:50 Riyadh, kept) — 1 merchant, 8 cards, 1 customer, 1 transaction |
| Production (`https://silah.win`, after `deploy.sh` + restart on the Frankfurt URLs) | `/` 200, `/join/demo-stamp` 200, `POST /api/auth/signup` 200 → logout → `POST /api/auth/login` 200 → `/dashboard` 200 → `POST /api/cards` → `{slug, status: "inactive"}` → `POST /api/issue/{slug}` → `{serial, test: true}` → `/app/{serial}` 200 → `/dashboard/customers` 200; the check merchant deleted afterwards. First `pg_dump` backup: 26 tables, 78 KB gzip; `silah-backup.timer` next run 03:00 UTC |

**Latency, measured.** One `select 1` round trip: 554–594 ms from this PC, about 10 ms from the server (the `psql`
connect + query is 0.09–0.11 s including TLS). Every local check therefore ran at 50× the server's latency: the seed's
sequential inserts took 8.5 minutes, the e2e suite needed a 5-minute per-test timeout, and `compare-stats` showed the
aggregate loader *slower* than the legacy one (107 s vs 51 s over 21 cases) because it issues ~30 small queries per view
through five pooled connections while the legacy loader issues a few large ones. On the server that ratio flips back
(measured on the server with `curl` against `127.0.0.1:3000` as a freshly signed-up merchant: login 0.17 s, `/dashboard` 0.40–0.45 s, `/dashboard/customers` 0.23 s, `/dashboard/cards` 0.19 s; the landing page 0.12 s, `/join/demo-stamp` 0.38 s).

## 4. Critique and reflection

**What went wrong, and what it taught**

- **`prisma migrate diff --shadow-database-url` must never point at a real database.** The drift check was run with the
  live Frankfurt URL as the shadow database: Prisma re-applies the migration SQL there without recording it, so the
  server's first `migrate deploy` failed with P3005 ("schema not empty, no migrations table") and `deploy.sh` stopped
  before the restart (no downtime: the old build kept serving SQLite). `prisma migrate resolve --applied
  20261206210000_postgres_baseline` recorded the baseline; the second `migrate deploy` was a no-op and the restart went
  through. Use a throw-away database (or no drift check) next time.
- **`backup.sh` under `sudo -u silah` from `/root`:** `find -delete` could not re-enter its start directory. The script
  now `cd`s into the backup folder first.
- **Verification cannot be done from this PC any more.** One query from the owner's PC to Frankfurt costs ~570 ms, so the
  seed took 8.5 minutes, the engine test had not finished after 50 minutes, and the e2e suite timed out on latency alone;
  a dev server on the VPS reached through an SSH tunnel was no better (pages rendered but never hydrated in time: 48
  passed, the rest timed out, zero server-side errors). The honest place to run the suites is the server itself, 10 ms
  from the database — now written up in DEPLOY.md ("Running the test suites against the production database") and
  the way every number in §3 was produced. A local Postgres would have been the alternative; it was not possible in
  this session (the auto-mode classifier refused the install), so it is listed under §6.
- **A hard-coded serial in `tests/e2e/customer-phone.spec.ts`** (`493060-481-582`) only existed in the author's local
  SQLite seed; the seed draws serials at random, so the spec failed on the first fresh database it met. It now looks the
  serial up (a seeded customer card on `alrukn-stamps`). Three of the seven first-run failures were this one line.
- **The wallet specs need credentials the server rightly does not have.** The test server gets throw-away dev keys from
  `scripts/wallet-dev-keys.ts` in a temp env file; `.env.local` on the server stays credential-free until the owner
  installs real ones.
- **The password-reset spec failed once and passed on the rerun** under the test-origin env (`NEXT_PUBLIC_APP_URL` set
  to the test server instead of `https://silah.win`). The first failure ("link invalid" on a token the test had just
  inserted) was not reproduced; recorded here rather than explained away.

**Reflection.** The database move itself was small and mechanical — one schema line, six queries, one `mode:
"insensitive"` — and the equivalence test made it safe in an hour. Almost all of the round's time went to the things
*around* the database: where the project lives (region), where secrets may pass (clipboard, never chat), and where
verification can physically run (next to the data). The reusable rule: **a hosted database moves the verification set
to wherever latency is sane, and that has to be decided before the first test is started, not after the third timeout.**

## 5. Decisions made (with the owner where it mattered)

- **Frankfurt, not Singapore.** 20× the round-trip time would have shown on every dashboard page; the owner agreed on the
  numbers. The Singapore project is left for the owner to delete.
- **Transaction pooler for the app, session pooler for the CLI** (Supabase's recommendation for Prisma): `pgbouncer=true`
  disables prepared statements; `connection_limit=5` caps one app process at five of the pooler's 15 server connections.
- **Data API off** on the new project: the schema is Prisma's, with no row-level security, and the anon key is public by
  design — a PostgREST endpoint over these tables would have been readable by anyone.
- **Explicit UTC casts in SQL** instead of relying on the connection's `TimeZone` (Supabase defaults to UTC, but the
  service also runs with `TZ=Asia/Riyadh`; the cast makes the queries correct under either).
- **`mode: "insensitive"` only where SQLite's case folding was user-visible.** JSON `contains` probes in the scheduler
  and the `:undo` marker are exact strings and stay case-sensitive.
- **The owner's local `.env` holds the production URLs.** There is no second database: the seed and the test suites
  write to the live project. Acceptable today (the live data *is* the seed data); the day a real merchant signs up, point
  local development at a second project or a local Postgres before running `npm run seed` again — README says so.

## 6. Not done / watch

- **Phone e2e projects** (iPhone Chrome, iPhone 15 WebKit, Pixel 7) were not re-run this round: WebKit and the phone
  Chrome projects need a desktop PC with those browsers next to the database, which does not exist yet (this PC is 570 ms
  away). The desktop suite covers the same specs. The side production build was not needed: the server's `next build`
  is the production build and passed.
- **A development database.** Local development, the seed and the suites all point at the live project. Fine while the
  live data is the seed data; before the first real merchant, create a second (free) Supabase project or a local
  Postgres for development and keep the production URLs out of developer PCs.
- ~~The Singapore project~~ `lrjtzfjdxktcbqhhvnwn` deleted from the dashboard on the owner's go-ahead (2026-12-06, 22:45 Riyadh); the API keys once pasted into chat belonged to it and are gone with it.
- **Supabase free plan:** pauses after 7 idle days (the scheduler's minute tick keeps it active while the service runs);
  no platform backups (the nightly `pg_dump` on the server is the only copy — copy `/var/lib/silah/backups/` off the
  server); 500 MB database, 200 pooler clients, Nano compute.
- **The desktop e2e suite is now a server-side procedure** (DEPLOY.md). A developer PC near the database, or a
  development Postgres near the PC, would bring it back to the desk; until then, running it from Riyadh against Frankfurt
  is not a check, it is a timeout.
- **Latency budget:** the dashboard home is ~30 queries in `Promise.all` over 5 connections ≈ 6 round trips ≈ 60–80 ms on
  the server. Pages that query sequentially (customers list, exports) will feel the move more than the home did; the
  customers-list rewrite (open since round 7) is now also a latency fix.
- **Prisma 7 / `prisma.config.ts`** deprecation warning on every CLI call (`package.json#prisma` seed entry) — unchanged.
