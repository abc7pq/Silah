// Apple Wallet update pushes: an empty APNs notification to every iPhone that registered this pass makes Wallet
// call our web service (GET passes/...) and fetch the new .pkpass. HTTP/2 to api.push.apple.com, authenticated
// with the Pass Type ID certificate as the TLS client certificate (no separate APNs key needed for passes).
//
// One HTTP/2 session is kept open and shared by every push (Apple asks providers to keep connections open and
// throttles connection churn; a fan-out over a card's holders would otherwise open one TLS handshake per customer).
// The session is dropped on error / GOAWAY / close, after 60 s without a push, or when the credentials change.
import { createHash } from "crypto";
import { reconcileInstalledVia } from "./state";
import http2 from "http2";
import { db } from "@/lib/db";
import { appleConfig, type AppleConfig } from "./env";

export type ApnsResult = { sent: number; failed: number; removed: number; statuses: { token: string; status: number; reason?: string }[]; error?: string };

/** A pass update is still worth delivering when the phone comes back online within a day; 0 would drop it at once. */
const EXPIRATION_S = 24 * 3600;
const IDLE_MS = 60_000;
const CONNECT_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 10_000;

type Pooled = { session: http2.ClientHttp2Session; sig: string; idle?: NodeJS.Timeout };
const g = globalThis as unknown as { __silahApns?: Pooled };

const sigOf = (cfg: AppleConfig) => createHash("sha1").update([cfg.apnsHost, cfg.apnsPort, cfg.certPem, cfg.keyPem, cfg.keyPassword, cfg.apnsCa].join("|")).digest("hex");

function drop(p: Pooled) {
  if (g.__silahApns === p) delete g.__silahApns;
  clearTimeout(p.idle);
  try {
    p.session.close();
  } catch {}
}

function touch(p: Pooled) {
  clearTimeout(p.idle);
  p.idle = setTimeout(() => drop(p), IDLE_MS);
  p.idle.unref?.();
}

function connect(cfg: AppleConfig): Promise<http2.ClientHttp2Session> {
  return new Promise((resolve, reject) => {
    const host = cfg.apnsHost.split(":")[0];
    const isIp = /^[\d.]+$|:/.test(host); // SNI must be a host name (tests point at 127.0.0.1)
    const s = http2.connect(`https://${cfg.apnsHost}:${cfg.apnsPort}`, { cert: cfg.certPem, key: cfg.keyPem, passphrase: cfg.keyPassword || undefined, ca: cfg.apnsCa || undefined, servername: isIp ? undefined : host, rejectUnauthorized: !isIp });
    const t = setTimeout(() => {
      s.destroy();
      reject(new Error("APNs connect timeout"));
    }, CONNECT_TIMEOUT_MS);
    s.once("connect", () => {
      clearTimeout(t);
      resolve(s);
    });
    s.once("error", (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

/** The shared session for these credentials (opened on demand). */
async function session(cfg: AppleConfig): Promise<http2.ClientHttp2Session> {
  const sig = sigOf(cfg);
  const cur = g.__silahApns;
  if (cur && cur.sig === sig && !cur.session.closed && !cur.session.destroyed) {
    touch(cur);
    return cur.session;
  }
  if (cur) drop(cur);
  const s = await connect(cfg);
  const p: Pooled = { session: s, sig };
  s.on("error", () => drop(p));
  s.on("close", () => drop(p));
  s.on("goaway", () => drop(p));
  g.__silahApns = p;
  touch(p);
  return s;
}

/** Close the shared session now (tests, shutdown). */
export function closeApnsSession() {
  if (g.__silahApns) drop(g.__silahApns);
}

/** Whether a session is open right now (tests). */
export const apnsSessionOpen = () => !!g.__silahApns && !g.__silahApns.session.closed && !g.__silahApns.session.destroyed;

function pushOne(s: http2.ClientHttp2Session, cfg: AppleConfig, token: string, collapseId: string): Promise<{ status: number; reason?: string }> {
  return new Promise((resolve) => {
    let req: http2.ClientHttp2Stream;
    try {
      req = s.request({
        ":method": "POST",
        ":path": `/3/device/${token}`,
        "apns-topic": cfg.passTypeId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + EXPIRATION_S),
        // several updates of one pass before the phone wakes collapse into one notification
        "apns-collapse-id": collapseId.slice(0, 64),
        "content-type": "application/json",
      });
    } catch (e) {
      return resolve({ status: 0, reason: e instanceof Error ? e.message : String(e) });
    }
    let status = 0;
    let body = "";
    let done = false;
    const finish = (r: { status: number; reason?: string }) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      resolve(r);
    };
    const t = setTimeout(() => {
      req.close();
      finish({ status: 0, reason: "timeout" });
    }, REQUEST_TIMEOUT_MS);
    req.on("response", (h) => {
      status = Number(h[":status"] ?? 0);
    });
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      let reason: string | undefined;
      try {
        reason = JSON.parse(body || "{}").reason;
      } catch {}
      finish({ status, reason });
    });
    req.on("error", (e) => finish({ status: 0, reason: e.message }));
    req.end("{}");
  });
}

/** Push a pass-update notification to these device tokens (no registration rows: used for voided passes whose rows are
 *  gone). Best effort; returns how many APNs accepted. */
export async function pushAppleTokens(tokens: string[], collapseId: string): Promise<number> {
  const cfg = appleConfig();
  if (!cfg || !tokens.length) return 0;
  let sent = 0;
  for (const token of [...new Set(tokens)]) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let s: http2.ClientHttp2Session;
      try {
        s = await session(cfg);
      } catch {
        return sent;
      }
      const r = await pushOne(s, cfg, token, collapseId);
      if (r.status === 200) sent++;
      if (r.status !== 0 || r.reason === "timeout") break;
      closeApnsSession();
    }
  }
  return sent;
}

