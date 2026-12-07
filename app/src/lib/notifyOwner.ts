import "server-only";

/**
 * A short alert to the platform owner on Telegram (new «call me» lead, new subscription request, code redeemed).
 * Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in the server's app/.env.local (setup: app/docs/DEPLOY.md, "Owner
 * alerts"); without them it does nothing. Never throws and never waits more than 5 s: an alert must not break or slow
 * the request that triggered it (call it inside `after()`).
 */
export async function notifyOwner(text: string): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chat = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chat) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(0, 3500), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.warn(`[notify] telegram answered ${res.status}`);
  } catch (e) {
    console.warn(`[notify] telegram failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export const ownerAlertsConfigured = () => !!((process.env.TELEGRAM_BOT_TOKEN || "").trim() && (process.env.TELEGRAM_CHAT_ID || "").trim());
