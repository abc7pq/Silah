#!/bin/bash
# Round 18: asks for the SendGrid API key without showing it, checks it with SendGrid (it must be allowed to send
# mail), stores it in .env.local as SENDGRID_API_KEY, restarts Silah and sends a test e-mail from noreply@silah.win.
# Usage (from the PC, after a deploy that includes round 18): ssh -t silah bash /opt/silah/repo/deploy/set-sendgrid-key.sh
# Make the key in SendGrid: Settings > API Keys > Create API Key > Restricted Access > Mail Send: Full Access (nothing
# else). To turn e-mail off again: delete the SENDGRID_API_KEY line from .env.local and `systemctl restart silah`.
set -e
F=/opt/silah/repo/app/.env.local
read -rsp "Paste the SendGrid API key (it stays hidden), then Enter: " K; echo
[[ "$K" =~ ^SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}$ ]] || { echo "That does not look like a SendGrid API key (it starts with SG.). Nothing changed."; exit 1; }
SCOPES=$(curl -sf -H "Authorization: Bearer $K" https://api.sendgrid.com/v3/scopes) || { echo "SendGrid refused this key. Nothing changed."; exit 1; }
echo "$SCOPES" | grep -q '"mail.send"' || { echo "This key cannot send mail (give it Mail Send: Full Access). Nothing changed."; exit 1; }
read -rp "Send the test e-mail to [support@silah.win]: " TO; TO=${TO:-support@silah.win}
tmp=$(mktemp); grep -v '^SENDGRID_API_KEY=' "$F" > "$tmp" || true
echo "SENDGRID_API_KEY=$K" >> "$tmp"; cat "$tmp" > "$F"; rm -f "$tmp"; chmod 600 "$F"
systemctl restart silah
BODY=$(printf '{"personalizations":[{"to":[{"email":"%s"}]}],"from":{"email":"noreply@silah.win","name":"صِلة"},"subject":"صِلة: البريد يعمل","content":[{"type":"text/plain","value":"رسالة تجربة من صِلة: إرسال البريد من noreply@silah.win يعمل."}],"tracking_settings":{"click_tracking":{"enable":false},"open_tracking":{"enable":false}}}' "$TO")
CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST https://api.sendgrid.com/v3/mail/send -H "Authorization: Bearer $K" -H 'content-type: application/json' -d "$BODY")
if [ "$CODE" = "202" ]; then
  echo "Saved, Silah restarted, test e-mail sent to $TO. Check that inbox (and its spam folder)."
else
  echo "Saved and restarted, but SendGrid answered $CODE to the test e-mail. Check the sender authentication in SendGrid."
fi
