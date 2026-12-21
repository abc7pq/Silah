#!/usr/bin/env bash
# Update the Silah production server to the latest `main` and restart it. Run as root: `sudo /opt/silah/deploy.sh`.
# Steps run as the unprivileged `silah` user; a failed install, build or migration leaves the running service alone,
# and (round 38) a build that starts but does not answer /api/health within HEALTH_WAIT seconds is rolled back to the
# previous build. A copy of this file lives at deploy/deploy.sh in the repository (see app/docs/DEPLOY.md). This
# root-owned copy is NOT updated by the deploy on purpose (a repo commit must not gain root by itself): when the two
# differ the script says so, and the owner reviews the diff and installs it by hand.
#
# Environment overrides (for the drill on a side copy; production needs none):
#   REPO=/opt/silah/repo    checkout to deploy        SERVICE=silah      systemd unit to restart
#   PORT=3000               where the unit listens    HEALTH_WAIT=45     seconds to wait for /api/health ok
#   DEPLOY_FAIL=            "build" or "health": make that step fail on purpose, to exercise the rollback
#                           (refused for SERVICE=silah: never on production)
#   SKIP_PULL=1             do not git pull (a drill copy is not a clone the server should pull into)
# An interrupted run can leave app/.next.new, app/.next.old, app/.next.failed or $REPO/.node_modules.old behind; the
# next run removes or reuses them.
set -euo pipefail
REPO=${REPO:-/opt/silah/repo}
SERVICE=${SERVICE:-silah}
PORT=${PORT:-3000}
HEALTH_WAIT=${HEALTH_WAIT:-45}
DEPLOY_FAIL=${DEPLOY_FAIL:-}
APP=$REPO/app
SELF=/opt/silah/deploy.sh
OLD_MODULES=$REPO/.node_modules.old   # outside app/: tsconfig's "**/*.ts" would type-check a copy inside it (round 38 drill)
case "$DEPLOY_FAIL" in ""|build|health) ;; *) echo "DEPLOY_FAIL must be empty, build or health"; exit 1 ;; esac
if [ -n "$DEPLOY_FAIL" ] && [ "$SERVICE" = silah ]; then echo "DEPLOY_FAIL is for a drill copy only (refused with SERVICE=silah)"; exit 1; fi

# one deploy at a time (the PC session, Remote Control and a linked session can all run this)
exec 9>/run/lock/silah-deploy.lock
flock -n 9 || { echo "another deploy is running (lock /run/lock/silah-deploy.lock)"; exit 1; }

# Postgres (Supabase) since round 9: DATABASE_URL (transaction pooler) and DIRECT_URL (session pooler, for the Prisma
# CLI) live in $APP/.env, owned by silah, mode 600. The systemd unit reads the same file (EnvironmentFile). The two
# values are read, not sourced: this script runs as root and the file is writable by silah (and so by the code the
# deploy itself installs and builds).
envfile() { sed -n "s/^$1=//p" "$APP/.env" | head -1 | sed "s/^[\"']//; s/[\"']\$//; s/\r\$//"; }
DATABASE_URL=$(envfile DATABASE_URL); DIRECT_URL=$(envfile DIRECT_URL)
: "${DATABASE_URL:?DATABASE_URL missing in $APP/.env}"; : "${DIRECT_URL:?DIRECT_URL missing in $APP/.env}"
AS_SILAH="sudo -u silah -H env DATABASE_URL=$DATABASE_URL DIRECT_URL=$DIRECT_URL"
cd "$APP"

OLD_REV=$(sudo -u silah git -C "$REPO" rev-parse --short HEAD)
if [ "${SKIP_PULL:-0}" = 1 ]; then
  echo "== pull skipped (SKIP_PULL=1) =="
else
  echo "== pull =="
  sudo -u silah git -C "$REPO" pull --ff-only
fi
sudo -u silah git -C "$REPO" log --oneline -1
if [ -f "$SELF" ] && [ -f "$REPO/deploy/deploy.sh" ] && ! cmp -s "$SELF" "$REPO/deploy/deploy.sh"; then
  echo "NOTE: $REPO/deploy/deploy.sh differs from the installed $SELF (this run is $0). Review, then install by hand:"
  echo "      1) diff $SELF $REPO/deploy/deploy.sh"
  echo "      2) after reading it: install -o root -g root -m 750 $REPO/deploy/deploy.sh $SELF"
fi

# ---- helpers (defined before the first step that can fail) --------------------------------------------------------

