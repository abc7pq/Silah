// Wallet credentials from the environment. Server-only by use (never import from a client component).
//
// Apple Wallet needs a Pass Type ID certificate issued by Apple to a paid developer account, its private key and
// Apple's WWDR intermediate certificate. Google Wallet needs an issuer account (Google Pay & Wallet Console) and a
// service-account key with access to it. Nothing here can be faked: iPhones verify the signature chain up to Apple's
// root, and Google verifies the JWT against the service account. See docs/WALLETS.md for the setup steps.
import { existsSync, readFileSync, statSync } from "fs";
import forge from "node-forge";

/** A secret from env: raw PEM / JSON text, "\n"-escaped text, base64 of it, or a path to a file holding it. */
export function readSecret(v: string | undefined): string {
  const s = (v ?? "").trim();
  if (!s) return "";
  if (s.length < 1024 && !s.includes("\n") && !s.startsWith("-----") && !s.startsWith("{") && existsSync(s)) return readFileSync(s, "utf8");
  // a one-line PEM with "\n" escapes (JSON keeps its escapes: JSON.parse decodes them)
  if (s.startsWith("-----") && s.includes("\\n")) return s.replace(/\\n/g, "\n");
  if (!s.startsWith("-----") && !s.startsWith("{") && /^[A-Za-z0-9+/=\s]+$/.test(s)) {
    try {
      const d = Buffer.from(s, "base64").toString("utf8");
      if (d.startsWith("-----") || d.trim().startsWith("{")) return d;
    } catch {}
  }
  return s;
}

export const APPLE_ENV = ["APPLE_PASS_TYPE_ID", "APPLE_TEAM_ID", "APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"] as const;
export const GOOGLE_ENV = ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SERVICE_ACCOUNT"] as const;

export type AppleConfig = {
  passTypeId: string;
  teamId: string;
  certPem: string;
  keyPem: string;
  keyPassword: string;
  wwdrPem: string;
  /** APNs host (override only for tests). */
  apnsHost: string;
  apnsPort: number;
  /** Extra CA for the APNs connection (tests only). */
  apnsCa: string;
};

export type GoogleConfig = {
  issuerId: string;
  clientEmail: string;
  privateKey: string;
  apiBase: string;
  tokenUrl: string;
  /** Google root signing keys for save/delete callbacks (override for tests). */
  keysUrl: string;
};

/* Parsed config is memoised per "environment signature": the watched variables' values plus the mtime of every file
 * they point at. `next dev` reloads .env.local when it changes and `wallet:install` rewrites the files under ./certs, so
 * a fresh signature (checked at most every 2 s) drops the old parse instead of serving stale credentials until a
 * restart. One Map on globalThis: HMR copies and route bundles share it. */
const WATCHED = [...APPLE_ENV, "APPLE_PASS_KEY_PASSWORD", "WALLET_APNS_HOST", "WALLET_APNS_PORT", "WALLET_APNS_CA", ...GOOGLE_ENV, "WALLET_GOOGLE_API", "WALLET_GOOGLE_TOKEN_URL", "WALLET_GOOGLE_KEYS_URL"];
const SIG_EVERY_MS = 2000;
type EnvStore = { sig: string; at: number; values: Map<string, unknown> };
const g = globalThis as unknown as { __silahWalletEnv?: EnvStore };

/** mtime of a file-path value (the same test readSecret uses), "" for inline secrets or missing files. */
function fileStamp(v: string | undefined): string {
  const s = (v ?? "").trim();
  if (!s || s.length >= 1024 || s.includes("\n") || s.startsWith("-----") || s.startsWith("{")) return "";
  try {
    return String(statSync(s).mtimeMs);
  } catch {
    return "";
  }
}
const envSig = () => WATCHED.map((k) => `${process.env[k] ?? ""}#${fileStamp(process.env[k])}`).join("|");

function store(): Map<string, unknown> {
  const c = g.__silahWalletEnv;
  const now = Date.now();
  if (c && now - c.at < SIG_EVERY_MS) return c.values;
  const sig = envSig();
  if (c && c.sig === sig) {
    c.at = now;
    return c.values;
  }
  g.__silahWalletEnv = { sig, at: now, values: new Map() };
  return g.__silahWalletEnv.values;
}
function memo<T>(key: string, make: () => T): T {
  const m = store();
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}
/** Tests set env at runtime (inside the 2 s window); drop the memoised parse now. */
export function resetWalletEnv() {
  delete g.__silahWalletEnv;
}

