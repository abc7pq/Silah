// Turning the files Apple and Google hand out into what the server reads (PEM / JSON), and checking they belong
// together. Pure node-forge: no OpenSSL needed on the machine that installs the credentials. Used by
// `npm run wallet:install` and the preflight; never imported by client code.
import forge from "node-forge";

const PEM_RE = /-----BEGIN [A-Z ]+-----/;

/** A certificate file as Apple serves it (`.cer` = DER) or already PEM → PEM text. */
export function toCertPem(file: Buffer | string): string {
  const text = Buffer.isBuffer(file) ? file.toString("latin1") : file;
  if (PEM_RE.test(text)) {
    const m = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/.exec(text);
    if (!m) throw new Error("the PEM file holds no CERTIFICATE block");
    return forge.pki.certificateToPem(forge.pki.certificateFromPem(m[0]));
  }
  const der = Buffer.isBuffer(file) ? file : Buffer.from(file, "latin1");
  const cert = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(der.toString("binary"))));
  return forge.pki.certificateToPem(cert);
}

/** A private key file: PEM (plain or encrypted, then `password` is needed) or DER PKCS#8 → PEM (unencrypted). */
export function toKeyPem(file: Buffer | string, password = ""): string {
  const text = Buffer.isBuffer(file) ? file.toString("latin1") : file;
  if (PEM_RE.test(text)) {
    if (/ENCRYPTED/.test(text)) {
      const k = forge.pki.decryptRsaPrivateKey(text, password);
      if (!k) throw new Error("wrong password for the encrypted private key");
      return forge.pki.privateKeyToPem(k);
    }
    return forge.pki.privateKeyToPem(forge.pki.privateKeyFromPem(text));
  }
  const der = Buffer.isBuffer(file) ? file : Buffer.from(file, "latin1");
  const asn1 = forge.asn1.fromDer(forge.util.createBuffer(der.toString("binary")));
  const key = forge.pki.privateKeyFromAsn1(asn1);
  return forge.pki.privateKeyToPem(key);
}

/** Keychain's `Certificates.p12` export: the Pass Type ID certificate + its private key (+ any chain certs). */
export function fromP12(file: Buffer, password = ""): { certPem: string; keyPem: string; chainPems: string[] } {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(file.toString("binary"))), false, password);
  const keyBags = [...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []), ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [])];
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  const key = keyBags.find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  const certs = certBags.map((b) => b.cert).filter((c): c is forge.pki.Certificate => !!c);
  if (!key) throw new Error("the .p12 holds no private key (export the certificate together with its key from Keychain)");
  if (!certs.length) throw new Error("the .p12 holds no certificate");
  // the leaf is the one whose public key matches the private key; the rest is chain
  const leaf = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n.toString(16) === key.n.toString(16)) ?? certs[0];
  return { certPem: forge.pki.certificateToPem(leaf), keyPem: forge.pki.privateKeyToPem(key), chainPems: certs.filter((c) => c !== leaf).map((c) => forge.pki.certificateToPem(c)) };
}

export type CertFacts = { cn: string; uid: string; ou: string; o: string; issuerCn: string; issuerO: string; issuerOu: string; notBefore: Date; notAfter: Date; serial: string };

const field = (dn: forge.pki.Certificate["subject"], name: string) => String(dn.getField(name)?.value ?? "");

/** Subject / issuer facts of a certificate: Apple puts the pass type id in UID and the team id in OU. */
export function certFacts(pem: string): CertFacts {
  const c = forge.pki.certificateFromPem(pem);
  const uid = String(c.subject.attributes.find((x) => x.shortName === "UID" || x.name === "userId" || x.type === "0.9.2342.19200300.100.1.1")?.value ?? "");
  return { cn: field(c.subject, "CN"), uid, ou: field(c.subject, "OU"), o: field(c.subject, "O"), issuerCn: field(c.issuer, "CN"), issuerO: field(c.issuer, "O"), issuerOu: field(c.issuer, "OU"), notBefore: c.validity.notBefore, notAfter: c.validity.notAfter, serial: c.serialNumber };
}

