// Apple Wallet: builds a signed .pkpass for a customer card.
//
// A .pkpass is a zip of pass.json + images + manifest.json (SHA-1 of every file) + signature (PKCS#7 detached
// signature of manifest.json by the Pass Type ID certificate, with Apple's WWDR intermediate included). iOS checks
// the chain up to Apple's root, so only a certificate issued by Apple makes a pass that installs on a real iPhone.
import { createHash, randomBytes } from "crypto";
import forge from "node-forge";
import { zipSync } from "fflate";
import { db } from "@/lib/db";
import { configFromRow, offerText, type CardConfig, type CardState } from "@/lib/cardModel";
import { appleConfig, loadPrivateKey, type AppleConfig } from "./env";
import { passContent, rgbOf, type LocationRow, type PassContent, type PassRow } from "./content";
import { renderIcon, renderLogo, renderStrip } from "./images";
import { loadStampLife } from "@/components/customer/server";
import { passLocationRows } from "./locations";
import { cut } from "./text";

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Back-field link (Wallet renders a small HTML subset); href and label are escaped. */
const anchor = (href: string, label: string) => `<a href="${escHtml(href)}">${escHtml(label)}</a>`;

/** pass.json for a customer card (storeCard style). Exported for tests and the dashboard preview. */
export function passJson(c: PassContent, cfg: AppleConfig, opts: { origin: string; token: string; cardSlug: string }) {
  // One lock-screen notification per update: only the header («الأختام: 5 من 10») and the message field carry a
  // changeMessage. Wallet raises one notification per changed field that has one, so a scan that also moved
  // «متبقي للمكافأة» and «مكافآت جاهزة» used to ring three times for one stamp.
  const hdr = { key: c.header.key, label: c.header.label, value: c.header.value, changeMessage: `${c.header.label}: %@` };
  // Natural alignment follows the text direction, so Arabic values sit on the right like the builder preview.
  const secondary = c.fields.map((f) => ({ key: f.key, label: f.label, value: f.value, textAlignment: "PKTextAlignmentNatural" }));
  // Holder name and validity go on the back: on a storeCard auxiliary fields share the secondary row, which made the
  // front show 4 fields where the builder (and the reference) show 2.
  const back = [...c.aux, ...c.back].map((f) => ({ key: f.key, label: f.label, value: f.value }));
  if (c.message) back.unshift({ key: "msg", label: c.brand, value: c.message, changeMessage: "%@" } as (typeof back)[number]);
  for (const l of c.links) back.push({ key: `link-${back.length}`, label: l.label, value: l.href, attributedValue: anchor(l.href, l.label) } as (typeof back)[number]);
  const open = c.lang === "en" ? "Open the card" : "فتح البطاقة";
  back.push({ key: "web", label: open, value: `${opts.origin}/app/${c.serial}`, attributedValue: anchor(`${opts.origin}/app/${c.serial}`, open) } as (typeof back)[number]);

  const pass: Record<string, unknown> = {
    formatVersion: 1,
    passTypeIdentifier: cfg.passTypeId,
    teamIdentifier: cfg.teamId,
    serialNumber: c.serial,
    organizationName: c.brand,
    // whole characters only: a cap inside an emoji left a lone surrogate in pass.json (review 2026-12-21C, INPUT-6)
    description: cut(c.description, 200),
    ...(c.hasLogo ? {} : { logoText: cut(c.brand, 40) }),
    backgroundColor: rgbOf(c.colors.bg),
    foregroundColor: rgbOf(c.colors.fg),
    labelColor: rgbOf(c.colors.label),
    webServiceURL: `${opts.origin}/api/wallet/apple`,
    authenticationToken: opts.token,
    sharingProhibited: true,
    storeCard: { headerFields: [hdr], primaryFields: [], secondaryFields: secondary, backFields: back },
    userInfo: { card: opts.cardSlug },
  };
  if (c.barcode.format !== "none") {
    const b = { format: c.barcode.format === "pdf417" ? "PKBarcodeFormatPDF417" : c.barcode.format === "code128" ? "PKBarcodeFormatCode128" : "PKBarcodeFormatQR", message: c.barcode.message, messageEncoding: "iso-8859-1", altText: c.barcode.altText };
    // Code 128 is not shown on Apple Watch (watchOS uses the first format it supports): a QR with the same message
    // follows it, and the legacy key, which never accepted Code 128, carries that QR (review 2026-12-21C, WALLETPROTO-6)
    const list = passBarcodes(b);
    pass.barcodes = list;
    pass.barcode = list[list.length - 1]; // iOS < 9 key, still read by some readers
  }
  if (c.expiresAt) pass.expirationDate = c.expiresAt.toISOString();
  if (c.voided) pass.voided = true;
  if (c.locations.length) {
    pass.locations = c.locations.map((l) => ({ latitude: l.lat, longitude: l.lng, relevantText: cut(l.text, 120) }));
    pass.maxDistance = Math.max(...c.locations.map((l) => l.radius));
  }
  return pass;
}

type PassBarcode = { format: string; message: string; messageEncoding: string; altText: string };

/** `barcodes` for pass.json: the card's own format first, plus a QR fallback (same message and text) after a Code 128,
 * which watchOS cannot show (review 2026-12-21C, WALLETPROTO-6). The scanner reads the same scan code either way. */
export function passBarcodes(b: PassBarcode): PassBarcode[] {
  return b.format === "PKBarcodeFormatCode128" ? [b, { ...b, format: "PKBarcodeFormatQR" }] : [b];
}

/**
 * The `lastUpdated` tag for "passes updated since" (review 2026-12-21C, WALLETPROTO-5). Every Silah pass on one
 * iPhone shares one tag, and walletUpdatedAt can run a few seconds ahead of the clock (several syncs in one second) or
 * commit out of order (concurrent syncs), so the newest value could hide another pass updated a moment later. The tag
 * is therefore never later than 5 s ago: a pass newer than it is listed again next time, which costs only a 304.
 */
