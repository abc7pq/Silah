/**
 * Round 41 (review 2026-12-21C), accessibility group A, the pure parts:
 *  - A11Y-1: the join button's background keeps white text at 4.5:1 (readableAccent), in the merchant's hue;
 *  - A11Y-2: card labels use mutedOn() (≥ 4.6:1) instead of an opacity (the «فاتح» preset failed at 60–65%);
 *  - A11Y-3: the builder's text-contrast check (textContrastIssue) and its suggestion (readableTextOn);
 *  - A11Y-4: an English card's «no expiry» is English (validUntil follows the card language);
 *  - INPUT-7: digits typed on an Arabic keyboard survive the builder's two digit filters.
 *
 *   npx tsx --conditions=react-server tests/unit/round41-a.test.ts
 */
import { issuerPhoneInput, multiRewardsInput } from "../../src/components/builder/digitFilters";
import { contrastRatio, mutedOn, readableAccent, readableTextOn, textContrastIssue } from "../../src/components/ui/color";
import { validUntil, NO_EXPIRY } from "../../src/components/customer/Pass";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const W = "#FFFFFF";
const r = (a: string, b: string) => contrastRatio(a, b) ?? 0;

// ---- contrastRatio ----
check("contrastRatio: white on black is 21", Math.abs(r(W, "#000000") - 21) < 0.01, String(r(W, "#000000")));
check("contrastRatio: symmetric", r(W, "#0E3B43") === r("#0E3B43", W));
check("contrastRatio: invalid hex → null", contrastRatio("#FFF", W) === null && contrastRatio("", W) === null);
check("contrastRatio: white on brand gold is about 2.2 (the finding)", r(W, "#D9A441") < 2.5, String(r(W, "#D9A441")));

// ---- A11Y-1: readableAccent ----
for (const bg of ["#D9A441", "#F97316", "#F87171", "#14B8A6", "#FACC15", "#5EEAD4", "#60A5FA", "#22C55E"]) {
  const a = readableAccent(bg);
  check(`readableAccent ${bg}: white text ≥ 4.5 (${a})`, r(W, a) >= 4.5, `${r(W, a).toFixed(2)}`);
  check(`readableAccent ${bg}: keeps a hue (not the grey fallback)`, a !== "#0E3B43", a);
}
check("readableAccent: a dark colour that already passes is kept", readableAccent("#0E3B43") === "#0E3B43" && readableAccent("#831843") === "#831843");
check("readableAccent: white → the brand teal (no hue to keep)", readableAccent("#FFFFFF") === "#0E3B43");
check("readableAccent: light grey → the brand teal", readableAccent("#E2E8F0") === "#0E3B43");
check("readableAccent: invalid → the brand teal", readableAccent("nope") === "#0E3B43");
check("readableAccent: lower case input passes through upper-cased", readableAccent("#0e3b43") === "#0E3B43");

// ---- A11Y-2: mutedOn for the «فاتح» preset ----
const light = { bg: "#FFFFFF", text: "#0E3B43" };
const lbl = mutedOn(light.text, light.bg);
check("mutedOn on «فاتح»: the label reads ≥ 4.6", r(lbl, light.bg) >= 4.6, `${lbl} ${r(lbl, light.bg).toFixed(2)}`);
check("mutedOn on «فاتح»: still lighter than the text (muted)", lbl !== light.text);
check("mutedOn: a failing text colour is returned unchanged", mutedOn("#FACC15", "#FFFFFF") === "#FACC15");

