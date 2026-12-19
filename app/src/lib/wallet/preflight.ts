// Readiness checklist for the wallet credentials: what is configured, whether the pieces belong together, and
// (live) whether Apple's push gateway and Google's Wallet API actually accept them. One list feeds the CLI
// (`npm run wallet:preflight`), the dashboard page and the install script, so "ready" means the same everywhere.
import http2 from "http2";
import { appleConfig, appleStatus, googleConfig, googleStatus, walletOriginProblem } from "./env";
import { chainOk, isAppleWwdr } from "./credentials";
import { accessToken } from "./google";
import { fetchRootKeys } from "./googleCallback";

export type PreflightState = "ok" | "warn" | "fail" | "skip";
export type PreflightItem = {
  id: string;
  group: "apple" | "google" | "origin";
  /** Arabic label (dashboard). */
  label: string;
  /** English label (terminal). */
  en: string;
  state: PreflightState;
  detail?: string;
  /** What to do about it (Arabic). */
  fix?: string;
};
export type Preflight = { items: PreflightItem[]; ready: { apple: boolean; google: boolean; origin: boolean }; live: boolean; ranAt: string; ms: number };

const item = (group: PreflightItem["group"], id: string, label: string, en: string, state: PreflightState, detail?: string, fix?: string): PreflightItem => ({ group, id, label, en, state, detail, fix });

const APPLE_FIX = "اتبع docs/WALLETS.md: شهادة Pass Type ID من Apple Developer ثم `npm run wallet:install -- --apple-cert pass.cer --apple-key pass-key.pem --wwdr AppleWWDRCAG4.cer`.";
const GOOGLE_FIX = "اتبع docs/WALLETS.md: حساب مُصدر في Google Pay & Wallet Console ومفتاح حساب خدمة ثم `npm run wallet:install -- --google service-account.json --issuer <ID>`.";

/* ---------------- Apple ---------------- */

function appleOffline(): PreflightItem[] {
  const st = appleStatus();
  const out: PreflightItem[] = [];
  if (st.missing.length) return [item("apple", "apple-env", "متغيرات Apple Wallet", "Apple env vars", "fail", `ناقص: ${st.missing.join(", ")}`, APPLE_FIX)];
  if (st.error) return [item("apple", "apple-parse", "قراءة الشهادة والمفتاح", "certificate + key parse", "fail", st.error, APPLE_FIX)];
  out.push(item("apple", "apple-env", "متغيرات Apple Wallet", "Apple env vars", "ok", `${st.passTypeId} · فريق ${st.teamId}`));
  const c = st.cert!;
  out.push(item("apple", "apple-cert", "الشهادة والمفتاح", "certificate + key", c.mismatch.length ? "fail" : "ok", c.mismatch.length ? c.mismatch.join("؛ ") : `${c.subject} — المفتاح الخاص يطابق الشهادة`, c.mismatch.length ? "استخدم الشهادة والمفتاح الناتجَين من نفس طلب التوقيع (CSR)، وتأكد من APPLE_PASS_TYPE_ID وAPPLE_TEAM_ID." : undefined));
  const days = Math.floor((c.notAfter.getTime() - Date.now()) / 864e5);
  out.push(item("apple", "apple-expiry", "صلاحية الشهادة", "certificate validity", c.expired ? "fail" : days < 30 ? "warn" : "ok", c.expired ? `انتهت في ${c.notAfter.toISOString().slice(0, 10)}` : `تنتهي في ${c.notAfter.toISOString().slice(0, 10)} (${days} يومًا)`, c.expired || days < 30 ? "جدّد الشهادة من Apple Developer ثم شغّل wallet:install من جديد." : undefined));
  const cfg = appleConfig()!;
  const chain = chainOk(cfg.certPem, cfg.wwdrPem);
  out.push(item("apple", "apple-chain", "سلسلة الشهادات (WWDR)", "WWDR chain", chain.ok ? "ok" : "fail", chain.ok ? "شهادة WWDR هي التي أصدرت شهادة البطاقة" : chain.reason, chain.ok ? undefined : "نزّل Apple Worldwide Developer Relations G4 من apple.com/certificateauthority وضعه في APPLE_WWDR_CERT."));
  const realApple = isAppleWwdr(cfg.wwdrPem) && !st.devChain;
  out.push(item("apple", "apple-issuer", "شهادة صادرة من Apple", "issued by Apple", realApple ? "ok" : "warn", realApple ? c.issuer : "سلسلة تجريبية ذاتية التوقيع: كل شيء يعمل محليًا، وiPhone الحقيقي يرفض البطاقة.", realApple ? undefined : APPLE_FIX));
  return out;
}

