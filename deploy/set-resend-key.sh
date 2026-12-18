#!/bin/bash
# 2026-12-18: asks for the Resend API key without showing it, stores it in .env.local as RESEND_API_KEY, restarts Silah
# and sends a test e-mail from noreply@silah.win through Resend. While RESEND_API_KEY is set the app sends through
# Resend; SENDGRID_API_KEY stays as the fallback until it is deleted.
# Usage (from the PC, after a deploy that includes the Resend switch): ssh -t silah bash /opt/silah/repo/deploy/set-resend-key.sh
# Make the key in Resend: API keys > Create API key > Permission "Sending access", Domain "silah.win" (nothing else).
# To go back to SendGrid: delete the RESEND_API_KEY line from .env.local and `systemctl restart silah`.
set -e
F=/opt/silah/repo/app/.env.local
read -rsp "Paste the Resend API key (it stays hidden), then Enter: " K; echo
[[ "$K" =~ ^re_[A-Za-z0-9_]{16,}$ ]] || { echo "That does not look like a Resend API key (it starts with re_). Nothing changed."; exit 1; }
read -rp "Send the test e-mail to [support@silah.win]: " TO; TO=${TO:-support@silah.win}
# a sending-only key cannot read anything, so the test send itself is the check, before anything is saved
BODY=$(printf '{"from":"\\"صِلة\\" <noreply@silah.win>","to":["%s"],"reply_to":"support@silah.win","subject":"صِلة: البريد يعمل عبر Resend","text":"رسالة تجربة من صِلة: إرسال البريد من noreply@silah.win عبر Resend يعمل.","tags":[{"name":"source","value":"key_test"}]}' "$TO")
OUT=$(mktemp)
CODE=$(printf 'header = "Authorization: Bearer %s"\n' "$K" | curl -s -o "$OUT" -w '%{http_code}' --config - -X POST https://api.resend.com/emails -H 'content-type: application/json' -d "$BODY")
if [ "$CODE" != "200" ]; then
  echo "Resend answered $CODE to the test e-mail, so the key was NOT saved:"; cat "$OUT"; echo; rm -f "$OUT"; exit 1
fi
echo "Test e-mail accepted by Resend: $(cat "$OUT")"; rm -f "$OUT"
tmp=$(mktemp); grep -v '^RESEND_API_KEY=' "$F" > "$tmp" || true
echo "RESEND_API_KEY=$K" >> "$tmp"; cat "$tmp" > "$F"; rm -f "$tmp"; chmod 600 "$F"
systemctl restart silah
echo "Saved and Silah restarted: account e-mail now goes through Resend. Check $TO (and its spam folder)."
