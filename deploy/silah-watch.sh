#!/usr/bin/env bash
# Silah watchdog: runs every 2 minutes from silah-watch.timer (user silah) and tells the owner on Telegram when
# something breaks, and again when it is fixed. Installed by app/docs/DEPLOY.md › "Watchdog". Runs from the checkout,
# so a deploy updates it.
#
# Checks (an alert repeats while the problem lasts: the site every 60 min, the others once a day):
#   site     https://silah.win/ answers 200                         (alert after 2 failures in a row = ~4 min)
#   health   /api/health: database answers, scheduler ticking       (alert after 2 failures in a row)
#   disk     root disk under 85 % full
#   backup   newest nightly dump in /var/lib/silah/backups under 26 h old
#   cert     HTTPS certificate valid for 14 more days
#   pccopy   the owner's PC copied the dumps within 3 days (pull-backups.ps1 touches .pc-copy after each good run)
# Blind spot: if the whole server is down this script is down too (an outside check would cover that).
#
#   bash silah-watch.sh          one round of checks (what the timer runs)
#   bash silah-watch.sh --test   send one test message and exit
set -u
ENV_FILE=${WATCH_ENV_FILE:-/opt/silah/repo/app/.env.local}
STATE=${WATCH_STATE:-/var/lib/silah/watch}
URL=${WATCH_URL:-https://silah.win}
HOST=${URL#https://}; HOST=${HOST%%/*}
BACKUPS=${WATCH_BACKUPS:-/var/lib/silah/backups}
mkdir -p "$STATE"
now=$(date +%s)

envval() { grep -m1 "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- | tr -d "\"' \r"; }
TOKEN=$(envval TELEGRAM_BOT_TOKEN)
CHAT=$(envval TELEGRAM_CHAT_ID)

send() {
  echo "[watch] $1"
  if [ -z "$TOKEN" ] || [ -z "$CHAT" ]; then echo "[watch] no Telegram settings: alert only logged"; return; fi
  # the URL (with the token) goes through stdin, not the command line, so `ps` never shows it
  local code
  code=$(printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$TOKEN" | curl -s -o /dev/null -w '%{http_code}' \
    --max-time 10 --config - --data-urlencode "chat_id=$CHAT" --data-urlencode "text=$1" -d disable_web_page_preview=true)
  [ "$code" = "200" ] || echo "[watch] telegram answered $code"
}

if [ "${1:-}" = "--test" ]; then
  send "🧪 صِلة: تجربة التنبيهات. إذا وصلتك هذه الرسالة فالتنبيهات تعمل."
  exit 0
fi

# issue KEY BAD(0|1) THRESHOLD REPEAT_MIN "message when bad" "message when fixed"
issue() {
  local key=$1 bad=$2 threshold=$3 repeat=$4 badmsg=$5 okmsg=$6
  local fails=0 alerted=0
  [ -f "$STATE/$key.fails" ] && fails=$(cat "$STATE/$key.fails")
  [ -f "$STATE/$key.alerted" ] && alerted=$(cat "$STATE/$key.alerted")
  if [ "$bad" = 1 ]; then
    fails=$((fails + 1)); echo "$fails" > "$STATE/$key.fails"
    if [ "$fails" -ge "$threshold" ] && { [ "$alerted" = 0 ] || [ $((now - alerted)) -ge $((repeat * 60)) ]; }; then
      send "$badmsg"; echo "$now" > "$STATE/$key.alerted"
    fi
  else
    echo 0 > "$STATE/$key.fails"
    if [ "$alerted" != 0 ]; then send "$okmsg"; rm -f "$STATE/$key.alerted"; fi
  fi
}

# site
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$URL/")
site_bad=0; [ "$code" = "200" ] || site_bad=1
seen="أعاد $code"; case "$code" in ""|000) seen="لا يرد" ;; esac
issue site "$site_bad" 2 60 \
  "🔴 صِلة: الموقع لا يعمل ($HOST $seen). أفحص كل دقيقتين وأخبرك إذا رجع." \
  "🟢 صِلة: الموقع رجع يعمل."

# health (only while the site answers, so one outage is one alert)
if [ "$site_bad" = 0 ]; then
  body=$(curl -s --max-time 15 "$URL/api/health")
  health_bad=0; printf '%s' "$body" | grep -q '"ok":true' || health_bad=1
  what=""
  printf '%s' "$body" | grep -q '"db":false' && what="قاعدة البيانات لا تجيب"
  printf '%s' "$body" | grep -qE '"scheduler":"(stopped|stale)"' && what="${what:+$what، }المهام المجدولة متوقفة"
  issue health "$health_bad" 2 60 \
    "🔴 صِلة: فحص الخادم فشل: ${what:-لا رد من /api/health}." \
    "🟢 صِلة: فحص الخادم رجع سليمًا."
fi

# disk
use=$(df --output=pcent / | tail -1 | tr -dc '0-9')
disk_bad=0; [ "${use:-0}" -ge 85 ] && disk_bad=1
issue disk "$disk_bad" 1 1440 "🟠 صِلة: قرص الخادم ممتلئ بنسبة ${use}%." "🟢 صِلة: مساحة قرص الخادم رجعت طبيعية (${use}%)."

# backup
newest=$(ls -t "$BACKUPS"/silah-*.sql.gz 2>/dev/null | head -1)
age_h=999; [ -n "$newest" ] && age_h=$(( (now - $(stat -c %Y "$newest")) / 3600 ))
backup_bad=0; [ "$age_h" -ge 26 ] && backup_bad=1
issue backup "$backup_bad" 1 1440 \
  "🟠 صِلة: آخر نسخة احتياطية على الخادم عمرها ${age_h} ساعة (المفروض نسخة كل ليلة)." \
  "🟢 صِلة: النسخ الاحتياطي الليلي رجع يعمل."

# cert
end=$(echo | timeout 15 openssl s_client -connect "$HOST:443" -servername "$HOST" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
cert_bad=0; days=-1
if [ -n "$end" ]; then days=$(( ($(date -d "$end" +%s) - now) / 86400 )); [ "$days" -lt 14 ] && cert_bad=1; fi
# no answer at all is the site check's job; only a short validity counts here
issue cert "$cert_bad" 1 1440 "🟠 صِلة: شهادة HTTPS تنتهي بعد ${days} يوم ولم تتجدد." "🟢 صِلة: شهادة HTTPS تجددت."

# pccopy
marker=$BACKUPS/.pc-copy
pc_days=0; [ -f "$marker" ] && pc_days=$(( (now - $(stat -c %Y "$marker")) / 86400 ))
pc_bad=0; [ "$pc_days" -ge 3 ] && pc_bad=1
issue pccopy "$pc_bad" 1 1440 \
  "🟠 صِلة: نسخ النسخ الاحتياطية إلى جهازك ما صار من ${pc_days} أيام. شغّل الجهاز، أو شغّل المهمة «Silah backup copy»." \
  "🟢 صِلة: جهازك رجع ينسخ النسخ الاحتياطية."
exit 0