/** Talk to APNs with the pass certificate: a BadDeviceToken answer for a fake token proves the certificate is accepted. */
async function appleLive(timeoutMs: number): Promise<PreflightItem> {
  const apns = (state: PreflightState, detail: string, fix?: string) => item("apple", "apple-apns", "اتصال APNs", "APNs connection", state, detail, fix);
  const cfg = appleConfig();
  if (!cfg) return apns("skip", "لا توجد شهادة");
  const host = cfg.apnsHost.split(":")[0];
  const isIp = /^[\d.]+$|:/.test(host);
  /** A TLS-level refusal means Apple did not accept the client certificate (what the dev chain gets). */
  const tlsFail = (msg: string) => apns("fail", /alert|certificate|handshake|ECONNRESET|socket hang up/i.test(msg) ? `رفضت Apple الاتصال بهذه الشهادة: ${msg}` : msg, /alert|certificate|handshake|ECONNRESET|socket hang up/i.test(msg) ? "متوقع مع الشهادة التجريبية. مع شهادة Pass Type ID حقيقية يُقبل الاتصال؛ إن لم يُقبل فتأكد أنها ليست شهادة من نوع آخر (iOS Distribution مثلا)." : "تأكد أن الخادم يستطيع الوصول إلى api.push.apple.com:443 (جدار ناري / وكيل).");
  return new Promise<PreflightItem>((resolve) => {
    let done = false;
    const finish = (p: PreflightItem) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      try {
        session?.close();
      } catch {}
      resolve(p);
    };
    const t = setTimeout(() => finish(apns("fail", `لم يُجب ${host} خلال ${timeoutMs / 1000} ث`, "تأكد أن الخادم يستطيع الوصول إلى api.push.apple.com:443 (جدار ناري / وكيل).")), timeoutMs);
    let session: http2.ClientHttp2Session | undefined;
    try {
      session = http2.connect(`https://${cfg.apnsHost}:${cfg.apnsPort}`, { cert: cfg.certPem, key: cfg.keyPem, passphrase: cfg.keyPassword || undefined, ca: cfg.apnsCa || undefined, servername: isIp ? undefined : host, rejectUnauthorized: !isIp });
    } catch (e) {
      return finish(tlsFail(e instanceof Error ? e.message : String(e)));
    }
    session.once("error", (e: Error) => finish(tlsFail(e.message)));
    session.once("close", () => finish(tlsFail("the connection closed before Apple answered")));
    session.once("connect", () => {
      const req = session!.request({ ":method": "POST", ":path": `/3/device/${"0".repeat(64)}`, "apns-topic": cfg.passTypeId, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" });
      let status = 0;
      let body = "";
      req.on("response", (h) => (status = Number(h[":status"] ?? 0)));
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        let reason = "";
        try {
          reason = String(JSON.parse(body || "{}").reason ?? "");
        } catch {}
        if (status === 400 && /BadDeviceToken|DeviceTokenNotForTopic|MissingDeviceToken/.test(reason)) finish(apns("ok", `Apple قبلت الشهادة (${status} ${reason} لرمز جهاز وهمي، كما هو متوقع)`));
        else if (status === 403) finish(apns("fail", `${status} ${reason}`, reason === "BadCertificateEnvironment" ? "الشهادة لبيئة أخرى (sandbox/production)." : "الشهادة ليست شهادة Pass Type ID صالحة لهذا المعرّف؛ أعد إنشاءها من Identifiers › Pass Type IDs."));
        else if (status === 400 && reason === "TopicDisallowed") finish(apns("fail", `${status} ${reason}`, "APPLE_PASS_TYPE_ID لا يطابق الشهادة (UID)."));
        else finish(apns(status >= 200 && status < 500 ? "warn" : "fail", `${status || "—"} ${reason}`.trim()));
      });
      req.on("error", (e) => finish(tlsFail(e.message))); // Apple resets the stream when it dislikes the certificate
      req.end("{}");
    });
  });
}

/* ---------------- Google ---------------- */

