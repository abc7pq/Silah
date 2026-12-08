// Read-only: for every customer card, ask Google whether anyone has its pass saved (`hasUsers`), list the signed
// save callbacks Silah received, and show each class's review status and callback URL. Changes nothing.
//   npm run wallet:google-status        (on the server, from /opt/silah/repo/app, as user silah)
// Use it to confirm a real Android save: expect hasUsers=true, a `callback:save` line, and installedVia=google.
import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

const BASE = "https://walletobjects.googleapis.com/walletobjects/v1";

async function main() {
  // imported after dotenv so the database client sees DATABASE_URL
  const { db } = await import("../src/lib/db");
  const { googleConfig } = await import("../src/lib/wallet/env");
  const { accessToken, classIdFor, objectIdFor } = await import("../src/lib/wallet/google");
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google Wallet is not configured in .env.local");
  const token = await accessToken(cfg);
  const get = async (path: string) => {
    const r = await fetch(BASE + path, { headers: { authorization: `Bearer ${token}` } });
    return { status: r.status, body: r.ok ? ((await r.json()) as Record<string, unknown>) : null };
  };
  try {
    const rows = await db.customerCard.findMany({
      select: { id: true, cardId: true, installedVia: true, card: { select: { slug: true } } },
    });
    console.log(`customer cards: ${rows.length}`);
    for (const cc of rows) {
      const o = await get(`/loyaltyObject/${encodeURIComponent(objectIdFor(cfg, cc.id))}`);
      const google = o.body ? `hasUsers=${o.body.hasUsers} state=${o.body.state}` : `object ${o.status}`;
      console.log(`  ${cc.card.slug} ${cc.id} installedVia=${cc.installedVia || "-"} ${google}`);
    }
    const saves = await db.walletSyncLog.findMany({
      where: { provider: "google", action: { in: ["save", "callback:save", "callback:del"] } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { customerCardId: true, action: true, ok: true, createdAt: true },
    });
    console.log(`google save log (latest ${saves.length}; "save" = link opened, "callback:save" = Google confirmed):`);
    for (const s of saves) console.log(`  ${s.createdAt.toISOString()} ${s.action} ok=${s.ok} ${s.customerCardId}`);
    for (const c of await db.card.findMany({ select: { id: true, slug: true } })) {
      const k = await get(`/loyaltyClass/${encodeURIComponent(classIdFor(cfg, c.id))}`);
      if (k.status === 404) continue;
      const cb = (k.body?.callbackOptions as { url?: string } | undefined)?.url ?? "none";
      console.log(`class ${c.slug}: ${k.status} review=${k.body?.reviewStatus} callback=${cb}`);
    }
  } finally {
    await db.$disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
