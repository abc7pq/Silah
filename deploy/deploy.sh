#!/usr/bin/env bash
# Update the Silah production server to the latest `main` and restart it. Run as root: `sudo /opt/silah/deploy.sh`.
# Steps run as the unprivileged `silah` user; a failed build leaves the running service untouched.
# A copy of this file lives at deploy/deploy.sh in the repository (see app/docs/DEPLOY.md).
set -euo pipefail
REPO=/opt/silah/repo
APP=$REPO/app
# Postgres (Supabase) since round 9: DATABASE_URL (transaction pooler) and DIRECT_URL (session pooler, for the Prisma
# CLI) live in $APP/.env, owned by silah, mode 600. The systemd unit reads the same file (EnvironmentFile).
set -a; . "$APP/.env"; set +a
: "${DATABASE_URL:?DATABASE_URL missing in $APP/.env}"; : "${DIRECT_URL:?DIRECT_URL missing in $APP/.env}"
AS_SILAH="sudo -u silah -H env DATABASE_URL=$DATABASE_URL DIRECT_URL=$DIRECT_URL"
cd "$APP"
echo "== pull =="
sudo -u silah git -C "$REPO" pull --ff-only
sudo -u silah git -C "$REPO" log --oneline -1
echo "== dependencies =="
$AS_SILAH npm ci --no-audit --no-fund 2>&1 | tail -1
echo "== build (into .next.new; the live .next keeps serving until the swap) =="
# Building straight into .next while `next start` serves from it made requests fail mid-build on 2026-12-06
# ("client reference manifest for route /dashboard does not exist", "MissingStaticPage /500"). The build goes to a
# sibling folder and is swapped in with two renames right before the restart; next.config.ts keeps type-checking for
# this folder (only `.next-*` side builds skip it).
sudo -u silah rm -rf .next.new
# The live build's .next/types is matched by tsconfig ("**/*.ts") and still names pages of the previous commit; after a
# round that deletes pages the type check fails on it (2026-12-12, round 16). The running server never reads it.
sudo -u silah rm -rf .next/types
$AS_SILAH NEXT_DIST_DIR=.next.new NODE_ENV=production npm run -s build 2>&1 | grep -E "Compiled|Generating static pages.*[)]|rror|Type error" | tail -4
test -f .next.new/BUILD_ID
echo "build id: $(cat .next.new/BUILD_ID)"
echo "== migrations =="
# Postgres applies migrations while the app keeps serving (no file lock to wait for). Additive migrations are safe with
# the running build; a migration that drops or renames a column the running code still reads should stop the service
# first (systemctl stop silah) — say so in the round report when that happens.
$AS_SILAH npx prisma migrate deploy 2>&1 | grep -vE "^warn|pris.ly|^$" | tail -3
echo "== swap + restart =="
sudo -u silah rm -rf .next.old
[ -d .next ] && sudo -u silah mv .next .next.old
sudo -u silah mv .next.new .next
systemctl restart silah
sleep 3
sudo -u silah rm -rf .next.old
systemctl --no-pager --lines=0 status silah | sed -n 1,3p
curl -s -o /dev/null -w "local http %{http_code} in %{time_total}s\n" http://127.0.0.1:3000/
