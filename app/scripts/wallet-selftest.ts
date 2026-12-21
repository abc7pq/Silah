// End-to-end self-test of the wallet pipeline with throwaway credentials (no Apple/Google account needed):
//   1. builds a signed .pkpass for a real customer card from the dev database
//   2. checks the zip layout, every manifest SHA-1, and the PKCS#7 signature (forge parse + OpenSSL verify when available)
//   3. builds the Google class/object and a "Save to Google Wallet" JWT, verifies its RS256 signature and payload
//   4. runs the Apple web-service registration flow against a local http2 APNs stand-in (push path)
//   5. signs a Google save/delete callback with throwaway ECv2 keys and checks the verifier accepts it and rejects forgeries
//   6. runs the credential converters (DER / encrypted key / .p12), the .env rewrite, the install CLI (dry run) and the preflight
//   7. concurrency: shared APNs session, version-guarded `extra` writes, one web-service token under a race, the sync queue
// Usage: npx tsx scripts/wallet-selftest.ts   (exit code 1 on any failure)
import { createHash, createVerify } from "crypto";
import { execFileSync } from "child_process";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import http2 from "http2";
import forge from "node-forge";
import { unzipSync } from "fflate";
import { devAppleChain, devGoogleAccount } from "../src/lib/wallet/devkeys";

const apple = devAppleChain();
const google = devGoogleAccount();
Object.assign(process.env, {
  APPLE_PASS_TYPE_ID: apple.passTypeId,
  APPLE_TEAM_ID: apple.teamId,
  APPLE_PASS_CERT: apple.certPem,
  APPLE_PASS_KEY: apple.keyPem,
  APPLE_WWDR_CERT: apple.wwdrPem,
  GOOGLE_WALLET_ISSUER_ID: google.issuerId,
  GOOGLE_WALLET_SERVICE_ACCOUNT: google.serviceAccountJson,
  WALLET_APNS_CA: apple.caPem,
});

let failed = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failed++;
};

