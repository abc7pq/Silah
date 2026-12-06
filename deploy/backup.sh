#!/usr/bin/env bash
# Nightly logical backup of the Supabase Postgres database (round 9): pg_dump through the session pooler (DIRECT_URL),
# compressed, 14 days kept in /var/lib/silah/backups. Runs as user silah from silah-backup.timer; needs postgresql-client.
# Supabase keeps its own daily backups on paid plans; on the free plan this file is the only copy outside Supabase.
# Restore (into an EMPTY database): gunzip -c silah-YYYY-MM-DD.sql.gz | psql "$DIRECT_URL"
set -euo pipefail
umask 077 # the dump holds every customer row and password hash: owner-only files
D=/var/lib/silah/backups
cd "$D" # find -delete needs a start directory the silah user can re-enter (sudo from /root cannot)
set -a; . /opt/silah/repo/app/.env; set +a
: "${DIRECT_URL:?DIRECT_URL missing in /opt/silah/repo/app/.env}"
OUT="$D/silah-$(date +%F).sql.gz"
TMP="$OUT.partial"
trap 'rm -f "$TMP"' EXIT
# write beside, check, then rename: a failed or cut-off dump never takes the place of a good file
pg_dump --no-owner --no-privileges --schema=public "$DIRECT_URL" | gzip -9 > "$TMP"
gzip -t "$TMP"
gunzip -c "$TMP" | grep -q '^-- PostgreSQL database dump complete' || { echo "backup: dump is incomplete" >&2; exit 1; }
mv -f "$TMP" "$OUT"
find "$D" -name 'silah-*.sql.gz' -mtime +14 -delete