/** Notify every registered device of a customer card that the pass changed. */
export async function pushAppleUpdates(customerCardId: string): Promise<ApnsResult> {
  const cfg = appleConfig();
  const res: ApnsResult = { sent: 0, failed: 0, removed: 0, statuses: [] };
  if (!cfg) return { ...res, error: "Apple Wallet غير مفعّل" };
  const regs = await db.appleDeviceRegistration.findMany({ where: { customerCardId, passTypeId: cfg.passTypeId } });
  if (!regs.length) return res;
  const tokens = [...new Set(regs.map((r) => r.pushToken))];
  for (const token of tokens) {
    let r: { status: number; reason?: string } = { status: 0 };
    // a pooled session may have died since the last push: one transparent retry on a fresh session
    for (let attempt = 0; attempt < 2; attempt++) {
      let s: http2.ClientHttp2Session;
      try {
        s = await session(cfg);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return { ...res, failed: tokens.length - res.sent, error: msg };
      }
      r = await pushOne(s, cfg, token, customerCardId);
      if (r.status !== 0 || r.reason === "timeout") break;
      closeApnsSession();
    }
    res.statuses.push({ token: token.slice(0, 8) + "…", status: r.status, reason: r.reason });
    if (r.status === 200) res.sent++;
    else res.failed++;
    // the device no longer has the pass (or the token is dead): forget it
    if (r.status === 410 || r.reason === "BadDeviceToken" || r.reason === "Unregistered") {
      const d = await db.appleDeviceRegistration.deleteMany({ where: { customerCardId, pushToken: token } });
      res.removed += d.count;
    } else if (r.status === 200) await db.appleDeviceRegistration.updateMany({ where: { customerCardId, pushToken: token }, data: { lastPushAt: new Date() } });
  }
  // dead tokens forgotten: if none is left the card is no longer «في Apple Wallet» (round 35, M4)
  if (res.removed > 0) await reconcileInstalledVia(customerCardId).catch(() => null);
  return res;
}