// ---- A11Y-3: the builder's check ----
const PRESETS = [
  { bg: "#0E3B43", text: "#FFFFFF", stripBg: "#1F7A74" },
  { bg: "#2B1A12", text: "#FFF7ED", stripBg: "#4A2E20" },
  { bg: "#134E4A", text: "#F0FDFA", stripBg: "#115E59" },
  { bg: "#831843", text: "#FFF1F2", stripBg: "#9D174D" },
  { bg: "#FFFFFF", text: "#0E3B43", stripBg: "#E2E8F0" },
  { bg: "#111827", text: "#F9FAFB", stripBg: "#1F2937" },
];
check("textContrastIssue: every builder preset passes", PRESETS.every((p) => textContrastIssue(p) === null), JSON.stringify(PRESETS.map((p) => textContrastIssue(p))));
const yellow = textContrastIssue({ bg: "#FACC15", text: "#FFFFFF", stripBg: "#FACC15" });
check("textContrastIssue: white on yellow is flagged on both", !!yellow && yellow.where === "خلفية البطاقة وخلفية الشريط" && yellow.ratio < 2, JSON.stringify(yellow));
check("textContrastIssue: the suggestion reads on both", !!yellow?.suggest && r(yellow.suggest, "#FACC15") >= 4.5, JSON.stringify(yellow));
const stripOnly = textContrastIssue({ bg: "#0E3B43", text: "#FFFFFF", stripBg: "#E2E8F0" });
check("textContrastIssue: a light strip under white text is flagged as the strip", stripOnly?.where === "خلفية الشريط", JSON.stringify(stripOnly));
check("textContrastIssue: …and no single colour reads on both → no suggestion", stripOnly?.suggest === null, JSON.stringify(stripOnly));
check(
  "textContrastIssue: a strip image hides the strip colour (white text on a scrim)",
  textContrastIssue({ bg: "#0E3B43", text: "#FFFFFF", stripBg: "#E2E8F0", stripImage: "/samples/coffee.svg" }) === null,
);
check("textContrastIssue: a half-typed hex is not judged", textContrastIssue({ bg: "#FFF", text: "#FFFFFF", stripBg: "#FF" }) === null);
const greys = textContrastIssue({ bg: "#9CA3AF", text: "#A3A3A3", stripBg: "#9CA3AF" });
check("textContrastIssue: two similar greys flagged, ratio floored to one decimal", !!greys && greys.ratio < 1.2 && greys.ratio === Math.floor(greys.ratio * 10) / 10, JSON.stringify(greys));
check("readableTextOn: white when it passes", readableTextOn(["#0E3B43"]) === "#FFFFFF");
const ink = readableTextOn(["#FFFFFF", "#E2E8F0"]);
check("readableTextOn: a dark text on light backgrounds", !!ink && r(ink, "#FFFFFF") >= 4.5 && r(ink, "#E2E8F0") >= 4.5, String(ink));
check("readableTextOn: nothing valid → null", readableTextOn(["x"]) === null);

// ---- A11Y-4: «no expiry» in the card language ----
check("validUntil: Arabic card, no expiry → Arabic", validUntil(null, { settings: { language: "ar" } }) === NO_EXPIRY);
check("validUntil: no config → Arabic (default)", validUntil(null) === NO_EXPIRY);
check("validUntil: English card, no expiry → «No expiry»", validUntil(null, { settings: { language: "en" } }) === "No expiry");
check("validUntil: a date is still the formatted date", /2027/.test(validUntil("2027-01-05T12:00:00Z", { settings: { language: "en" } })));

// ---- INPUT-7: the builder's two digit filters (StepInfo) ----
// the real filters StepInfo uses (review R41-TEST-1: the checks used to test copies)
const multi = multiRewardsInput;
const phone = issuerPhoneInput;
check("multi rewards: «٣، ٥، ٧» keeps its digits", multi("٣، ٥، ٧") === "3، 5، 7", multi("٣، ٥، ٧"));
check("multi rewards: Persian digits too", multi("۳,۵") === "3,5");
check("issuer phone: «٠٥٠ ١٢٣ ٤٥٦٧» keeps its digits", phone("٠٥٠ ١٢٣ ٤٥٦٧") === "050 123 4567", phone("٠٥٠ ١٢٣ ٤٥٦٧"));
check("issuer phone: letters still dropped", phone("05a0") === "050");

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
