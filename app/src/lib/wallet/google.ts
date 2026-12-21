// Google Wallet: loyalty class per card, loyalty object per customer card, "Save to Google Wallet" links (signed
// JWT) and updates through the Wallet Objects REST API with a service-account access token.
import { createSign } from "crypto";
import { configFromRow, type CardState } from "@/lib/cardModel";
import { googleConfig, type GoogleConfig } from "./env";
import { parseExtra, patchCardExtra } from "./cardExtra";
import { designVersion, passContent, type LocationRow, type PassContent, type PassRow } from "./content";
import { loadStampLife } from "@/components/customer/server";

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** RS256 JWT signed with the service-account key. */
export function signJwt(payload: Record<string, unknown>, cfg: GoogleConfig) {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: undefined }));
  const body = b64url(JSON.stringify(payload));
  const sig = createSign("RSA-SHA256").update(`${header}.${body}`).sign(cfg.privateKey, "base64url");
  return `${header}.${body}.${sig}`;
}

const idPart = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");
export const classIdFor = (cfg: GoogleConfig, cardId: string) => `${cfg.issuerId}.${idPart(cardId)}`;
export const objectIdFor = (cfg: GoogleConfig, ccId: string) => `${cfg.issuerId}.${idPart(ccId)}`;

const loc = (lang: string, value: string) => ({ defaultValue: { language: lang, value } });

/** LoyaltyClass: one per card (program). Images are public URLs on our origin (Google fetches them). */
export function loyaltyClass(row: Pick<PassRow, "card">, c: PassContent, cfg: GoogleConfig, origin: string) {
  const v = designVersion(row);
  const cls: Record<string, unknown> = {
    id: classIdFor(cfg, row.card.id),
    issuerName: c.brand.slice(0, 60),
    programName: c.cardName.slice(0, 60),
    programLogo: { sourceUri: { uri: `${origin}/api/wallet/img/${row.card.id}/logo.png?v=${v}` }, contentDescription: loc(c.lang, c.brand) },
    hexBackgroundColor: c.colors.bg,
    reviewStatus: "UNDER_REVIEW",
    countryCode: "SA",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    viewUnlockRequirement: "UNLOCK_NOT_REQUIRED",
    homepageUri: { uri: `${origin}/join/${row.card.slug}`, description: c.brand },
  };
  // Google only accepts an https callback; with it, every save/delete of the pass reaches /api/wallet/google/callback
  if (origin.startsWith("https://")) cls.callbackOptions = { url: `${origin}/api/wallet/google/callback` };
  const text = c.back.filter((b) => b.key !== "serial").map((b) => ({ id: b.key, header: b.label.slice(0, 50), body: b.value.slice(0, 500) }));
  if (text.length) cls.textModulesData = text;
  if (c.links.length) cls.linksModuleData = { uris: c.links.map((l, i) => ({ id: `l${i}`, uri: l.href, description: l.label })) };
  // location relevance like Apple's `locations`: the card's branches (already capped by plan and to 10, stable order).
  // Always sent, even empty: the PATCH upsert leaves an omitted field unchanged, so a removed branch must be cleared.
  cls.merchantLocations = c.locations.slice(0, 10).map((l) => ({ latitude: l.lat, longitude: l.lng }));
  return cls;
}

