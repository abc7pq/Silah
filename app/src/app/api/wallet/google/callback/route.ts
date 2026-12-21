import { NextResponse } from "next/server";
import { reconcileInstalledVia } from "@/lib/wallet/state";
import { db } from "@/lib/db";
import { googleConfig } from "@/lib/wallet/env";
import { patchCardExtra } from "@/lib/wallet/cardExtra";
import { fetchRootKeys, verifyCallback } from "@/lib/wallet/googleCallback";
import { walletLog } from "@/lib/wallet/webservice";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/google/callback — Google tells us a customer saved ("save") or deleted ("del") the pass.
 * The body is verified against Google's root signing keys for our issuer id; a replayed nonce is ignored.
 * This is the only proof that the pass really is in Google Wallet (opening the save link is just intent).
 */
export async function POST(req: Request) {
  const cfg = googleConfig();
  if (!cfg) return NextResponse.json({ error: "Google Wallet غير مفعّل" }, { status: 404 });
  const body = await req.json().catch(() => null);
  // shape problems are answered before any network call (an empty root-key list fails only on the signature step)
  const shape = verifyCallback(body, cfg.issuerId, []);
  if (!shape.ok && shape.status === 400) return NextResponse.json({ error: shape.error }, { status: 400 });
  let keys;
  try {
    keys = await fetchRootKeys(cfg.keysUrl);
  } catch (e) {
    console.error("[wallet:google:callback] root keys unavailable:", e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: "root keys unavailable" }, { status: 503 });
  }
  const v = verifyCallback(body, cfg.issuerId, keys);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: v.status });
  const ev = v.event;
  const ccId = ev.objectId.slice(cfg.issuerId.length + 1);
  const cc = await db.customerCard.findUnique({ where: { id: ccId }, include: { card: { select: { merchantId: true } } } });
  if (!cc) return NextResponse.json({ error: "unknown object" }, { status: 404 });
  const nonceTag = `nonce=${ev.nonce}`;
  const seen = await db.walletSyncLog.findFirst({ where: { customerCardId: cc.id, provider: "google", action: `callback:${ev.eventType}`, detail: { contains: nonceTag } }, select: { id: true } });
  if (seen) return NextResponse.json({ ok: true, replay: true });

  // guarded write (version check + retry): the scanner may be writing this row's `extra` at the same moment
  const r = await patchCardExtra(cc.id, (extra, row) => {
    if (ev.eventType === "save") {
      extra.googleSavedAt = new Date().toISOString();
      // the durable evidence of a Google save (round 35, L9): read by walletState() whatever installedVia says later
      extra.googleConfirmedAt = extra.googleSavedAt;
      delete extra.googleRemovedAt;
      // the one-word summary: «apple» (a registered iPhone) outranks «google»; the confirmation key above carries the
      // Google evidence for walletState() and googleTracked() either way (round 35, M4 / L9)
      return row.installedVia !== "google" && row.installedVia !== "apple" ? { installedVia: "google", installedAt: row.installedAt ?? new Date(), status: row.status === "removed" ? row.status : "active" } : undefined;
    }
    // deleted from Google Wallet: stop syncing the object; the install word is settled below from what is left
    delete extra.googleSavedAt;
    delete extra.googleConfirmedAt;
    extra.googleRemovedAt = new Date().toISOString();
    // the word «google» is itself read as evidence (saves recorded before round 35): drop it here, or reconcile below
    // keeps it and the card stays «في Google Wallet ✓» with no notification bar for ever (review 2026-12-21C, WALLETPROTO-1)
    return row.installedVia === "google" ? { installedVia: "" } : undefined;
  });
  if (!r) return NextResponse.json({ error: "unknown object" }, { status: 404 });
  // the one-word summary follows the evidence that is left: a registered iPhone keeps «apple», a web card keeps «pwa»,
  // a card only Google held goes to «» (round 35, M4)
  await reconcileInstalledVia(cc.id);
  await walletLog(cc.id, "google", `callback:${ev.eventType}`, true, 200, `${ev.objectId} count=${ev.count ?? 1} ${nonceTag}`);
  return NextResponse.json({ ok: true });
}