export function passesUpdatedTag(last: number, now = Date.now()): string {
  return String(Math.min(last, now - 5000));
}

type Chain = { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey; wwdr: forge.pki.Certificate };
const g = globalThis as unknown as { __silahAppleChain?: { sig: string; chain: Chain } };
function chain(cfg: AppleConfig): Chain {
  const sig = cfg.certPem + cfg.keyPem + cfg.wwdrPem + cfg.keyPassword;
  if (g.__silahAppleChain?.sig === sig) return g.__silahAppleChain.chain;
  const c = { cert: forge.pki.certificateFromPem(cfg.certPem), key: loadPrivateKey(cfg.keyPem, cfg.keyPassword), wwdr: forge.pki.certificateFromPem(cfg.wwdrPem) };
  g.__silahAppleChain = { sig, chain: c };
  return c;
}

/** PKCS#7 detached signature (DER) of `manifest` by the Pass Type ID certificate, with the WWDR cert attached. */
export function signManifest(manifest: Buffer, cfg: AppleConfig): Buffer {
  const { cert, key, wwdr } = chain(cfg);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString("binary"));
  p7.addCertificate(wwdr);
  p7.addCertificate(cert);
  p7.addSigner({
    key,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha1,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary");
}

const sha1 = (b: Buffer) => createHash("sha1").update(b).digest("hex");

/** Zip the pass files with manifest + signature (file names as Apple expects: pass.json, icon.png, icon@2x.png ...). */
export function packPkpass(files: Record<string, Buffer>, cfg: AppleConfig): Buffer {
  const manifest: Record<string, string> = {};
  for (const [name, buf] of Object.entries(files)) manifest[name] = sha1(buf);
  const manifestBuf = Buffer.from(JSON.stringify(manifest));
  const all: Record<string, Uint8Array> = {};
  for (const [name, buf] of Object.entries(files)) all[name] = new Uint8Array(buf);
  all["manifest.json"] = new Uint8Array(manifestBuf);
  all["signature"] = new Uint8Array(signManifest(manifestBuf, cfg));
  return Buffer.from(zipSync(all, { level: 6 }));
}

/** Pass images at @1x/@2x/@3x (Apple point sizes: icon 29, logo 160×50, storeCard strip 375×123). */
export async function passImages(cfg: CardConfig, c: PassContent): Promise<Record<string, Buffer>> {
  const out: Record<string, Buffer> = {};
  const offer = offerText(cfg);
  const scales = [1, 2, 3] as const;
  await Promise.all(
    scales.map(async (s) => {
      const sfx = s === 1 ? "" : `@${s}x`;
      const [icon, logo, strip] = await Promise.all([renderIcon(cfg, c.brand, 29 * s), renderLogo(cfg, c.brand, 160 * s, 50 * s), renderStrip(cfg, c.stampGrid, offer, 375 * s, 123 * s)]);
      out[`icon${sfx}.png`] = icon;
      out[`logo${sfx}.png`] = logo;
      out[`strip${sfx}.png`] = strip;
    }),
  );
  return out;
}

export type PassLoad = PassRow & { card: PassRow["card"] & { merchantId: string } };

/** Load everything a pass needs by serial (null when unknown). */
export async function loadPassRow(serial: string) {
  const cc = await db.customerCard.findUnique({ where: { code: serial }, include: { card: { include: { merchant: true } }, customer: true } });
  // a card / account deleted between Prisma's include queries comes back as null: not found (review 2026-12-19, L13)
  if (!cc || !cc.card?.merchant || !cc.customer) return null;
  const locations: LocationRow[] = await passLocationRows(cc.card.merchantId);
  return { cc, locations };
}

/** The per-pass web-service secret; created on first use. Two first builds at once (the join page opens the wallet
 * and the customer taps the button) must end with ONE token, or the pass handed out first carries a token the web
 * service no longer knows and that iPhone never gets an update: the write is conditional on the token being empty. */
export async function ensureWalletToken(cc: { id: string; walletToken: string }) {
  if (cc.walletToken) return cc.walletToken;
  const token = randomBytes(24).toString("hex");
  const r = await db.customerCard.updateMany({ where: { id: cc.id, walletToken: "" }, data: { walletToken: token } });
  if (r.count === 1) {
    cc.walletToken = token;
    return token;
  }
  const row = await db.customerCard.findUnique({ where: { id: cc.id }, select: { walletToken: true } });
  cc.walletToken = row?.walletToken || token;
  return cc.walletToken;
}

/** Build the signed .pkpass for a customer card. Throws when Apple Wallet is not configured. */
export async function buildPkpass(cc: PassLoad & { walletToken: string; walletUpdatedAt: Date }, locations: LocationRow[], origin: string): Promise<{ buffer: Buffer; lastModified: Date; pass: Record<string, unknown> }> {
  const cfg = appleConfig();
  if (!cfg) throw new Error("Apple Wallet غير مفعّل: الشهادات غير مضبوطة");
  const cardCfg = configFromRow(cc.card);
  const state: CardState = { ...cc, stampLife: await loadStampLife(cc, cardCfg) };
  const content = passContent(cc, { cfg: cardCfg, state, locations });
  const token = await ensureWalletToken(cc);
  const pass = passJson(content, cfg, { origin, token, cardSlug: cc.card.slug });
  const files = await passImages(cardCfg, content);
  files["pass.json"] = Buffer.from(JSON.stringify(pass));
  return { buffer: packPkpass(files, cfg), lastModified: cc.walletUpdatedAt, pass };
}
