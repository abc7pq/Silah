#!/usr/bin/env bash
# Silah watchdog: runs every 2 minutes from silah-watch.timer (user silah) and tells the owner on Telegram when
# something breaks, and again when it is fixed. Installed by app/docs/DEPLOY.md › "Watchdog". Runs from the checkout,
# so a deploy updates it.
#
# Checks (an alert repeats while the problem lasts: the site every 60 min, the others once a day):
#   site     https://silah.win/ answers 200                         (alert after 2 failures in a row = ~4 min)
#   health   /api/health: database answers, scheduler ticking       (alert after 2 failures in a row; round 38: a
#            scheduler reported "disabled" counts as a failure too, so SCHEDULER_DISABLED=1 never lands unnoticed)
#   disk     root disk under 85 % full
#   backup   newest nightly dump in /var/lib/silah/backups under 26 h old
#   cert     HTTPS certificate valid for 14 more days
#   apple    the Apple Wallet pass certificate (APPLE_PASS_CERT in .env.local) valid for 60 more days (round 38)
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
  printf '%s' "$body" | grep -q '"scheduler":"errors"' && what="${what:+$what، }المهام المجدولة تفشل كل دورة (راجع journalctl -u silah)"
  # /api/health answers ok for a deliberately disabled scheduler (the owner's PC); on the server that means
  # SCHEDULER_DISABLED=1 reached .env.local and no automation or wallet sync runs: alert like an outage
  if printf '%s' "$body" | grep -q '"scheduler":"disabled"'; then
    health_bad=1; what="${what:+$what، }المهام المجدولة معطّلة على الخادم (SCHEDULER_DISABLED=1 في .env.local): لا إشعارات ولا تحديث للبطاقات حتى يُحذف السطر وتُعاد الخدمة"
  fi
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

# apple (round 38): the pass certificate does not renew itself (app/docs/WALLETS.md › Renewing); 60 days of notice,
# once a day. APPLE_PASS_CERT takes every shape the app's readSecret() accepts: a path (relative to the app folder,
# as `wallet:install` writes `./certs/pass.pem`, or absolute), the PEM text itself (quoted, `\n` for line breaks), or
# the PEM base64-encoded (what the dev-keys script writes). A value that is set but yields no certificate alerts too,
# so the 60-day notice can never silently not exist.
apple_cert=$(envval APPLE_PASS_CERT)
apple_end=""
if [ -n "$apple_cert" ]; then
  case "$apple_cert" in
    -----*) apple_end=$(grep -m1 "^APPLE_PASS_CERT=" "$ENV_FILE" | cut -d= -f2- | sed "s/^[\"']//; s/[\"']\$//; s/\\\\n/\\n/g" \
              | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2) ;;
    /*)     apple_end=$(openssl x509 -in "$apple_cert" -noout -enddate 2>/dev/null | cut -d= -f2) ;;
    *)      if dec=$(printf '%s' "$apple_cert" | base64 -d 2>/dev/null) && printf '%s' "$dec" | grep -q '^-----BEGIN'; then
              apple_end=$(printf '%s\n' "$dec" | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
            else
              apple_end=$(openssl x509 -in "$(dirname "$ENV_FILE")/$apple_cert" -noout -enddate 2>/dev/null | cut -d= -f2)
            fi ;;
  esac
fi
apple_bad=0; apple_days=-1; apple_date=""
if [ -n "$apple_end" ]; then
  apple_days=$(( ($(date -d "$apple_end" +%s) - now) / 86400 )); apple_date=$(date -d "$apple_end" +%F)
  [ "$apple_days" -lt 60 ] && apple_bad=1
  apple_msg="🟠 صِلة: شهادة بطاقات Apple Wallet تنتهي يوم ${apple_date} (بعد ${apple_days} يوم). جدّدها قبلها (الخطوات في WALLETS.md › Renewing)، وإلا تتوقف إضافة البطاقات وتحديثها على iPhone."
elif [ -n "$apple_cert" ]; then
  echo "[watch] apple: APPLE_PASS_CERT is set but no certificate could be read from it"
  apple_bad=1
  apple_msg="🟠 صِلة: تعذّرت قراءة شهادة بطاقات Apple Wallet على الخادم (APPLE_PASS_CERT في .env.local)، فلا أستطيع مراقبة انتهائها. افحصها بـ wallet:preflight."
fi
# no APPLE_PASS_CERT at all = a server without Apple Wallet: nothing to watch
[ -n "$apple_cert" ] && issue apple "$apple_bad" 1 1440 "$apple_msg" "🟢 صِلة: شهادة بطاقات Apple Wallet سليمة من جديد."

# pccopy
marker=$BACKUPS/.pc-copy
pc_days=0; [ -f "$marker" ] && pc_days=$(( (now - $(stat -c %Y "$marker")) / 86400 ))
pc_bad=0; [ "$pc_days" -ge 3 ] && pc_bad=1
issue pccopy "$pc_bad" 1 1440 \
  "🟠 صِلة: نسخ النسخ الاحتياطية إلى جهازك ما صار من ${pc_days} أيام. شغّل الجهاز، أو شغّل المهمة «Silah backup copy»." \
  "🟢 صِلة: جهازك رجع ينسخ النسخ الاحتياطية."
exit 0