/** The private key belongs to the certificate (same RSA modulus). */
export function keyMatches(certPem: string, keyPem: string, password = ""): boolean {
  const cert = forge.pki.certificateFromPem(certPem);
  const key = /ENCRYPTED/.test(keyPem) ? forge.pki.decryptRsaPrivateKey(keyPem, password) : forge.pki.privateKeyFromPem(keyPem);
  if (!key) return false;
  return (cert.publicKey as forge.pki.rsa.PublicKey).n.toString(16) === key.n.toString(16);
}

/** The intermediate (WWDR) really issued the leaf: issuer DN matches and the signature verifies. */
export function chainOk(leafPem: string, wwdrPem: string): { ok: boolean; reason?: string } {
  try {
    const leaf = forge.pki.certificateFromPem(leafPem);
    const ca = forge.pki.certificateFromPem(wwdrPem);
    if (leaf.issuer.hash !== ca.subject.hash) return { ok: false, reason: `the pass certificate was issued by "${field(leaf.issuer, "CN")}" but the WWDR file is "${field(ca.subject, "CN")}"` };
    if (!ca.verify(leaf)) return { ok: false, reason: "the WWDR certificate does not verify the pass certificate's signature" };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Apple's own WWDR intermediate (as opposed to the self-signed dev chain). */
export function isAppleWwdr(wwdrPem: string): boolean {
  try {
    const f = certFacts(wwdrPem);
    return /^apple inc\.?$/i.test(f.issuerO.trim()) && /worldwide developer relations/i.test(f.cn);
  } catch {
    return false;
  }
}

export type ServiceAccount = { client_email: string; private_key: string; project_id?: string; private_key_id?: string; type?: string };

/** Parse and sanity-check a Google service-account JSON key file. */
export function parseServiceAccount(text: string): ServiceAccount {
  let j: ServiceAccount;
  try {
    j = JSON.parse(text) as ServiceAccount;
  } catch {
    throw new Error("not a JSON file");
  }
  if (j.type && j.type !== "service_account") throw new Error(`JSON type is "${j.type}", expected "service_account" (download the key from IAM → Service accounts → Keys)`);
  if (!j.client_email || !j.private_key) throw new Error("JSON lacks client_email / private_key");
  forge.pki.privateKeyFromPem(j.private_key.replace(/\\n/g, "\n")); // throws when the key is not a valid RSA key
  return j;
}

/* ---------------- .env.local editing ---------------- */

export const DEV_BLOCK_MARK = "# --- Wallet DEV credentials";

/**
 * Replace (or add) `KEY=value` lines in an env file, dropping the dev-credentials banner when any wallet key is
 * replaced. Values are written with double quotes; keys set to null are removed.
 */
export function renderEnv(current: string, values: Record<string, string | null>): string {
  const lines = current.replace(/\r\n/g, "\n").split("\n");
  const keys = new Set(Object.keys(values));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/.exec(line);
    if (m && keys.has(m[1])) {
      const v = values[m[1]];
      if (v !== null && !seen.has(m[1])) out.push(`${m[1]}=${quote(v)}`);
      seen.add(m[1]);
      continue;
    }
    if (line.startsWith(DEV_BLOCK_MARK) && [...keys].some((k) => /^(APPLE_|GOOGLE_WALLET_)/.test(k))) continue;
    out.push(line);
  }
  const add = Object.entries(values).filter(([k, v]) => v !== null && !seen.has(k));
  if (add.length) {
    while (out.length && out[out.length - 1].trim() === "") out.pop();
    if (out.length) out.push("");
    out.push("# --- Wallet credentials (written by `npm run wallet:install`) ---");
    for (const [k, v] of add) out.push(`${k}=${quote(v as string)}`);
  }
  return out.join("\n").replace(/\n*$/, "\n");
}

function quote(v: string) {
  return /^[A-Za-z0-9_./:@-]*$/.test(v) ? v : `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