export function appleConfig(): AppleConfig | null {
  return memo("apple", () => {
    const passTypeId = (process.env.APPLE_PASS_TYPE_ID ?? "").trim();
    const teamId = (process.env.APPLE_TEAM_ID ?? "").trim();
    const certPem = readSecret(process.env.APPLE_PASS_CERT);
    const keyPem = readSecret(process.env.APPLE_PASS_KEY);
    const wwdrPem = readSecret(process.env.APPLE_WWDR_CERT);
    if (!passTypeId || !teamId || !certPem || !keyPem || !wwdrPem) return null;
    return {
      passTypeId,
      teamId,
      certPem,
      keyPem,
      keyPassword: process.env.APPLE_PASS_KEY_PASSWORD ?? "",
      wwdrPem,
      apnsHost: (process.env.WALLET_APNS_HOST ?? "api.push.apple.com").trim(),
      apnsPort: Number(process.env.WALLET_APNS_PORT) || 443,
      apnsCa: readSecret(process.env.WALLET_APNS_CA),
    };
  });
}

export function googleConfig(): GoogleConfig | null {
  return memo("google", () => {
    const issuerId = (process.env.GOOGLE_WALLET_ISSUER_ID ?? "").trim();
    const raw = readSecret(process.env.GOOGLE_WALLET_SERVICE_ACCOUNT);
    if (!issuerId || !raw) return null;
    try {
      const j = JSON.parse(raw) as { client_email?: string; private_key?: string };
      if (!j.client_email || !j.private_key) return null;
      return {
        issuerId,
        clientEmail: j.client_email,
        privateKey: j.private_key.replace(/\\n/g, "\n"),
        apiBase: (process.env.WALLET_GOOGLE_API ?? "https://walletobjects.googleapis.com/walletobjects/v1").replace(/\/+$/, ""),
        tokenUrl: process.env.WALLET_GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
        keysUrl: process.env.WALLET_GOOGLE_KEYS_URL ?? "https://pay.google.com/gp/m/issuer/keys",
      };
    } catch {
      return null;
    }
  });
}

export type AppleStatus = {
  ready: boolean;
  missing: string[];
  passTypeId: string;
  teamId: string;
  /** Certificate facts for the dashboard (only when the PEMs parse). */
  cert?: { subject: string; issuer: string; notAfter: Date; expired: boolean; uid: string; mismatch: string[] };
  /** The chain was not issued by Apple (self-signed dev chain): the full flow runs locally, real iPhones reject the pass. */
  devChain: boolean;
  error?: string;
};

export function appleStatus(): AppleStatus {
  const missing = APPLE_ENV.filter((k) => !(process.env[k] ?? "").trim());
  const c = appleConfig();
  const base = { passTypeId: (process.env.APPLE_PASS_TYPE_ID ?? "").trim(), teamId: (process.env.APPLE_TEAM_ID ?? "").trim() };
  if (!c) return { ready: false, missing: missing.length ? missing : ["APPLE_PASS_CERT / APPLE_PASS_KEY / APPLE_WWDR_CERT (تعذّرت قراءتها)"], devChain: false, ...base };
  try {
    const cert = forge.pki.certificateFromPem(c.certPem);
    const attr = (a: forge.pki.Certificate["subject"], name: string) => String(a.getField(name)?.value ?? "");
    const subject = attr(cert.subject, "CN");
    const issuer = `${attr(cert.issuer, "CN")} (${attr(cert.issuer, "O")})`;
    const uid = String(cert.subject.getField({ name: "userId" } as never)?.value ?? cert.subject.attributes.find((x) => x.shortName === "UID" || x.name === "userId" || x.type === "0.9.2342.19200300.100.1.1")?.value ?? "");
    const ou = attr(cert.subject, "OU");
    const mismatch: string[] = [];
    if (uid && uid !== c.passTypeId) mismatch.push(`الشهادة صادرة لـ ${uid} وليس ${c.passTypeId}`);
    if (ou && ou !== c.teamId) mismatch.push(`فريق الشهادة ${ou} يختلف عن APPLE_TEAM_ID (${c.teamId})`);
    // the private key must belong to the certificate
    const key = loadPrivateKey(c.keyPem, c.keyPassword);
    const pub = cert.publicKey as forge.pki.rsa.PublicKey;
    if (key.n.toString(16) !== pub.n.toString(16)) mismatch.push("المفتاح الخاص لا يطابق الشهادة");
    const expired = cert.validity.notAfter < new Date();
    // Apple's WWDR intermediate is issued to "Apple Inc."; anything else is a self-signed dev chain
    const devChain = !/^apple inc\.?$/i.test(attr(cert.issuer, "O").trim());
    return { ready: !expired && mismatch.length === 0, missing: [], devChain, cert: { subject, issuer, notAfter: cert.validity.notAfter, expired, uid, mismatch }, ...base };
  } catch (e) {
    return { ready: false, missing: [], devChain: false, error: `تعذّرت قراءة الشهادة أو المفتاح الخاص. تأكد من نسخ ملفات PEM كاملة ومن كلمة مرور المفتاح. (التفاصيل التقنية: ${e instanceof Error ? e.message : String(e)})`, ...base };
  }
}

