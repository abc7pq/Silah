/**
 * Round 19 (two-step sign-in): backup codes and secret sealing are pure. No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round19.test.ts
 */
import { randomBytes } from "crypto";
import { backupCodesLeft, hashBackupCode, looksLikeBackupCode, makeBackupCodes, normBackupCode, seal, unseal, spendBackupCode } from "../../src/lib/twoFactorCore";
import { newTotpSecret, totp, verifyTotp, totpStep } from "../../src/lib/totp";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

const { codes, stored } = makeBackupCodes();
check("10 codes, XXXX-XXXX, no look-alike characters", codes.length === 10 && codes.every((c) => /^[A-HJ-KMNP-Z2-9]{4}-[A-HJ-KMNP-Z2-9]{4}$/.test(c)), codes.join(" "));
check("codes are distinct", new Set(codes).size === 10);
check("stored holds hashes, not codes", !codes.some((c) => stored.includes(c)) && backupCodesLeft(stored) === 10);
const rest = spendBackupCode(stored, codes[3]);
check("a code is used up", rest !== null && backupCodesLeft(rest) === 9 && spendBackupCode(rest, codes[3]) === null);
check("lower case, spaces and no dash are accepted", spendBackupCode(stored, ` ${codes[0].toLowerCase().replace("-", " ")} `) !== null);
check("an unknown code is refused", spendBackupCode(stored, "AAAA-AAAA") === null);
check("broken stored JSON is refused, not thrown", spendBackupCode("not json", codes[0]) === null && backupCodesLeft("{") === 0);
check("normBackupCode", normBackupCode("ab12-cd34") === "AB12CD34");
check("a 6-digit number is not a backup code", !looksLikeBackupCode("123456") && !looksLikeBackupCode("12345678") && looksLikeBackupCode("K7QM-3XTP"));
check("hash is salted per purpose", hashBackupCode("K7QM3XTP") !== hashBackupCode("K7QM3XTQ") && hashBackupCode("k7qm-3xtp") === hashBackupCode("K7QM3XTP"));

const key = randomBytes(32);
const secret = newTotpSecret();
const sealed = seal(key, secret);
check("seal hides the secret and opens again", !sealed.includes(secret) && sealed.startsWith("v1.") && unseal(key, sealed) === secret);
check("a different key cannot open it", unseal(randomBytes(32), sealed) === null);
const parts = sealed.split(".");
parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
check("a changed value is refused", unseal(key, parts.join(".")) === null && unseal(key, "") === null);

// replay guard as used by lib/twoFactor (afterStep = the last accepted step)
const now = Date.now();
const step = verifyTotp(secret, totp(secret, now), { now });
check("TOTP code accepted once", step === totpStep(now) && verifyTotp(secret, totp(secret, now), { now, afterStep: step! }) === null);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