deps_replaced=0
# Put the hard-link copy of node_modules back (only when this run replaced the modules).
restore_deps() {
  if [ "$deps_replaced" = 1 ] && [ -d "$OLD_MODULES" ]; then
    sudo -u silah rm -rf node_modules
    sudo -u silah mv "$OLD_MODULES" node_modules
    echo "previous node_modules restored"
  fi
}
# Ctrl-C or a dropped ssh (SIGHUP) in the middle of npm ci: put the modules back before leaving.
trap 'echo "interrupted"; restore_deps' INT TERM HUP

# What "the live service was not touched" really means when the modules were replaced for the length of this run.
deps_note() {
  if [ "$deps_replaced" = 1 ]; then
    echo "the running service kept serving (its modules are loaded in memory); node_modules were replaced during this run and are restored now"
  else
    echo "the live service was not touched"
  fi
}

# Poll /api/health until it answers {"ok":true} (database answers, scheduler ticking or deliberately disabled), up to
# HEALTH_WAIT seconds. One probe may take 10 s: the route itself waits up to 8 s for the database before answering.
# DEPLOY_FAIL=health makes every answer count as bad, to exercise the rollback.
wait_health() {
  local deadline=$(( $(date +%s) + HEALTH_WAIT )) body=""
  while :; do
    body=$(curl -s --max-time 10 "http://127.0.0.1:$PORT/api/health" || true)
    if [ "$DEPLOY_FAIL" != "health" ] && printf '%s' "$body" | grep -q '"ok":true'; then return 0; fi
    if [ "$(date +%s)" -ge "$deadline" ]; then echo "health after ${HEALTH_WAIT}s: ${body:-no answer}"; return 1; fi
    sleep 2
  done
}

# After the swap: put the previous build (and modules) back, restart, report, exit 1.
rollback() {
  echo "== ROLLBACK ($1) =="
  DEPLOY_FAIL=""   # the artificial failure was for the new build; the previous build is measured honestly
  local restored=0
  if [ -d .next.old ]; then
    sudo -u silah rm -rf .next.failed
    [ -d .next ] && sudo -u silah mv .next .next.failed
    sudo -u silah mv .next.old .next
    restored=1
    echo "previous build restored (the failed one is kept in .next.failed for a look; delete it afterwards)"
  else
    echo "no previous build to restore: the new build stays in place"
  fi
  restore_deps
  systemctl restart "$SERVICE" || echo "restart of $SERVICE failed: systemctl status $SERVICE"
  local which="new build"; [ "$restored" = 1 ] && which="previous build"
  if wait_health; then
    echo "service back on the $which: local health ok"
  else
    echo "service restarted on the $which but /api/health is still not ok: look at journalctl -u $SERVICE"
  fi
  if [ "$restored" = 1 ]; then
    echo "the checkout stays on $(sudo -u silah git -C "$REPO" rev-parse --short HEAD); the restored build is from $OLD_REV."
    echo "next.config.ts, public/ and this run's migrations are the NEW commit's. If the old build misbehaves on them:"
    echo "  sudo -u silah git -C $REPO reset --hard $OLD_REV && systemctl restart $SERVICE   (then fix forward and deploy again)"
  fi
  exit 1
}

# ---- dependencies ----------------------------------------------------------------------------------------------------