function googleOffline(): PreflightItem[] {
  const st = googleStatus();
  if (st.missing.length) return [item("google", "google-env", "متغيرات Google Wallet", "Google env vars", "fail", `ناقص: ${st.missing.join(", ")}`, GOOGLE_FIX)];
  if (st.error) return [item("google", "google-key", "مفتاح حساب الخدمة", "service-account key", "fail", st.error, GOOGLE_FIX)];
  const out = [item("google", "google-env", "متغيرات Google Wallet", "Google env vars", "ok", `Issuer ${st.issuerId} · ${st.clientEmail}`)];
  out.push(item("google", "google-issuer-id", "رقم المُصدر", "issuer id", /^\d{10,}$/.test(st.issuerId) ? "ok" : "warn", /^\d{10,}$/.test(st.issuerId) ? "صيغة صحيحة" : "رقم المُصدر عادةً رقم طويل (مثل 3388000000012345678)؛ انسخه من Google Wallet API › Issuer ID في الكونسول."));
  out.push(item("google", "google-key", "مفتاح حساب الخدمة", "service-account key", st.devKey ? "warn" : "ok", st.devKey ? "مفتاح تجريبي (ليس على iam.gserviceaccount.com): Google ترفض روابط الحفظ." : "مفتاح RSA صالح لحساب خدمة Google", st.devKey ? GOOGLE_FIX : undefined));
  return out;
}

