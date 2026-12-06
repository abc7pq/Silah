// Install the real wallet credentials: converts the files Apple / Google hand out, checks they belong together,
// copies them into ./certs and points .env.local at them (the self-signed DEV lines are replaced).
//
//   npm run wallet:install -- --apple-cert pass.cer --apple-key pass-key.pem --wwdr AppleWWDRCAG4.cer
//   npm run wallet:install -- --apple-p12 Certificates.p12 --password "<export password>" --wwdr AppleWWDRCAG4.cer
//   npm run wallet:install -- --google wallet-service-account.json --issuer 3388000000012345678
//   npm run wallet:install -- --origin https://silah.sa            (sets NEXT_PUBLIC_APP_URL)
//   add --dry-run to see what would be written, --fetch-wwdr to download Apple's WWDR G4 when --wwdr is omitted.
//   The key / .p12 password may come from WALLET_KEY_PASSWORD instead of --password. The previous .env.local is kept
//   as .env.local.bak-<timestamp>.
// Apple's Team ID and Pass Type ID are read from the certificate itself (OU / UID), so nothing has to be typed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { certFacts, chainOk, fromP12, isAppleWwdr, keyMatches, parseServiceAccount, renderEnv, toCertPem, toKeyPem } from "../src/lib/wallet/credentials";

const WWDR_G4_URL = "https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const read = (p: string) => {
  if (!existsSync(p)) throw new Error(`file not found: ${p}`);
  return readFileSync(p);
};