echo "== dependencies =="
# `npm ci` only when package-lock.json changed since the last install (sha256 kept in node_modules/.silah-lock-sha256):
# a plain code change keeps the installed tree. When it runs, a hard-link copy of node_modules is kept first in
# $OLD_MODULES (same inodes, only directory entries are copied): `npm ci` unlinks the tree it replaces, so the copy
# survives it and the rollback can restore the modules the old build ran with.
LOCK_SHA=$(sha256sum package-lock.json | cut -d' ' -f1)
STAMP=node_modules/.silah-lock-sha256
if [ -d node_modules ] && [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$LOCK_SHA" ]; then
  echo "package-lock.json unchanged: npm ci skipped"
  sudo -u silah rm -rf "$OLD_MODULES"
else
  if [ -d "$OLD_MODULES" ] && [ ! -f "$STAMP" ]; then
    # an earlier run was interrupted after taking its copy and before finishing: that copy is the last good tree
    echo "keeping $OLD_MODULES from an interrupted run as the rollback copy"
  else
    sudo -u silah rm -rf "$OLD_MODULES"
    if [ -d node_modules ]; then
      sudo -u silah cp -al node_modules "$OLD_MODULES" || { echo "could not keep a copy of node_modules (disk full?): the live service was not touched"; sudo -u silah rm -rf "$OLD_MODULES"; exit 1; }
    fi
  fi
  deps_replaced=1
  if ! out=$($AS_SILAH npm ci --no-audit --no-fund 2>&1); then
    printf '%s\n' "$out" | tail -15
    echo "npm ci failed: $(deps_note)"
    restore_deps
    exit 1
  fi
  printf '%s\n' "$out" | tail -1
  echo "$LOCK_SHA" | sudo -u silah tee "$STAMP" > /dev/null
fi
# postinstall runs `prisma generate` only when `npm ci` ran; a schema change without a lock change needs it too.
if ! out=$($AS_SILAH npx prisma generate 2>&1); then
  printf '%s\n' "$out" | tail -10
  echo "prisma generate failed: $(deps_note)"
  restore_deps
  exit 1
fi
printf '%s\n' "$out" | grep -E "Generated" | tail -1 || true

# ---- build -----------------------------------------------------------------------------------------------------------

echo "== build (into .next.new; the live .next keeps serving until the swap) =="
# Building straight into .next while `next start` serves from it made requests fail mid-build on 2026-12-06
# ("client reference manifest for route /dashboard does not exist", "MissingStaticPage /500"). The build goes to a
# sibling folder and is swapped in with two renames right before the restart; next.config.ts keeps type-checking for
# this folder (only `.next-*` side builds skip it).
sudo -u silah rm -rf .next.new
# Next adds `.next/types/**/*.ts` to tsconfig's include (a dot-folder, so "**/*.ts" alone would skip it), and the live
# build's copy still names pages of the previous commit; after a round that deletes pages the type check fails on it
# (2026-12-12, round 16). The running server never reads it. `.next.old` and `.next.failed` are never included.
sudo -u silah rm -rf .next/types
build_ok=1
out=$($AS_SILAH NEXT_DIST_DIR=.next.new NODE_ENV=production npm run -s build 2>&1) || build_ok=0
printf '%s\n' "$out" | grep -E "Compiled|Generating static pages.*[)]|rror|Type error|out of memory" | tail -6 || true
if [ "$DEPLOY_FAIL" = "build" ]; then build_ok=0; echo "DEPLOY_FAIL=build: treating the build as failed"; fi
if [ "$build_ok" != 1 ] || [ ! -f .next.new/BUILD_ID ]; then
  echo "build failed: $(deps_note)"
  sudo -u silah rm -rf .next.new
  restore_deps
  exit 1
fi
echo "build id: $(cat .next.new/BUILD_ID)"

# ---- migrations ------------------------------------------------------------------------------------------------------

echo "== migrations =="
# Postgres applies migrations while the app keeps serving (no file lock to wait for). Additive migrations are safe with
# the running build; a migration that drops or renames a column the running code still reads should stop the service
# first (systemctl stop silah) — say so in the round report when that happens.
if ! out=$($AS_SILAH npx prisma migrate deploy 2>&1); then
  printf '%s\n' "$out" | grep -vE "^warn|pris.ly|^$" | tail -10
  echo "migrate deploy failed: $(deps_note); the new build is discarded"
  sudo -u silah rm -rf .next.new
  restore_deps
  exit 1
fi
printf '%s\n' "$out" | grep -vE "^warn|pris.ly|^$" | tail -3 || true

# ---- swap + restart + health -----------------------------------------------------------------------------------------

echo "== swap + restart =="
sudo -u silah rm -rf .next.old .next.failed
[ -d .next ] && sudo -u silah mv .next .next.old
sudo -u silah mv .next.new .next
systemctl restart "$SERVICE" || echo "restart of $SERVICE failed: systemctl status $SERVICE"
echo "waiting for /api/health (up to ${HEALTH_WAIT}s)${DEPLOY_FAIL:+ with DEPLOY_FAIL=$DEPLOY_FAIL}"
if ! wait_health; then rollback "the new build did not answer /api/health ok"; fi
# the new build serves and is healthy: the previous build and modules are no longer needed
trap - INT TERM HUP
sudo -u silah rm -rf .next.old "$OLD_MODULES"
systemctl --no-pager --lines=0 status "$SERVICE" | sed -n 1,3p
curl -s -o /dev/null -w "local http %{http_code} in %{time_total}s\n" "http://127.0.0.1:$PORT/"
