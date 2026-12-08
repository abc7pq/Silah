#!/bin/bash
# Asks for the Telegram bot token without showing it, checks it with Telegram, stores it in .env.local,
# restarts Silah and sends a test alert. Usage (from the PC): ssh -t silah /opt/silah/set-telegram-token.sh
set -e
F=/opt/silah/repo/app/.env.local
read -rsp "Paste the new bot token (it stays hidden), then Enter: " T; echo
[[ "$T" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "That does not look like a bot token. Nothing changed."; exit 1; }
curl -sf "https://api.telegram.org/bot$T/getMe" > /dev/null || { echo "Telegram refused this token. Nothing changed."; exit 1; }
CHAT=$(grep '^TELEGRAM_CHAT_ID=' "$F" | tail -1 | cut -d= -f2)
tmp=$(mktemp); grep -v '^TELEGRAM_BOT_TOKEN=' "$F" > "$tmp" || true
echo "TELEGRAM_BOT_TOKEN=$T" >> "$tmp"; cat "$tmp" > "$F"; rm -f "$tmp"
systemctl restart silah
if curl -sf "https://api.telegram.org/bot$T/sendMessage" --data-urlencode "chat_id=$CHAT" --data-urlencode "text=صِلة: تنبيهات المالك تعمل ✅" > /dev/null; then
  echo "Saved, Silah restarted, test message sent. Check Telegram."
else
  echo "Saved and restarted, but the test message failed: send the bot /start first, then run this again."
fi
