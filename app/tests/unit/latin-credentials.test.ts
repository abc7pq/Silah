// Latin-only passwords and account e-mails (owner, 2026-12-20): the shared rule in src/lib/latin.ts and its use by
// passwordProblem. Run: npx tsx --conditions=react-server tests/unit/latin-credentials.test.ts
import {
  ACCOUNT_EMAIL_RE, EMAIL_BAD_MSG, EMAIL_LATIN_MSG, PASSWORD_LATIN_MSG, PASSWORD_SPACE_MSG, emailProblem, hasNonLatin, passwordCharsProblem,
} from "../../src/lib/latin";
import { passwordProblem } from "../../src/lib/passwordPolicy";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` → ${detail}`}`);
}

// hasNonLatin
check("plain Latin + symbols are Latin", !hasNonLatin("Coffee-Morning_7!@#$%^&*()"));
check("Arabic letters are not", hasNonLatin("قهوة123"));
check("Arabic-Indic digits are not", hasNonLatin("Coffee٢٠٢٦"));
check("an emoji is not", hasNonLatin("Coffee☕2026"));
check("a non-breaking space is not", hasNonLatin("Coffee Morning"));
check("empty is Latin", !hasNonLatin(""));

// passwordCharsProblem
check("Latin password: no char problem", passwordCharsProblem("Coffee-Morning-7") === null);
check("one Arabic letter → the Latin sentence", passwordCharsProblem("Coffeeق1234") === PASSWORD_LATIN_MSG);
check("Arabic digits → the Latin sentence", passwordCharsProblem("Coffee٢٠٢٦!") === PASSWORD_LATIN_MSG);
check("leading space → the space sentence", passwordCharsProblem(" Coffee1234") === PASSWORD_SPACE_MSG);
check("trailing space → the space sentence", passwordCharsProblem("Coffee1234 ") === PASSWORD_SPACE_MSG);
check("an inner space is fine (a passphrase)", passwordCharsProblem("coffee morning 7") === null);

// passwordProblem keeps its order: length first, then characters, then guessability
check("too short beats the Latin check", passwordProblem("قهوة") === "كلمة المرور 8 أحرف على الأقل");
check("Arabic 8+ → the Latin sentence through passwordProblem", passwordProblem("قهوة-الصباح-7") === PASSWORD_LATIN_MSG);
check("Latin but common → still guessable", passwordProblem("Password123") !== null && passwordProblem("Password123") !== PASSWORD_LATIN_MSG);
check("good Latin password accepted", passwordProblem("Test1234!") === null);
check("the e-mail's own name still refused", passwordProblem("noura.cafe2026", "noura.cafe@gmail.com") !== null);

// emailProblem
check("plain e-mail ok", emailProblem("noura@example.com") === null);
check("plus, dots and a subdomain ok", emailProblem("noura.cafe+silah@mail.example.co") === null);
check("trimmed before the check", emailProblem("  noura@example.com ") === null);
check("empty → ask for it", emailProblem("") === "أدخل البريد الإلكتروني");
check("Arabic letters → the Latin sentence", emailProblem("نورة@example.com") === EMAIL_LATIN_MSG);
check("Arabic domain → the Latin sentence", emailProblem("noura@مثال.com") === EMAIL_LATIN_MSG);
check("no @ → bad", emailProblem("noura.example.com") === EMAIL_BAD_MSG);
check("no dot in the domain → bad", emailProblem("noura@localhost") === EMAIL_BAD_MSG);
check("two @ → bad", emailProblem("noura@@example.com") === EMAIL_BAD_MSG);
check("a space inside → bad", emailProblem("noura @example.com") === EMAIL_BAD_MSG);
check("domain label cannot start with a dash", !ACCOUNT_EMAIL_RE.test("a@-example.com"));
check("the test addresses the suites use pass", emailProblem("e2e-r36-kiosk-abc123@silah.test") === null);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