async function main() {
  const { db } = await import("../src/lib/db");
  const { buildPkpass, loadPassRow } = await import("../src/lib/wallet/apple");
  const { googleModels, saveLink } = await import("../src/lib/wallet/google");
  const { pushAppleUpdates } = await import("../src/lib/wallet/apns");
  const { resetWalletEnv, appleStatus, googleStatus } = await import("../src/lib/wallet/env");
  resetWalletEnv();

  const st = appleStatus();
  ok(st.ready && st.devChain, `apple env parsed (dev chain, cert ${st.cert?.subject})`);
  ok(googleStatus().ready, "google env parsed");

  const any = await db.customerCard.findFirst({ where: { status: "active", card: { type: "stamp" } }, orderBy: { stamps: "desc" }, select: { code: true } });
  if (!any) throw new Error("no active stamp customer card in the database (run `npm run seed`)");
  const row = await loadPassRow(any.code);
  if (!row) throw new Error("loadPassRow failed");
  const origin = "https://silah.example";

  // ---- 1-2. Apple .pkpass ----
  const t0 = Date.now();
  const { buffer, pass } = await buildPkpass(row.cc, row.locations, origin);
  console.log(`  pkpass ${buffer.length} bytes in ${Date.now() - t0} ms, serial ${pass.serialNumber}, strip stamps ${(pass.storeCard as { headerFields: { value: string }[] }).headerFields[0].value}`);
  const files = unzipSync(new Uint8Array(buffer));
  const names = Object.keys(files).sort();
  const need = ["icon.png", "icon@2x.png", "icon@3x.png", "logo.png", "logo@2x.png", "logo@3x.png", "manifest.json", "pass.json", "signature", "strip.png", "strip@2x.png", "strip@3x.png"];
  ok(need.every((n) => names.includes(n)), `zip has ${names.length} entries: ${names.join(", ")}`);
  const manifest = JSON.parse(Buffer.from(files["manifest.json"]).toString()) as Record<string, string>;
  const hashesOk = Object.entries(manifest).every(([n, h]) => createHash("sha1").update(Buffer.from(files[n])).digest("hex") === h);
  ok(hashesOk && Object.keys(manifest).length === names.length - 2, "manifest.json lists every file with the right SHA-1");
  const pj = JSON.parse(Buffer.from(files["pass.json"]).toString());
  ok(pj.passTypeIdentifier === apple.passTypeId && pj.teamIdentifier === apple.teamId && pj.webServiceURL === `${origin}/api/wallet/apple` && typeof pj.authenticationToken === "string" && pj.authenticationToken.length >= 16, "pass.json identifiers, web service URL and auth token");
  // since round 17C the barcode carries the scan code (every row has one since that round's backfill), never the serial
  ok(Array.isArray(pj.barcodes) && !!row.cc.scanCode && pj.barcodes[0]?.message === row.cc.scanCode && pj.barcodes[0]?.message !== row.cc.code, `barcode encodes the scan code, not the serial (${pj.barcodes?.[0]?.format})`);
  ok(pj.storeCard?.headerFields?.[0]?.changeMessage?.includes("%@") && (pj.storeCard.secondaryFields as { changeMessage?: string }[]).every((f) => !f.changeMessage), "only the header field carries a changeMessage (one lock-screen notification per update)");
  // PNG sanity (signature bytes) and sizes
  const png = (n: string) => Buffer.from(files[n]).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  ok(["icon.png", "logo@2x.png", "strip@3x.png"].every(png), "images are PNG");
  const dim = (n: string) => {
    const b = Buffer.from(files[n]);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  ok(dim("strip.png").join("x") === "375x123" && dim("strip@3x.png").join("x") === "1125x369" && dim("icon@2x.png").join("x") === "58x58", `image sizes strip ${dim("strip.png")} / strip@3x ${dim("strip@3x.png")} / icon@2x ${dim("icon@2x.png")}`);
  // signature: parse with forge, then verify with OpenSSL against the dev CA
  const sig = Buffer.from(files["signature"]);
  const p7 = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(sig.toString("binary")))) as forge.pkcs7.PkcsSignedData & { rawCapture?: { signerInfos?: unknown[] } };
  const signerCount = p7.rawCapture?.signerInfos?.length ?? 0;
  const certNames = (p7.certificates ?? []).map((c) => String(c.subject.getField("CN")?.value ?? "?"));
  ok(p7.certificates?.length === 2 && signerCount === 1, `signature is PKCS#7 SignedData: certs [${certNames.join(" | ")}], ${signerCount} signer`);
  console.log("  sizes: " + names.map((n) => `${n} ${(files[n].length / 1024).toFixed(0)}K`).join(", "));
  let opensslOut = "";
  try {
    const dir = mkdtempSync(path.join(tmpdir(), "silah-pkpass-"));
    writeFileSync(path.join(dir, "manifest.json"), Buffer.from(files["manifest.json"]));
    writeFileSync(path.join(dir, "signature"), sig);
    writeFileSync(path.join(dir, "ca.pem"), apple.caPem);
    writeFileSync(path.join(dir, "pass.pkpass"), buffer);
    opensslOut = execFileSync("openssl", ["smime", "-verify", "-inform", "DER", "-in", path.join(dir, "signature"), "-content", path.join(dir, "manifest.json"), "-CAfile", path.join(dir, "ca.pem"), "-purpose", "any", "-out", path.join(dir, "verified.json")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    ok(true, "OpenSSL: signature verifies against the chain (Verification successful)");
    console.log(`  sample written: ${path.join(dir, "pass.pkpass")}`);
  } catch (e) {
    const msg = (e as { stderr?: string; message?: string }).stderr || (e as Error).message || String(e);
    if (/ENOENT|not found|not recognized/i.test(msg)) console.log("  (openssl not on PATH: OpenSSL verification skipped)");
    else ok(false, `OpenSSL verification failed: ${msg.slice(0, 300)}`);
  }
  void opensslOut;

  // ---- 3. Google ----
  const models = await googleModels(row.cc, origin, row.locations);
  const url = saveLink(models.cfg, origin, models, true);
  const jwt = url.slice("https://pay.google.com/gp/v/save/".length);
  const [h, b, s] = jwt.split(".");
  const header = JSON.parse(Buffer.from(h, "base64url").toString());
  const payload = JSON.parse(Buffer.from(b, "base64url").toString());
  const verified = createVerify("RSA-SHA256").update(`${h}.${b}`).verify(google.publicKeyPem, Buffer.from(s, "base64url"));
  ok(header.alg === "RS256" && verified, "save JWT is RS256 and verifies with the service-account public key");
  ok(payload.typ === "savetowallet" && payload.aud === "google" && payload.origins?.[0] === origin, "JWT claims: typ savetowallet, aud google, origins");
  const obj = payload.payload.loyaltyObjects[0];
  const cls = payload.payload.loyaltyClasses[0];
  ok(obj.classId === cls.id && obj.id.startsWith(google.issuerId + ".") && !!row.cc.scanCode && obj.barcode?.value === row.cc.scanCode && obj.state === "ACTIVE", `object ${obj.id} → class ${cls.id}, barcode ${obj.barcode?.type} = scan code`);
  ok(String(obj.heroImage?.sourceUri?.uri).startsWith(`${origin}/api/wallet/img/`), "object hero (strip) image points at our public image route");
  ok(!("messages" in obj), "object carries no `messages` (a PATCH would replace Google's message history; addMessage is the only path)");
  console.log(`  save link length ${url.length} chars`);

  // ---- 4. Apple web-service registration + APNs push to a local stand-in ----
  const token = row.cc.walletToken || (await db.customerCard.findUnique({ where: { id: row.cc.id }, select: { walletToken: true } }))!.walletToken;
  ok(token.length >= 16, "authentication token stored on the customer card");
  const device = "SELFTEST-DEVICE";
  await db.appleDeviceRegistration.upsert({ where: { deviceLibraryId_customerCardId: { deviceLibraryId: device, customerCardId: row.cc.id } }, create: { deviceLibraryId: device, pushToken: "deadbeef".repeat(8), passTypeId: apple.passTypeId, customerCardId: row.cc.id }, update: { pushToken: "deadbeef".repeat(8) } });
  const seen: string[] = [];
  let connections = 0;
  const server = http2.createSecureServer({ cert: apple.certPem, key: apple.keyPem, ca: apple.caPem, requestCert: true, rejectUnauthorized: true }, (req, res) => {
    seen.push(`${req.method} ${req.url} topic=${req.headers["apns-topic"]} exp=${req.headers["apns-expiration"]} collapse=${req.headers["apns-collapse-id"]}`);
    res.writeHead(200);
    res.end("");
  });
  server.on("secureConnection", () => connections++);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  process.env.WALLET_APNS_HOST = "127.0.0.1";
  process.env.WALLET_APNS_PORT = String(port);
  resetWalletEnv();
  const push = await pushAppleUpdates(row.cc.id);
  ok(push.sent === 1 && push.failed === 0 && seen[0]?.includes(`/3/device/${"deadbeef".repeat(8)}`) && seen[0].includes(`topic=${apple.passTypeId}`), `APNs push over HTTP/2 with the pass certificate as client cert: ${seen[0] ?? push.error}`);
  const expHeader = Number(/exp=(\d+)/.exec(seen[0] ?? "")?.[1] ?? 0);
  ok(expHeader > Date.now() / 1000 + 3600 && (seen[0] ?? "").includes(`collapse=${row.cc.id}`), "APNs headers: apns-expiration a day ahead, apns-collapse-id = the customer card");

  // ---- 7a. one shared HTTP/2 session for consecutive pushes ----
  const { closeApnsSession, apnsSessionOpen } = await import("../src/lib/wallet/apns");
  const push2 = await pushAppleUpdates(row.cc.id);
  ok(push2.sent === 1 && connections === 1 && apnsSessionOpen(), `second push reused the APNs session (${connections} TLS connection for 2 pushes)`);
  closeApnsSession();
  ok(!apnsSessionOpen(), "closeApnsSession() drops the pooled session");
  const push3 = await pushAppleUpdates(row.cc.id);
  ok(push3.sent === 1 && connections === 2, "a push after the drop opens a fresh session");
  closeApnsSession();
  server.close();
  await db.appleDeviceRegistration.deleteMany({ where: { deviceLibraryId: device } });

  // ---- 7b. version-guarded `extra` writes: two concurrent patches both land, the scanner's version moves twice ----
  const { patchCardExtra, parseExtra } = await import("../src/lib/wallet/cardExtra");
  const before = await db.customerCard.findUniqueOrThrow({ where: { id: row.cc.id }, select: { version: true, extra: true } });
  await Promise.all([patchCardExtra(row.cc.id, (x) => void (x.__selftestA = 1)), patchCardExtra(row.cc.id, (x) => void (x.__selftestB = 2))]);
  const after = await db.customerCard.findUniqueOrThrow({ where: { id: row.cc.id }, select: { version: true, extra: true } });
  const ax = parseExtra(after.extra);
  ok(ax.__selftestA === 1 && ax.__selftestB === 2 && after.version === before.version + 2, `patchCardExtra: both concurrent keys kept, version ${before.version} → ${after.version}`);
  await patchCardExtra(row.cc.id, (x) => {
    delete x.__selftestA;
    delete x.__selftestB;
  });
  ok(JSON.stringify(parseExtra((await db.customerCard.findUniqueOrThrow({ where: { id: row.cc.id }, select: { extra: true } })).extra)) === JSON.stringify(parseExtra(before.extra)), "patchCardExtra: cleanup restored the original extra");
  const { googleTracked, GOOGLE_INTENT_DAYS } = await import("../src/lib/wallet/google");
  const fresh = JSON.stringify({ googleSavedAt: new Date().toISOString() });
  const stale = JSON.stringify({ googleSavedAt: new Date(Date.now() - (GOOGLE_INTENT_DAYS + 1) * 864e5).toISOString() });
  ok(googleTracked({ installedVia: "", extra: fresh }) && !googleTracked({ installedVia: "", extra: stale }) && googleTracked({ installedVia: "google", extra: stale }) && !googleTracked({ installedVia: "", extra: "{}" }), `googleTracked: unconfirmed save intent expires after ${GOOGLE_INTENT_DAYS} days, a confirmed save never`);

  // ---- 7c. one web-service token when two first builds race ----
  const { ensureWalletToken } = await import("../src/lib/wallet/apple");
  const origToken = (await db.customerCard.findUniqueOrThrow({ where: { id: row.cc.id }, select: { walletToken: true } })).walletToken;
  await db.customerCard.update({ where: { id: row.cc.id }, data: { walletToken: "" } });
  const [t1, t2] = await Promise.all([ensureWalletToken({ id: row.cc.id, walletToken: "" }), ensureWalletToken({ id: row.cc.id, walletToken: "" })]);
  const stored = (await db.customerCard.findUniqueOrThrow({ where: { id: row.cc.id }, select: { walletToken: true } })).walletToken;
  ok(t1 === t2 && t1 === stored && stored.length >= 16, "ensureWalletToken: two concurrent first builds agree on the stored token");
  await db.customerCard.update({ where: { id: row.cc.id }, data: { walletToken: origToken } });

  // ---- 7d. the background sync queue: bounded concurrency, duplicate plain syncs coalesce ----
  const { syncWallets, drainWalletSyncs, walletQueueStats, SYNC_CONCURRENCY } = await import("../src/lib/wallet/sync");
  for (let i = 0; i < 12; i++) syncWallets(row.cc.id, { reason: "selftest" });
  const stats = walletQueueStats();
  ok(stats.running <= SYNC_CONCURRENCY && stats.running + stats.queued <= 2, `sync queue: 12 plain syncs of one card → ${stats.running} running, ${stats.queued} queued (duplicates dropped)`);
  await drainWalletSyncs();
  ok(walletQueueStats().running === 0 && walletQueueStats().queued === 0, "sync queue drained");
  await db.$disconnect();

  // ---- 5. Google save/delete callback (ECv2SigningOnly: root key → intermediate key → message) ----
  const { verifyCallback, lengthValue, SENDER_ID, PROTOCOL } = await import("../src/lib/wallet/googleCallback");
  const { generateKeyPairSync, createSign } = await import("crypto");
  const ec = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  type Pair = ReturnType<typeof ec>;
  const root = ec();
  const inter = ec();
  const rogue = ec();
  const spki = (k: Pair) => k.publicKey.export({ type: "spki", format: "der" }).toString("base64");
  const sign = (k: Pair, data: Buffer) => createSign("SHA256").update(data).sign(k.privateKey).toString("base64");
  const day = String(Date.now() + 86_400_000);
  const signedKey = JSON.stringify({ keyValue: spki(inter), keyExpiration: day });
  const msg = (over: Record<string, unknown> = {}) => JSON.stringify({ classId: `${google.issuerId}.cls`, objectId: `${google.issuerId}.${row.cc.id}`, eventType: "save", expTimeMillis: Date.now() + 60_000, count: 1, nonce: "n1", ...over });
  const body = (signedMessage: string, signer: Pair = inter, keySigner: Pair = root) => ({
    protocolVersion: PROTOCOL,
    intermediateSigningKey: { signedKey, signatures: [sign(keySigner, lengthValue(SENDER_ID, PROTOCOL, signedKey))] },
    signedMessage,
    signature: sign(signer, lengthValue(SENDER_ID, google.issuerId, PROTOCOL, signedMessage)),
  });
  const roots = [{ keyValue: spki(root), protocolVersion: PROTOCOL, keyExpiration: day }];
  const good = verifyCallback(body(msg()), google.issuerId, roots);
  ok(good.ok && good.event.eventType === "save" && good.event.objectId.endsWith(row.cc.id), "callback: a valid ECv2SigningOnly body verifies (root → intermediate → message)");
  const del = verifyCallback(body(msg({ eventType: "del", nonce: "n2" })), google.issuerId, roots);
  ok(del.ok && del.event.eventType === "del", "callback: delete events verify too");
  ok(!verifyCallback(body(msg(), rogue), google.issuerId, roots).ok, "callback: message signed by an unknown key is rejected");
  ok(!verifyCallback(body(msg(), inter, rogue), google.issuerId, roots).ok, "callback: intermediate key not signed by a root key is rejected");
  ok(!verifyCallback(body(msg()), "999", roots).ok, "callback: body addressed to another issuer is rejected");
  ok(!verifyCallback(body(msg({ expTimeMillis: Date.now() - 1 })), google.issuerId, roots).ok, "callback: expired message is rejected");
  const bad = verifyCallback({}, google.issuerId, roots);
  ok(!bad.ok && bad.status === 400, "callback: malformed body → 400");

  // ---- 6. credentials install helpers + preflight (the path the real files will take) ----
  const { toCertPem, toKeyPem, fromP12, certFacts, keyMatches, chainOk, isAppleWwdr, parseServiceAccount, renderEnv } = await import("../src/lib/wallet/credentials");
  const derOf = (pem: string) => Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(forge.pki.certificateFromPem(pem))).getBytes(), "binary");
  const leafDer = derOf(apple.certPem);
  ok(toCertPem(leafDer) === forge.pki.certificateToPem(forge.pki.certificateFromPem(apple.certPem)), "credentials: Apple's DER .cer converts to the same PEM");
  ok(toKeyPem(apple.keyPem).includes("PRIVATE KEY") && keyMatches(apple.certPem, toKeyPem(apple.keyPem)), "credentials: key PEM round-trips and matches the certificate");
  const encKey = forge.pki.encryptRsaPrivateKey(forge.pki.privateKeyFromPem(apple.keyPem), "pw-123", { algorithm: "aes256" });
  ok(keyMatches(apple.certPem, encKey, "pw-123") && !keyMatches(apple.certPem, encKey, "wrong"), "credentials: encrypted key accepted with its password only");
  const p12 = forge.pkcs12.toPkcs12Asn1(forge.pki.privateKeyFromPem(apple.keyPem), [forge.pki.certificateFromPem(apple.certPem), forge.pki.certificateFromPem(apple.wwdrPem)], "p12-pw", { algorithm: "3des" });
  const fromKeychain = fromP12(Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary"), "p12-pw");
  ok(keyMatches(fromKeychain.certPem, fromKeychain.keyPem) && certFacts(fromKeychain.certPem).uid === apple.passTypeId && fromKeychain.chainPems.length === 1, "credentials: Keychain .p12 → leaf certificate + key (+ chain)");
  const facts = certFacts(apple.certPem);
  ok(facts.uid === apple.passTypeId && facts.ou === apple.teamId, `credentials: pass type id and team id read from the certificate (${facts.uid} / ${facts.ou})`);
  ok(chainOk(apple.certPem, apple.wwdrPem).ok && !chainOk(apple.certPem, apple.certPem).ok && !isAppleWwdr(apple.wwdrPem), "credentials: chain verifies against its CA, not against itself; dev CA is not Apple's");
  ok(parseServiceAccount(google.serviceAccountJson).client_email.includes("@"), "credentials: service-account JSON parses");
  let saErr = "";
  try {
    parseServiceAccount(JSON.stringify({ type: "authorized_user", client_email: "a@b", private_key: "x" }));
  } catch (e) {
    saErr = (e as Error).message;
  }
  ok(/service_account/.test(saErr), "credentials: a non service-account JSON is refused");
  const env0 = "FOO=1\n# --- Wallet DEV credentials ---\nAPPLE_PASS_TYPE_ID=pass.local.dev\nAPPLE_PASS_CERT=xxx\nGOOGLE_WALLET_ISSUER_ID=1\n";
  const env1 = renderEnv(env0, { APPLE_PASS_TYPE_ID: "pass.sa.real", APPLE_PASS_CERT: "./certs/pass.pem", APPLE_TEAM_ID: "TEAM123456", APPLE_PASS_KEY_PASSWORD: null });
  ok(/^FOO=1$/m.test(env1) && /^APPLE_PASS_TYPE_ID=pass\.sa\.real$/m.test(env1) && /^APPLE_TEAM_ID=TEAM123456$/m.test(env1) && !/DEV credentials/.test(env1) && /^GOOGLE_WALLET_ISSUER_ID=1$/m.test(env1) && !/PASSWORD/.test(env1), "credentials: .env.local rewrite replaces, adds and drops the DEV banner");

  // the install CLI end to end (dry run, nothing written) on a DER certificate + PEM key + DER WWDR + service-account JSON
  const dir = mkdtempSync(path.join(tmpdir(), "silah-wallet-"));
  writeFileSync(path.join(dir, "pass.cer"), leafDer);
  writeFileSync(path.join(dir, "pass-key.pem"), apple.keyPem);
  writeFileSync(path.join(dir, "wwdr.cer"), derOf(apple.wwdrPem));
  writeFileSync(path.join(dir, "sa.json"), google.serviceAccountJson);
  let cli = "";
  try {
    cli = execFileSync(process.execPath, [path.join("node_modules", "tsx", "dist", "cli.mjs"), "--conditions=react-server", "scripts/wallet-install.ts", "--dry-run", "--apple-cert", path.join(dir, "pass.cer"), "--apple-key", path.join(dir, "pass-key.pem"), "--wwdr", path.join(dir, "wwdr.cer"), "--google", path.join(dir, "sa.json"), "--issuer", google.issuerId], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 });
  } catch (e) {
    cli = String((e as { stdout?: string }).stdout ?? "") + String((e as { stderr?: string }).stderr ?? "");
  }
  ok(cli.includes(`team ${apple.teamId}`) && cli.includes("would write certs/pass.pem, certs/pass-key.pem, certs/wwdr.pem, certs/google-service-account.json") && /apple: not ready/.test(cli), "wallet:install --dry-run converts the files, reads team + pass type id, reports the dev chain as not ready");

  const { walletPreflight } = await import("../src/lib/wallet/preflight");
  const pf = await walletPreflight({ origin: "http://localhost:3000", live: false });
  const st2 = (id: string) => pf.items.find((i) => i.id === id)?.state;
  ok(st2("apple-cert") === "ok" && st2("apple-chain") === "ok" && st2("apple-issuer") === "warn" && st2("google-key") === "warn" && st2("origin-https") === "fail" && !pf.ready.apple && !pf.ready.google, `preflight (offline): dev chain → cert ok, chain ok, issuer warn, google key warn, origin fail, not ready (${pf.items.length} items)`);

  console.log(failed ? `\n${failed} check(s) FAILED` : "\nall wallet checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("selftest crashed:", e);
  process.exit(1);
});