export type GoogleStatus = { ready: boolean; missing: string[]; issuerId: string; clientEmail?: string; devKey: boolean; error?: string };

export function googleStatus(): GoogleStatus {
  const missing = GOOGLE_ENV.filter((k) => !(process.env[k] ?? "").trim());
  const c = googleConfig();
  const issuerId = (process.env.GOOGLE_WALLET_ISSUER_ID ?? "").trim();
  if (!c) return { ready: false, missing: missing.length ? missing : ["GOOGLE_WALLET_SERVICE_ACCOUNT (ملف JSON غير صالح: يحتاج client_email و private_key)"], issuerId, devKey: false };
  try {
    forge.pki.privateKeyFromPem(c.privateKey);
  } catch (e) {
    return { ready: false, missing: [], issuerId, clientEmail: c.clientEmail, devKey: false, error: `المفتاح الخاص في ملف حساب الخدمة غير صالح. نزّل ملف JSON جديدًا من Google Cloud. (التفاصيل التقنية: ${e instanceof Error ? e.message : String(e)})` };
  }
  // a service account not on *.iam.gserviceaccount.com cannot be a real Google key (dev placeholder)
  const devKey = !/\.iam\.gserviceaccount\.com$/.test(c.clientEmail);
  return { ready: true, missing: [], issuerId, clientEmail: c.clientEmail, devKey };
}

export function loadPrivateKey(pem: string, password: string): forge.pki.rsa.PrivateKey {
  if (/ENCRYPTED/.test(pem)) {
    const k = forge.pki.decryptRsaPrivateKey(pem, password);
    if (!k) throw new Error("تعذّر فك تشفير المفتاح الخاص (كلمة المرور خاطئة؟)");
    return k;
  }
  return forge.pki.privateKeyFromPem(pem);
}

/** Public origin for links inside passes; Apple and Google both require https in production. */
export function walletOriginProblem(origin: string): string | null {
  if (!/^https:\/\//.test(origin)) return `الرابط العام ${origin} ليس https: Apple يرفض webServiceURL غير آمن، وGoogle لا يحمّل الصور إلا عبر https. اضبط NEXT_PUBLIC_APP_URL على رابط https عام.`;
  if (/localhost|127\.0\.0\.1/.test(origin)) return "الرابط العام محلي (localhost): الهواتف لن تصل إليه.";
  return null;
}

/** Readiness (credentials present AND valid), memoised with the config (same signature): certificate parsing is not
 * free and this runs on every card page render. */
function walletReady() {
  return memo("ready", () => ({ apple: appleStatus().ready, google: googleStatus().ready }));
}

/** Which wallet buttons a card may show: the credentials are present and valid (a broken certificate no longer shows a
 * button that ends in an error) AND, for Google, the card's own toggle is on. */
export function walletAvailability(cfg: { settings: { googleWalletBtn: boolean } }): { apple: boolean; google: boolean } {
  const r = walletReady();
  return { apple: r.apple, google: r.google && cfg.settings.googleWalletBtn };
}
