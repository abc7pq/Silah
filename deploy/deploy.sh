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
echo "== build =="
$AS_SILAH NODE_ENV=production npm run -s build 2>&1 | grep -E "Compiled|Generating static pages.*[)]|rror" | tail -3
echo "build id: $(cat .next/BUILD_ID)"
echo "== migrations =="
# Postgres applies migrations while the app keeps serving (no file lock to wait for). Additive migrations are safe with
# the running build; a migration that drops or renames a column the running code still reads should stop the service
# first (systemctl stop silah) — say so in the round report when that happens.
$AS_SILAH npx prisma migrate deploy 2>&1 | grep -vE "^warn|pris.ly|^$" | tail -3
echo "== restart =="
systemctl restart silah
sleep 3
systemctl --no-pager --lines=0 status silah | sed -n 1,3p
curl -s -o /dev/null -w "local http %{http_code} in %{time_total}s\n" http://127.0.0.1:3000/
