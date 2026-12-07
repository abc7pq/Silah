/**
 * Prints the three environment lines for the platform-owner admin area (/admin) and a QR code for the authenticator app.
 *
 *   npm run admin:setup -- --email owner@example.com            # generates a strong password and prints it once
 *   ADMIN_PASSWORD='your own' npm run admin:setup -- --email owner@example.com
 *   npm run admin:setup -- --email owner@example.com --keep-totp ABCD...   # new password, same authenticator entry
 *
 * Put the three lines in the server's app/.env.local (and restart the service). Nothing is written by this script and
 * nothing touches the database. Running it again with a new password or secret signs out any open admin session.
 */
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import { base32Decode, newTotpSecret, otpauthUrl, totp } from "../src/lib/totp";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("usage: npm run admin:setup -- --email owner@example.com [--keep-totp SECRET]");
    process.exit(2);
  }
  const given = process.env.ADMIN_PASSWORD;
  if (given !== undefined && given.length < 12) {
    console.error("ADMIN_PASSWORD must be at least 12 characters");
    process.exit(2);
  }
  const password = given ?? randomBytes(15).toString("base64url");
  const keep = arg("keep-totp")?.toUpperCase().replace(/\s/g, "");
  if (keep && !base32Decode(keep)?.length) {
    console.error("--keep-totp is not a valid base32 secret");
    process.exit(2);
  }
  const secret = keep || newTotpSecret();
  const hash = await bcrypt.hash(password, 12);
  const url = otpauthUrl(secret, email);

  console.log("\n# ---- add to app/.env.local on the server, then restart silah.service ----");
  console.log(`ADMIN_EMAIL="${email}"`);
  console.log(`ADMIN_PASSWORD_HASH_B64="${Buffer.from(hash).toString("base64")}"`);
  console.log(`ADMIN_TOTP_SECRET="${secret}"`);
  console.log("# -------------------------------------------------------------------------\n");
  if (!given) console.log(`Password (shown once, save it in your password manager): ${password}\n`);
  if (!keep) {
    console.log("Scan this with Google Authenticator / Microsoft Authenticator / 1Password:\n");
    console.log(await QRCode.toString(url, { type: "terminal", small: true }));
    console.log(`Or enter the key by hand: ${secret.replace(/(.{4})/g, "$1 ").trim()}  (time-based, 6 digits)\n`);
    console.log(`Check: the app should show ${totp(secret)} right now (changes every 30 s).\n`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
