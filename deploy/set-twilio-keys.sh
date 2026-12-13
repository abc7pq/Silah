#!/bin/bash
# Round 19: installs the Twilio Verify credentials (SMS codes for phone confirmation and two-step sign-in).
# Asks for the Account SID, an API key (SID + secret, the secret stays hidden) and the Verify service SID of «صلة»,
# checks them with Twilio, stores them in .env.local, restarts Silah, and can text one test code.
# Usage (from the PC, after a deploy that includes round 19): ssh -t silah bash /opt/silah/repo/deploy/set-twilio-keys.sh
# Make the key in the Twilio console of the owner's main account: Account > API keys & tokens > Create API key >
# Standard (or Restricted with Verify access only). To turn SMS off: delete the four TWILIO_* lines and restart.
set -e
F=/opt/silah/repo/app/.env.local
read -rp "Account SID (starts AC): " ACC
read -rp "API key SID (starts SK): " KEY
read -rsp "API key secret (it stays hidden), then Enter: " SEC; echo
read -rp "Verify service SID of «صلة» (starts VA): " VA
[[ "$ACC" =~ ^AC[0-9a-f]{32}$ && "$KEY" =~ ^SK[0-9a-f]{32}$ && "$VA" =~ ^VA[0-9a-f]{32}$ && ${#SEC} -ge 20 ]] || { echo "One of the values does not look right. Nothing changed."; exit 1; }
NAME=$(curl -sf -u "$KEY:$SEC" "https://verify.twilio.com/v2/Services/$VA" | grep -o '"friendly_name": *"[^"]*"' | head -1) || { echo "Twilio refused these credentials for that service. Nothing changed."; exit 1; }
echo "Twilio answered: $NAME"
tmp=$(mktemp); grep -vE '^TWILIO_(ACCOUNT_SID|API_KEY_SID|API_KEY_SECRET|VERIFY_SID)=' "$F" > "$tmp" || true
printf 'TWILIO_ACCOUNT_SID=%s\nTWILIO_API_KEY_SID=%s\nTWILIO_API_KEY_SECRET=%s\nTWILIO_VERIFY_SID=%s\n' "$ACC" "$KEY" "$SEC" "$VA" >> "$tmp"
cat "$tmp" > "$F"; rm -f "$tmp"; chmod 600 "$F"
systemctl restart silah
echo "Saved and Silah restarted."
read -rp "Text a test code to a Saudi mobile (+9665XXXXXXXX), or Enter to skip: " TO
if [[ "$TO" =~ ^\+9665[0-9]{8}$ ]]; then
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -u "$KEY:$SEC" -X POST "https://verify.twilio.com/v2/Services/$VA/Verifications" --data-urlencode "To=$TO" -d Channel=sms -d Locale=ar)
  [ "$CODE" = "201" ] && echo "Test code sent (one SMS is charged)." || echo "Twilio answered $CODE to the test SMS."
fi