async function main() {
  const dry = flag("dry-run");
  const certsDir = path.resolve("certs");
  const envFile = path.resolve(".env.local");
  const values: Record<string, string | null> = {};
  const files: Record<string, string> = {};
  const notes: string[] = [];
  // the key / .p12 password: --password on the command line, or WALLET_KEY_PASSWORD in the environment (keeps it out of
  // the shell history)
  const password = arg("password") ?? process.env.WALLET_KEY_PASSWORD ?? "";

  // ---- Apple ----
  const p12 = arg("apple-p12");
  const certPath = arg("apple-cert");
  if (p12 || certPath) {
    let certPem: string;
    let keyPem: string;
    if (p12) {
      const r = fromP12(read(p12), password);
      certPem = r.certPem;
      keyPem = r.keyPem;
      if (r.chainPems.length) notes.push(`the .p12 also carried ${r.chainPems.length} chain certificate(s); only the leaf is used`);
    } else {
      certPem = toCertPem(read(certPath!));
      const keyPath = arg("apple-key");
      if (!keyPath) throw new Error("--apple-key <pass-key.pem> is required with --apple-cert (the key made with the CSR)");
      keyPem = toKeyPem(read(keyPath), password);
    }
    const f = certFacts(certPem);
    if (!f.uid.startsWith("pass.")) throw new Error(`this certificate is "${f.cn}" (UID "${f.uid}"), not a Pass Type ID certificate — create one under Identifiers › Pass Type IDs › Create Certificate`);
    if (!keyMatches(certPem, keyPem)) throw new Error("the private key does not belong to this certificate (use the key generated with the CSR you uploaded)");
    if (f.notAfter < new Date()) throw new Error(`the certificate expired on ${f.notAfter.toISOString().slice(0, 10)}`);
    let wwdrPem: string;
    const wwdrPath = arg("wwdr");
    if (wwdrPath) wwdrPem = toCertPem(read(wwdrPath));
    else if (flag("fetch-wwdr")) {
      const r = await fetch(WWDR_G4_URL, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`download of ${WWDR_G4_URL} failed: ${r.status}`);
      wwdrPem = toCertPem(Buffer.from(await r.arrayBuffer()));
      notes.push(`WWDR G4 downloaded from ${WWDR_G4_URL}`);
    } else throw new Error(`--wwdr <AppleWWDRCAG4.cer> is required (download it from https://www.apple.com/certificateauthority/ or pass --fetch-wwdr)`);
    const chain = chainOk(certPem, wwdrPem);
    if (!chain.ok) throw new Error(`WWDR mismatch: ${chain.reason}`);
    if (!isAppleWwdr(wwdrPem)) notes.push("warning: the WWDR certificate is not Apple's — iPhones will reject the passes");
    files["certs/pass.pem"] = certPem;
    files["certs/pass-key.pem"] = keyPem;
    files["certs/wwdr.pem"] = wwdrPem;
    Object.assign(values, { APPLE_PASS_TYPE_ID: f.uid, APPLE_TEAM_ID: f.ou, APPLE_PASS_CERT: "./certs/pass.pem", APPLE_PASS_KEY: "./certs/pass-key.pem", APPLE_PASS_KEY_PASSWORD: null, APPLE_WWDR_CERT: "./certs/wwdr.pem" });
    console.log(`Apple: ${f.cn} · team ${f.ou} · issued by ${f.issuerCn} · valid until ${f.notAfter.toISOString().slice(0, 10)}`);
  }

  // ---- Google ----
  const sa = arg("google");
  const issuer = arg("issuer");
  if (sa || issuer) {
    if (!sa) throw new Error("--google <service-account.json> is required with --issuer");
    const text = read(sa).toString("utf8");
    const j = parseServiceAccount(text);
    const issuerId = issuer ?? process.env.GOOGLE_WALLET_ISSUER_ID ?? "";
    if (!/^\d{6,}$/.test(issuerId)) throw new Error("--issuer <Issuer ID> is required: the long number under Google Wallet API in the Google Pay & Wallet Console");
    if (!/\.iam\.gserviceaccount\.com$/.test(j.client_email)) notes.push(`warning: ${j.client_email} is not a Google service-account address`);
    files["certs/google-service-account.json"] = text.endsWith("\n") ? text : text + "\n";
    Object.assign(values, { GOOGLE_WALLET_ISSUER_ID: issuerId, GOOGLE_WALLET_SERVICE_ACCOUNT: "./certs/google-service-account.json" });
    console.log(`Google: issuer ${issuerId} · ${j.client_email}${j.project_id ? ` · project ${j.project_id}` : ""}`);
    console.log("  remember: add this e-mail under Users (role Developer) in the Google Pay & Wallet Console.");
  }

  // ---- origin ----
  const origin = arg("origin");
  if (origin) {
    if (!/^https:\/\/[^/\s]+$/.test(origin.replace(/\/+$/, ""))) throw new Error("--origin must be an https origin without a path, e.g. https://silah.sa");
    values.NEXT_PUBLIC_APP_URL = origin.replace(/\/+$/, "");
  }

  if (!Object.keys(values).length) {
    console.log("nothing to install. Examples:\n  npm run wallet:install -- --apple-cert pass.cer --apple-key pass-key.pem --wwdr AppleWWDRCAG4.cer\n  npm run wallet:install -- --apple-p12 Certificates.p12 --password ... --wwdr AppleWWDRCAG4.cer\n  npm run wallet:install -- --google service-account.json --issuer 3388000000012345678\n  npm run wallet:install -- --origin https://silah.sa");
    process.exit(2);
  }

  const current = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
  const next = renderEnv(current, values);
  if (dry) {
    console.log(`\n--dry-run: would write ${Object.keys(files).join(", ") || "(no files)"} and set ${Object.keys(values).filter((k) => values[k] !== null).join(", ")} in .env.local`);
  } else {
    // .env.local also holds the VAPID keys and the session secret: keep a copy before rewriting it (same folder, so the
    // .gitignore `.env*` rule covers it)
    if (current) {
      const bak = `${envFile}.bak-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
      writeFileSync(bak, current, { mode: 0o600 });
      console.log(`backup of the previous .env.local: ${path.basename(bak)}`);
    }
    if (Object.keys(files).length) mkdirSync(certsDir, { recursive: true });
    for (const [rel, content] of Object.entries(files)) writeFileSync(path.resolve(rel), content, { mode: 0o600 });
    writeFileSync(envFile, next);
    console.log(`\nwrote ${Object.keys(files).join(", ") || "(no files)"}; updated .env.local (${Object.keys(values).filter((k) => values[k] !== null).join(", ")})`);
  }
  for (const n of notes) console.log(`note: ${n}`);

  // ---- preflight on the new values ----
  for (const [k, v] of Object.entries(values)) if (v === null) delete process.env[k]; else process.env[k] = v;
  const { formatPreflight, walletPreflight } = await import("../src/lib/wallet/preflight");
  const { resetWalletEnv } = await import("../src/lib/wallet/env");
  resetWalletEnv();
  const p = await walletPreflight({ origin: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000", live: flag("live") });
  console.log("\n" + formatPreflight(p));
  console.log("\nnext: restart the server (restart-dev.cmd / your process manager), open الإعدادات › المحافظ الرقمية — both badges must read «مفعّل» — then `npm run wallet:preflight -- --live`.");
}

main().catch((e) => {
  console.error(`\n✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