/** LoyaltyObject: one per customer card. The live strip (stamps) is an image module refreshed by cache-busting. */
export function loyaltyObject(row: PassRow, c: PassContent, cfg: GoogleConfig, origin: string, version: string) {
  const obj: Record<string, unknown> = {
    id: objectIdFor(cfg, row.id),
    classId: classIdFor(cfg, row.card.id),
    state: c.removed ? "INACTIVE" : c.voided ? "EXPIRED" : "ACTIVE",
    // «Member ID» on the pass = the scan code under the barcode, never the serial (the bearer key; review 2026-12-21, PH-2)
    accountId: c.barcode.altText || c.serial,
    accountName: c.holder.slice(0, 60),
    // Front: the builder's two fields as the two point rows, the strip (live stamps) as the hero image; the header value
    // and holder/validity go to the details text modules.
    loyaltyPoints: { label: (c.fields[0] ?? c.header).label.slice(0, 30), balance: { string: (c.fields[0] ?? c.header).value.slice(0, 30) } },
    heroImage: { sourceUri: { uri: `${origin}/api/wallet/img/${row.card.id}/strip.png?serial=${encodeURIComponent(c.serial)}&v=${version}` }, contentDescription: loc(c.lang, c.cardName) },
    textModulesData: [...(c.fields[0] ? [c.header] : []), ...c.aux].map((f) => ({ id: f.key, header: f.label.slice(0, 50), body: f.value.slice(0, 200) })),
    linksModuleData: { uris: [{ id: "open", uri: `${origin}/app/${c.serial}`, description: c.lang === "en" ? "Open the card" : "فتح البطاقة" }] },
  };
  if (c.fields[1]) obj.secondaryLoyaltyPoints = { label: c.fields[1].label.slice(0, 30), balance: { string: c.fields[1].value.slice(0, 30) } };
  if (c.barcode.format !== "none") obj.barcode = { type: c.barcode.format === "pdf417" ? "PDF_417" : c.barcode.format === "code128" ? "CODE_128" : "QR_CODE", value: c.barcode.message, alternateText: c.barcode.altText };
  // Always sent: a PATCH leaves an omitted field unchanged, and an empty object does not clear it either, so an
  // object that once had an end date (a membership later renewed to «بلا انتهاء», a card switched to no expiry) kept
  // showing it. `null` clears it (verified on a live object on 2026-12-21, R35-4 / W2).
  obj.validTimeInterval = c.expiresAt ? { end: { date: c.expiresAt.toISOString() } } : null;
  // No `messages` here: a PATCH replaces the whole array, which wiped every message added with addMessage() and then
  // showed the latest one twice (once from the PATCH, once from addMessage). Messages reach the object only through
  // addMessage() (walletSync with `message`), where Google keeps the history itself.
  return obj;
}

/** Build class + object for a customer card from the DB row (locations → the class's merchantLocations). */
export async function googleModels(cc: PassRow & { walletUpdatedAt: Date }, origin: string, locations: LocationRow[] = []) {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google Wallet غير مفعّل");
  const cardCfg = configFromRow(cc.card);
  const state: CardState = { ...cc, stampLife: await loadStampLife(cc, cardCfg) };
  const content = passContent(cc, { cfg: cardCfg, state, locations });
  const version = `${designVersion(cc)}-${cc.walletUpdatedAt.getTime().toString(36)}`;
  return { cfg, content, cls: loyaltyClass(cc, content, cfg, origin), obj: loyaltyObject(cc, content, cfg, origin, version) };
}

/**
 * "Save to Google Wallet" link. With `full`, the class and object travel inside the JWT (no API call needed first);
 * otherwise only the object id is referenced (shorter link; use after upsertObject succeeded).
 */
export function saveLink(cfg: GoogleConfig, origin: string, models: { cls: Record<string, unknown>; obj: Record<string, unknown> }, full: boolean) {
  const payload = full ? { loyaltyClasses: [models.cls], loyaltyObjects: [models.obj] } : { loyaltyObjects: [{ id: models.obj.id, classId: models.obj.classId }] };
  const jwt = signJwt({ iss: cfg.clientEmail, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000), origins: [origin], payload }, cfg);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/* ---------------- REST API (service-account OAuth) ---------------- */
const g = globalThis as unknown as { __silahGoogleToken?: { token: string; exp: number; key: string } };

export async function accessToken(cfg: GoogleConfig): Promise<string> {
  const key = cfg.clientEmail + cfg.tokenUrl;
  const t = g.__silahGoogleToken;
  if (t && t.key === key && t.exp > Date.now() + 60_000) return t.token;
  const iat = Math.floor(Date.now() / 1000);
  const assertion = signJwt({ iss: cfg.clientEmail, scope: "https://www.googleapis.com/auth/wallet_object.issuer", aud: cfg.tokenUrl, iat, exp: iat + 3600 }, cfg);
  const r = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new Error(`Google OAuth ${r.status}: ${j.error_description || j.error || "no token"}`);
  g.__silahGoogleToken = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000, key };
  return j.access_token;
}

export type ApiResult = { ok: boolean; status: number; action: "insert" | "patch" | "message" | "get" | "skip"; detail: string };