async function googleLive(timeoutMs: number): Promise<PreflightItem[]> {
  const cfg = googleConfig();
  if (!cfg) return [item("google", "google-api", "Wallet API", "Wallet API", "skip", "لا يوجد مفتاح")];
  const out: PreflightItem[] = [];
  let token = "";
  try {
    token = await Promise.race([accessToken(cfg), new Promise<string>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs))]);
    out.push(item("google", "google-oauth", "مصادقة حساب الخدمة", "service-account OAuth", "ok", "Google أصدرت رمز وصول لهذا المفتاح"));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    out.push(item("google", "google-oauth", "مصادقة حساب الخدمة", "service-account OAuth", "fail", msg, /invalid_grant|account not found/i.test(msg) ? "المفتاح ليس لحساب خدمة حقيقي أو حُذف؛ أنشئ مفتاح JSON جديدًا من Google Cloud › IAM › Service accounts." : "تأكد من وصول الخادم إلى oauth2.googleapis.com."));
    return out;
  }
  try {
    const r = await fetch(`${cfg.apiBase}/issuer/${encodeURIComponent(cfg.issuerId)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) });
    const j = (await r.json().catch(() => ({}))) as { name?: string; error?: { message?: string } };
    if (r.ok) out.push(item("google", "google-issuer", "صلاحية المُصدر", "issuer access", "ok", `حساب الخدمة يرى المُصدر «${j.name ?? cfg.issuerId}»`));
    else if (r.status === 403) out.push(item("google", "google-issuer", "صلاحية المُصدر", "issuer access", "fail", `403 ${j.error?.message ?? ""}`.trim(), "في Google Pay & Wallet Console › Users أضف بريد حساب الخدمة بدور Developer، وتأكد من تفعيل Google Wallet API في مشروع Google Cloud."));
    else if (r.status === 404) out.push(item("google", "google-issuer", "صلاحية المُصدر", "issuer access", "fail", `404 ${j.error?.message ?? ""}`.trim(), "رقم المُصدر غير صحيح؛ انسخه من Google Wallet API › Issuer ID."));
    else out.push(item("google", "google-issuer", "صلاحية المُصدر", "issuer access", "fail", `${r.status} ${j.error?.message ?? ""}`.trim()));
  } catch (e) {
    out.push(item("google", "google-issuer", "صلاحية المُصدر", "issuer access", "fail", e instanceof Error ? e.message : String(e)));
  }
  try {
    const keys = await fetchRootKeys(cfg.keysUrl);
    out.push(item("google", "google-callback-keys", "مفاتيح استدعاء الحفظ/الحذف", "callback root keys", keys.length ? "ok" : "warn", `${keys.length} مفتاح جذر من Google`));
  } catch (e) {
    out.push(item("google", "google-callback-keys", "مفاتيح استدعاء الحفظ/الحذف", "callback root keys", "warn", e instanceof Error ? e.message : String(e), "استدعاءات الحفظ/الحذف ستُرفض (503) حتى يصل الخادم إلى pay.google.com."));
  }
  return out;
}

/* ---------------- Origin ---------------- */

const ORIGIN_FIX = "اضبط NEXT_PUBLIC_APP_URL على الرابط العام https للمنصة (Apple وGoogle يتطلبانه) وأعد تشغيل الخادم.";
const ORIGIN_UNSET = "لم يُضبط NEXT_PUBLIC_APP_URL";

/**
 * The configured public origin (NEXT_PUBLIC_APP_URL), "" when unset. Read at call time (the CLI loads .env after its
 * imports). The request's Host is never used: it is client-controlled, and a probe of it from the server would be a
 * server-side request to an address the caller chose.
 */
function configuredOrigin(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
}

function originOffline(origin: string): PreflightItem {
  if (!origin) return item("origin", "origin-https", "الرابط العام https", "public https origin", "fail", ORIGIN_UNSET, ORIGIN_FIX);
  const p = walletOriginProblem(origin);
  return item("origin", "origin-https", "الرابط العام https", "public https origin", p ? "fail" : "ok", p ?? origin, p ? ORIGIN_FIX : undefined);
}

/** The public origin answers with this app (the callback route exists → 405 for GET). */
async function originLive(origin: string, timeoutMs: number): Promise<PreflightItem> {
  if (!origin) return item("origin", "origin-reach", "الوصول إلى الرابط العام", "public origin reachable", "skip", ORIGIN_UNSET);
  if (walletOriginProblem(origin)) return item("origin", "origin-reach", "الوصول إلى الرابط العام", "public origin reachable", "skip", "يُفحص بعد ضبط رابط https");
  try {
    const r = await fetch(`${origin}/api/wallet/google/callback`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    const ours = r.status === 405 || r.status === 404;
    return item("origin", "origin-reach", "الوصول إلى الرابط العام", "public origin reachable", ours ? "ok" : "warn", ours ? `${origin} يجيب من هذه المنصة` : `${origin} أجاب بـ ${r.status}؛ تأكد أن النطاق يشير إلى هذا الخادم.`);
  } catch (e) {
    return item("origin", "origin-reach", "الوصول إلى الرابط العام", "public origin reachable", "fail", e instanceof Error ? e.message : String(e), "النطاق لا يصل إلى الخادم من هنا (DNS / شهادة TLS / جدار ناري).");
  }
}

/* ---------------- all ---------------- */

/**
 * `origin`: the CLI passes the configured public origin it read from .env; the route passes none and the value of
 * NEXT_PUBLIC_APP_URL is used. Unset → the origin items say so (never a request Host).
 */
export async function walletPreflight(opts: { origin?: string; live?: boolean; timeoutMs?: number }): Promise<Preflight> {
  const t0 = Date.now();
  const timeoutMs = opts.timeoutMs ?? 8000;
  const origin = (opts.origin ?? configuredOrigin()).trim().replace(/\/+$/, "");
  const items: PreflightItem[] = [...appleOffline(), ...googleOffline(), originOffline(origin)];
  if (opts.live) {
    const [a, g, o] = await Promise.all([appleLive(timeoutMs), googleLive(timeoutMs), originLive(origin, timeoutMs)]);
    items.push(a, ...g, o);
  }
  // readiness for real phones: no fail or warn in the group (dev credentials are warn)
  const ready = (grp: PreflightItem["group"]) => items.filter((i) => i.group === grp && i.state !== "skip").every((i) => i.state === "ok");
  return { items, ready: { apple: ready("apple"), google: ready("google"), origin: ready("origin") }, live: !!opts.live, ranAt: new Date().toISOString(), ms: Date.now() - t0 };
}

/**
 * WALLET_ADMIN_EMAILS (comma-separated, case-insensitive): the merchant accounts allowed to see the credential details
 * in the dashboard checklist (certificate subject / issuer / expiry, issuer id, service-account e-mail, missing env var
 * names). The credentials belong to the platform, not to a merchant; every other account gets the states only.
 * The account's e-mail must be confirmed (round 26): otherwise whoever signed up first with a listed address, without
 * owning it, would see the details.
 */
export function isWalletAdmin(m: { email?: string | null; emailVerifiedAt?: Date | null } | null | undefined): boolean {
  const e = (m?.email ?? "").trim().toLowerCase();
  if (!e || !m?.emailVerifiedAt) return false;
  return (process.env.WALLET_ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(e);
}

/** The checklist without its details: per-item state + Arabic label, the readiness flags, and `restricted: true`. */
export function redactPreflight(p: Preflight): Preflight & { restricted: true } {
  return { ...p, items: p.items.map(({ id, group, label, en, state }) => ({ id, group, label, en, state })), restricted: true };
}

/** Plain-text rendering for the terminal. */
export function formatPreflight(p: Preflight): string {
  const mark: Record<PreflightState, string> = { ok: "✓", warn: "!", fail: "✗", skip: "-" };
  const lines = p.items.map((i) => `${mark[i.state]} [${i.group}] ${i.en}${i.detail ? ` — ${i.detail}` : ""}${i.fix && i.state !== "ok" ? `\n    → ${i.fix}` : ""}`);
  lines.push("", `apple: ${p.ready.apple ? "READY" : "not ready"} · google: ${p.ready.google ? "READY" : "not ready"} · origin: ${p.ready.origin ? "ok" : "not ready"}${p.live ? "" : " (offline checks only; add --live)"} · ${p.ms} ms`);
  return lines.join("\n");
}

