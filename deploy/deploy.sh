#!/usr/bin/env bash
# Update the Silah production server to the latest `main` and restart it. Run as root: `sudo /opt/silah/deploy.sh`.
# Steps run as the unprivileged `silah` user; a failed build leaves the running service untouched.
# A copy of this file lives at deploy/deploy.sh in the repository (see app/docs/DEPLOY.md).
set -euo pipefail
REPO=/opt/silah/repo
APP=$REPO/app
export DATABASE_URL="file:/var/lib/silah/silah.db"
AS_SILAH="sudo -u silah -H env DATABASE_URL=$DATABASE_URL"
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
# The migration engine cannot write while the live app holds the SQLite file ("database is locked"), so the service is
# stopped only when a migration is pending; a code-only or docs-only update never interrupts it.
if sudo -u silah -H npx prisma migrate status >/dev/null 2>&1; then
  echo "no pending migrations"
  echo "== restart =="
  systemctl restart silah
else
  echo "pending migrations: stopping the service for the migration"
  systemctl stop silah
  sudo -u silah -H npx prisma migrate deploy 2>&1 | grep -vE "^warn|pris.ly|^$" | tail -3
  echo "== start =="
  systemctl start silah
fi
sleep 3
systemctl --no-pager --lines=0 status silah | sed -n 1,3p
curl -s -o /dev/null -w "local http %{http_code} in %{time_total}s\n" http://127.0.0.1:3000/
