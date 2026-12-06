// Google Wallet save/delete callbacks (https://developers.google.com/wallet/generic/use-cases/callbacks).
// When the class carries callbackOptions.url, Google POSTs a signed message every time a customer saves or deletes
// the pass. The body is signed in the Google Pay "ECv2SigningOnly" scheme: a root key (published at
// pay.google.com/gp/m/issuer/keys) signs an intermediate key, and the intermediate key signs the message.
// Both signatures are ECDSA P-256 / SHA-256 over length-prefixed (4-byte little-endian) UTF-8 fields.
import { createPublicKey, createVerify, type KeyObject } from "crypto";

export const GOOGLE_KEYS_URL = "https://pay.google.com/gp/m/issuer/keys";
export const SENDER_ID = "GooglePayPasses";
export const PROTOCOL = "ECv2SigningOnly";

export type RootKey = { keyValue: string; protocolVersion: string; keyExpiration?: string };
export type CallbackBody = {
  signature: string;
  intermediateSigningKey: { signedKey: string; signatures: string[] };
  protocolVersion: string;
  signedMessage: string;
};
export type CallbackEvent = { classId: string; objectId: string; eventType: "save" | "del"; expTimeMillis: number; count?: number; nonce: string };
export type Verified = { ok: true; event: CallbackEvent } | { ok: false; status: 400 | 401; error: string };

/** Tink's length-value encoding: for each field, 4-byte little-endian byte length then the UTF-8 bytes. */
export function lengthValue(...fields: string[]) {
  return Buffer.concat(
    fields.map((f) => {
      const b = Buffer.from(f, "utf8");
      const len = Buffer.alloc(4);
      len.writeUInt32LE(b.length, 0);
      return Buffer.concat([len, b]);
    }),
  );
}

export function spkiKey(keyValueB64: string): KeyObject | null {
  try {
    return createPublicKey({ key: Buffer.from(keyValueB64, "base64"), format: "der", type: "spki" });
  } catch {
    return null;
  }
}

function ecdsaOk(key: KeyObject, data: Buffer, sigB64: string) {
  try {
    return createVerify("SHA256").update(data).verify(key, Buffer.from(sigB64, "base64"));
  } catch {
    return false;
  }
}

/**
 * Verify a callback body against Google's root keys for our issuer id. Pure: the keys are passed in so the
 * self-test can use throwaway keys. `now` is milliseconds since the epoch.
 */
export function verifyCallback(body: unknown, issuerId: string, rootKeys: RootKey[], now = Date.now()): Verified {
  const b = body as Partial<CallbackBody> | null;
  if (!b || typeof b !== "object" || typeof b.signature !== "string" || typeof b.signedMessage !== "string" || !b.intermediateSigningKey) return { ok: false, status: 400, error: "malformed body" };
  if (b.protocolVersion !== PROTOCOL) return { ok: false, status: 400, error: `unsupported protocolVersion ${String(b.protocolVersion)}` };
  const isk = b.intermediateSigningKey;
  if (typeof isk.signedKey !== "string" || !Array.isArray(isk.signatures)) return { ok: false, status: 400, error: "malformed intermediateSigningKey" };

  // 1. the intermediate key must be signed by one of Google's (unexpired) root keys
  const roots = rootKeys.filter((k) => k.protocolVersion === PROTOCOL && (!k.keyExpiration || Number(k.keyExpiration) > now)).map((k) => spkiKey(k.keyValue)).filter((k): k is KeyObject => !!k);
  if (!roots.length) return { ok: false, status: 401, error: "no usable root key" };
  const keyData = lengthValue(SENDER_ID, PROTOCOL, isk.signedKey);
  const keyTrusted = roots.some((root) => isk.signatures.some((s) => typeof s === "string" && ecdsaOk(root, keyData, s)));
  if (!keyTrusted) return { ok: false, status: 401, error: "intermediate key signature invalid" };
  let signed: { keyValue?: string; keyExpiration?: string };
  try {
    signed = JSON.parse(isk.signedKey);
  } catch {
    return { ok: false, status: 400, error: "signedKey is not JSON" };
  }
  if (signed.keyExpiration && Number(signed.keyExpiration) <= now) return { ok: false, status: 401, error: "intermediate key expired" };
  const inter = signed.keyValue ? spkiKey(signed.keyValue) : null;
  if (!inter) return { ok: false, status: 400, error: "intermediate keyValue unreadable" };

  // 2. the message must be signed by the intermediate key, for us (recipientId = issuer id)
  const msgData = lengthValue(SENDER_ID, issuerId, PROTOCOL, b.signedMessage);
  if (!ecdsaOk(inter, msgData, b.signature)) return { ok: false, status: 401, error: "message signature invalid" };
  let ev: Partial<CallbackEvent>;
  try {
    ev = JSON.parse(b.signedMessage);
  } catch {
    return { ok: false, status: 400, error: "signedMessage is not JSON" };
  }
  const exp = Number(ev.expTimeMillis);
  if (!Number.isFinite(exp) || exp <= now) return { ok: false, status: 401, error: "message expired" };
  if ((ev.eventType !== "save" && ev.eventType !== "del") || typeof ev.objectId !== "string" || typeof ev.classId !== "string" || typeof ev.nonce !== "string") return { ok: false, status: 400, error: "unexpected message shape" };
  if (!ev.objectId.startsWith(issuerId + ".")) return { ok: false, status: 401, error: "object belongs to another issuer" };
  return { ok: true, event: { classId: ev.classId, objectId: ev.objectId, eventType: ev.eventType, expTimeMillis: exp, count: typeof ev.count === "number" ? ev.count : undefined, nonce: ev.nonce } };
}

const g = globalThis as unknown as { __silahGoogleRootKeys?: { url: string; keys: RootKey[]; exp: number } };

/** Google's root signing keys, cached for an hour (the response carries a long Cache-Control anyway). */
export async function fetchRootKeys(url = GOOGLE_KEYS_URL): Promise<RootKey[]> {
  const c = g.__silahGoogleRootKeys;
  if (c && c.url === url && c.exp > Date.now()) return c.keys;
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`root keys ${r.status}`);
  const j = (await r.json()) as { keys?: RootKey[] };
  const keys = Array.isArray(j.keys) ? j.keys : [];
  g.__silahGoogleRootKeys = { url, keys, exp: Date.now() + 3600_000 };
  return keys;
}

export function resetRootKeys() {
  delete g.__silahGoogleRootKeys;
}
