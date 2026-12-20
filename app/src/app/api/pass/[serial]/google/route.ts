import { NextResponse } from "next/server";
import { normalizeSerial } from "@/lib/ids";
import { origin } from "@/lib/origin";
import { googleConfig } from "@/lib/wallet/env";
import { loadPassRow } from "@/lib/wallet/apple";
import { googleModels, markGoogleSave, saveLink, upsertClass, upsertObject } from "@/lib/wallet/google";
import { safeDecode, walletLog } from "@/lib/wallet/webservice";
import { hitIp, tooMany } from "@/lib/rateLimit";
import { guardSerial } from "@/lib/serialGuard";

export const dynamic = "force-dynamic";

/** The customer is waiting behind this redirect: after this long the link is signed with the class + object embedded
 * and the API work finishes in the background. */
const API_BUDGET_MS = 6000;

const WALLET_FAIL = "تعذّر تجهيز البطاقة لـ Google Wallet الآن. بطاقتك تعمل من صفحتها، ويمكنك المحاولة لاحقًا.";

/**
 * GET /api/pass/{serial}/google → 302 to the "Save to Google Wallet" link (?json=1 returns { url } instead).
 * The class and object are created/updated through the API first; if that fails (network, review), the full
 * class + object are embedded in the signed JWT so the save still works.
 */
export async function GET(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const cfg = googleConfig();
  if (!cfg) return NextResponse.json({ error: "Google Wallet غير مفعّل على هذه المنصة بعد" }, { status: 404 });
  // signing a link costs an RSA signature and up to three Google calls: 30 per minute per address is plenty for people
  const rl = hitIp(req, "pass-google", 30, 60_000);
  if (!rl.ok) return NextResponse.json(tooMany(rl.retryAfterSec).body, tooMany(rl.retryAfterSec).init);
  const serial = normalizeSerial(safeDecode((await ctx.params).serial));
  const r = await guardSerial(() => loadPassRow(serial));
  if (!r) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  if (r.cc.status === "removed") return NextResponse.json({ error: "أُزيلت هذه البطاقة" }, { status: 410 });
  const o = await origin();
  try {
    const m = await googleModels(r.cc, o, r.locations);
    // true = embed class + object in the JWT (API not reachable / not finished in time)
    const apiWork = (async () => {
      try {
        const c = await upsertClass(m.cfg, m.cls);
        await walletLog(r.cc.id, "google", c.action, c.ok, c.status, `save: class ${c.detail}`.trim());
        const ob = c.ok ? await upsertObject(m.cfg, m.obj) : null;
        if (ob) await walletLog(r.cc.id, "google", ob.action, ob.ok, ob.status, `save: object ${ob.detail}`.trim());
        return !(c.ok && ob?.ok);
      } catch (e) {
        await walletLog(r.cc.id, "google", "patch", false, 0, `save: ${e instanceof Error ? e.message : String(e)}`);
        return true;
      }
    })();
    const outcome = await Promise.race([apiWork, new Promise<"slow">((res) => setTimeout(() => res("slow"), API_BUDGET_MS))]);
    const full = outcome === "slow" ? true : outcome;
    if (outcome === "slow") void walletLog(r.cc.id, "google", "save", true, 0, `API slower than ${API_BUDGET_MS} ms: link with embedded class+object`);
    const url = saveLink(cfg, o, m, full);
    await markGoogleSave(r.cc);
    await walletLog(r.cc.id, "google", "save", true, 0, full ? "link with embedded class+object" : "link by object id");
    if (new URL(req.url).searchParams.get("json")) return NextResponse.json({ url, embedded: full });
    return NextResponse.redirect(url, 302);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await walletLog(r.cc.id, "google", "save", false, 500, msg);
    if (new URL(req.url).searchParams.get("json")) return NextResponse.json({ error: WALLET_FAIL }, { status: 503 });
    // the public origin, never req.url (behind the proxy it is the listen address; QA 2026-12-20 SIL-05)
    return NextResponse.redirect(new URL(`/app/${encodeURIComponent(serial)}?wallet_error=google`, await origin()), 303);
  }
}