async function api(cfg: GoogleConfig, method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const token = await accessToken(cfg);
  const r = await fetch(`${cfg.apiBase}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: r.status, json };
}

const errOf = (j: Record<string, unknown>) => {
  const e = j.error as { message?: string } | undefined;
  return (e?.message ?? "").slice(0, 300);
};

/** A class that was pushed unchanged in the last few minutes is not pushed again (every save/scan would otherwise
 * PATCH the same class; one process = one table, which is fine: a miss only costs one extra API call). */
const CLASS_TTL_MS = 10 * 60_000;
const gc = globalThis as unknown as { __silahGoogleClasses?: Map<string, { body: string; at: number }> };
const classCache = (): Map<string, { body: string; at: number }> => (gc.__silahGoogleClasses ??= new Map());
/** Tests: forget which classes were pushed. */
export function resetClassCache() {
  classCache().clear();
}

/** Update the class when it exists, insert it otherwise (PATCH first: one call in the common case). The PATCH sends
 * reviewStatus UNDER_REVIEW: Google's rule for updating an already approved class (the class stays usable and Google
 * approves it again). Omitting it made Google merge the stored «APPROVED» and refuse every class update with 400
 * "Invalid review status" since the classes were approved on 2026-12-07 (found 2026-12-12). */
export async function upsertClass(cfg: GoogleConfig, cls: Record<string, unknown>): Promise<ApiResult> {
  const id = String(cls.id);
  const body = JSON.stringify(cls);
  const cached = classCache().get(id);
  if (cached && cached.body === body && Date.now() - cached.at < CLASS_TTL_MS) return { ok: true, status: 200, action: "skip", detail: "unchanged" };
  let r = await api(cfg, "PATCH", `/loyaltyClass/${encodeURIComponent(id)}`, { ...cls, reviewStatus: "UNDER_REVIEW" });
  let action: ApiResult["action"] = "patch";
  if (r.status === 404) {
    r = await api(cfg, "POST", "/loyaltyClass", cls);
    action = "insert";
  }
  const ok = r.status < 300;
  if (ok) classCache().set(id, { body, at: Date.now() });
  else classCache().delete(id);
  return { ok, status: r.status, action, detail: errOf(r.json) };
}

export async function upsertObject(cfg: GoogleConfig, obj: Record<string, unknown>): Promise<ApiResult> {
  const id = String(obj.id);
  let r = await api(cfg, "PATCH", `/loyaltyObject/${encodeURIComponent(id)}`, obj);
  let action: ApiResult["action"] = "patch";
  if (r.status === 404) {
    r = await api(cfg, "POST", "/loyaltyObject", obj);
    action = "insert";
  }
  return { ok: r.status < 300, status: r.status, action, detail: errOf(r.json) };
}

/** Mark a Google Wallet object INACTIVE by id alone: the customer card row may already be deleted (round 35, M19).
 * A 404 means Google never had it (the save link was opened but the pass not saved): nothing to void, counted as ok. */
export async function voidGoogleObject(cfg: GoogleConfig, objectId: string): Promise<ApiResult> {
  const r = await api(cfg, "PATCH", `/loyaltyObject/${encodeURIComponent(objectId)}`, { id: objectId, state: "INACTIVE" });
  if (r.status === 404) return { ok: true, status: 404, action: "skip", detail: "object not found" };
  return { ok: r.status < 300, status: r.status, action: "patch", detail: errOf(r.json) };
}

/** Google Wallet notification (shows on the pass and, for recent saves, as a push). */
export async function addMessage(cfg: GoogleConfig, objectId: string, header: string, body: string): Promise<ApiResult> {
  const r = await api(cfg, "POST", `/loyaltyObject/${encodeURIComponent(objectId)}/addMessage`, { message: { header: header.slice(0, 50), body: body.slice(0, 500), messageType: "TEXT_AND_NOTIFY" } });
  return { ok: r.status < 300, status: r.status, action: "message", detail: errOf(r.json) };
}

/** How long an opened save link ("intent", extra.googleSavedAt) keeps the object in sync when Google's signed save
 * callback never confirmed the save (installedVia stays unset): after that the customer evidently did not add the
 * pass, and every scan would otherwise cost two Google API calls for nobody, forever. */
export const GOOGLE_INTENT_DAYS = 30;

/** Whether this customer card has (or might have) a Google Wallet object we should keep in sync. */
export function googleTracked(cc: { installedVia: string; extra: string }, now = Date.now()) {
  if (cc.installedVia === "google") return true;
  const extra = parseExtra(cc.extra);
  // a save Google confirmed stays tracked even after an Apple registration took the one-word summary (round 35, L9)
  if (extra.googleConfirmedAt) return true;
  const at = Date.parse(String(extra.googleSavedAt ?? ""));
  return Number.isFinite(at) && now - at < GOOGLE_INTENT_DAYS * 864e5;
}

/** Remember that the customer opened the Google save link (the signed callback later confirms the real save).
 * Guarded write: the scanner may be writing the same row's `extra` at this moment. */
export async function markGoogleSave(cc: { id: string }) {
  // intent only: «في Google Wallet» is set by Google's signed save callback, never by opening the link (QA 2026-12-08
  // R9: fetching the link counted as an install)
  await patchCardExtra(cc.id, (extra) => {
    extra.googleSavedAt = new Date().toISOString();
    return undefined;
  });
}
