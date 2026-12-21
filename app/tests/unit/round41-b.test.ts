/**
 * Round 41 (review 2026-12-21C), agent B — the pure parts:
 *  - INPUT-5: arabicFold() folds the Arabic letter variants for search (and matches Postgres translate());
 *  - INPUT-4: firstName() keeps compound first names and turns the placeholder «عميل» into «عميلنا»;
 *  - INPUT-8: cleanName() drops invisible fillers and treats a name with no letter or digit as empty;
 *  - PERF-3: CARD_SUMS rules scoped to one card translate exactly (segmentWhere(..., cardId).exact);
 *  - TIME-5: ageFrom() on the Riyadh calendar with month and day, and from Customer.birthday «dd/mm/yyyy».
 *
 *   npx tsx --conditions=react-server tests/unit/round41-b.test.ts
 */
import { arabicFold, cleanName, firstName, firstWord, FOLD_FROM, FOLD_TO } from "../../src/lib/phone";
import { matchRule, segmentWhere, type Rule, type SegRow } from "../../src/lib/segments";
import { ageFrom } from "../../src/components/dashboard/stats";
import { firstName as scannerFirstName } from "../../src/lib/scanner";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- INPUT-5: arabicFold ----
check("fold: أحمد = احمد", arabicFold("أحمد") === arabicFold("احمد"), arabicFold("أحمد"));
check("fold: إبراهيم / ابراهيم", arabicFold("إبراهيم") === "ابراهيم");
check("fold: آمنة → امنه", arabicFold("آمنة") === "امنه", arabicFold("آمنة"));
check("fold: فاطمة = فاطمه", arabicFold("فاطمة") === arabicFold("فاطمه"));
check("fold: مصطفى = مصطفي", arabicFold("مصطفى") === arabicFold("مصطفي"));
check("fold: tatweel removed (محـمد = محمد)", arabicFold("محـمد") === "محمد");
check("fold: harakat removed (مُحَمَّد = محمد)", arabicFold("مُحَمَّد") === "محمد");
check("fold: ؤ → و, ئ → ي", arabicFold("مؤمن هانئ") === "مومن هاني", arabicFold("مؤمن هانئ"));
check("fold: Latin lower-cased", arabicFold("Ahmad") === "ahmad");
check("fold: name search finds the hamza form", arabicFold("أحمد الشهري").includes(arabicFold("احمد")));
// the translate() strings: one replacement per folded letter, the rest (tatweel, harakat) deleted
check("FOLD_TO shorter than FOLD_FROM, 10 letters", FOLD_TO.length === 10 && FOLD_FROM.length > FOLD_TO.length, `${FOLD_TO.length}/${FOLD_FROM.length}`);
const sqlTranslate = (s: string) => [...s].map((ch) => { const i = FOLD_FROM.indexOf(ch); return i < 0 ? ch : (FOLD_TO[i] ?? ""); }).join("");
check("fold = translate() for Arabic text", ["أحمد", "فاطمة", "مصطفى", "محـمد", "مُحَمَّد", "مؤمن هانئ"].every((s) => sqlTranslate(s) === arabicFold(s)));

// matchRule on name folds both sides; the SQL pre-filter for a name is loose (never narrower than matchRule)
const row = { name: "أحمد الشهري", cardIds: [] } as unknown as SegRow;
check("matchRule: name contains «احمد» finds «أحمد»", matchRule(row, { field: "name", op: "contains", value: "احمد" }));
check("matchRule: name eq folds", matchRule(row, { field: "name", op: "eq", value: "احمد الشهرى" }));
check("segmentWhere: name contains is not exact (loose)", !segmentWhere([{ field: "name", op: "contains", value: "احمد" }]).exact && segmentWhere([{ field: "name", op: "contains", value: "احمد" }]).where.length === 0);

// ---- INPUT-4: firstName ----
check("firstName: «عبد الله الشهري» → «عبد الله»", firstName("عبد الله الشهري") === "عبد الله", firstName("عبد الله الشهري"));
check("firstName: «عبد الرحمن» → «عبد الرحمن»", firstName("عبد الرحمن") === "عبد الرحمن");
check("firstName: «أبو بكر» / «ابو بكر»", firstName("أبو بكر الصديق") === "أبو بكر" && firstName("ابو بكر") === "ابو بكر");
check("firstName: «ابن» / «بن» / «آل» / «أم» / «ام»", firstName("ابن سينا") === "ابن سينا" && firstName("بن علي") === "بن علي" && firstName("آل سعود") === "آل سعود" && firstName("أم خالد") === "أم خالد" && firstName("ام محمد") === "ام محمد");
check("firstName: plain names keep the first word", firstName("سارة القحطاني") === "سارة" && firstName("عبدالله") === "عبدالله");
check("firstName: a lone prefix stays itself", firstName("عبد") === "عبد");
check("firstName: «عميل» → «عميلنا»", firstName("عميل") === "عميلنا");
check("firstName: empty / blank → «عميلنا»", firstName("") === "عميلنا" && firstName("   ") === "عميلنا" && firstName(null) === "عميلنا");
check("firstWord: empty stays empty", firstWord("") === "");
check("scanner firstName keeps «عبد الله»", scannerFirstName("عبد الله الشهري") === "عبد الله");

// ---- INPUT-8: cleanName ----
check("cleanName: zero-width space only → empty", cleanName("​​") === "");
check("cleanName: Hangul filler only → empty", cleanName("ㅤ") === "");
check("cleanName: word joiner / BOM / RLM only → empty", cleanName("⁠﻿‏") === "");
check("cleanName: punctuation only → empty", cleanName("...") === "" && cleanName("- _ -") === "");
check("cleanName: RLO removed", cleanName("‮abc") === "abc");
check("cleanName: fillers inside a name removed", cleanName("سا​رةㅤ") === "سارة", cleanName("سا​رةㅤ"));
check("cleanName: a normal Arabic name kept", cleanName("  عبد الله   الشهري ") === "عبد الله الشهري");
check("cleanName: digits count as content", cleanName("7") === "7");

// ---- PERF-3: CARD_SUMS exact when one card scopes the segment ----
const C = "card_1";
const ex = (rules: Rule[], cardId?: string) => segmentWhere(rules, cardId).exact;
check("stamps gte with cardId: exact", ex([{ field: "stamps", op: "gte", value: "8" }], C));
check("stamps lt with cardId: exact", ex([{ field: "stamps", op: "lt", value: "10" }], C));
check("weekly «near reward» pair with cardId: exact", ex([{ field: "stamps", op: "gte", value: "8" }, { field: "stamps", op: "lt", value: "10" }], C));
check("gt / lte / eq / neq with cardId: exact", (["gt", "lte", "eq", "neq"] as const).every((op) => ex([{ field: "visits", op, value: "2" }], C)));
check("points (Float) gte 2.5 with cardId: exact", ex([{ field: "points", op: "gte", value: "2.5" }], C));
check("stamps (Int) gte 2.5 with cardId: not exact (falls back)", !ex([{ field: "stamps", op: "gte", value: "2.5" }], C));
check("stamps gte without cardId: still not exact (sum over cards)", !ex([{ field: "stamps", op: "gte", value: "8" }]));
check("rewardsEarned (two columns) with cardId: not exact", !ex([{ field: "rewardsEarned", op: "gte", value: "1" }], C));
const w = segmentWhere([{ field: "stamps", op: "gte", value: "8" }], C).where[0] as { cards?: { some?: Record<string, unknown> } };
check("stamps gte → cards.some {cardId, stamps: {gte: 8}}", w.cards?.some?.cardId === C && JSON.stringify(w.cards?.some?.stamps) === JSON.stringify({ gte: 8 }), JSON.stringify(w));
const lt = segmentWhere([{ field: "stamps", op: "lt", value: "10" }], C).where[0] as { AND?: { cards?: { some?: object; none?: Record<string, unknown> } }[] };
check("stamps lt → some({}) AND none({stamps gte 10})", JSON.stringify(lt.AND?.[1]?.cards?.none?.stamps) === JSON.stringify({ gte: 10 }) && lt.AND?.[0]?.cards?.some !== undefined, JSON.stringify(lt));
check("cardId in (no card scope): exact", ex([{ field: "cardId", op: "in", value: "abc,def" }]));

// ---- TIME-5: ageFrom on the Riyadh calendar ----
const jan1Riyadh = new Date("2026-01-01T00:30:00+03:00"); // still 2025 in UTC
check("ageFrom: 20/11/2008 on 1 Jan 2026 is 17 (birthday not yet)", ageFrom("20/11/2008", null, new Date("2026-01-15T09:00:00+03:00")) === 17);
check("ageFrom: 20/11/2008 on 20 Nov 2026 is 18", ageFrom("20/11/2008", null, new Date("2026-11-20T09:00:00+03:00")) === 18);
check("ageFrom: Riyadh New Year (UTC still last year)", ageFrom(null, 2000, jan1Riyadh) === 26, String(ageFrom(null, 2000, jan1Riyadh)));
check("ageFrom: 01/01/2000 at 00:30 on 1 Jan 2026 Riyadh is 26", ageFrom("01/01/2000", null, jan1Riyadh) === 26);
check("ageFrom: Customer.birthday dd/mm/yyyy when no dob", ageFrom(null, null, new Date("2026-06-01T12:00:00Z"), "15/03/1990") === 36);
check("ageFrom: birthday without a year is unknown", ageFrom(null, null, new Date("2026-06-01T12:00:00Z"), "15/03") === null);
check("ageFrom: extra.dob wins over the birthday column", ageFrom("01/01/2000", null, new Date("2026-06-01T12:00:00Z"), "01/01/1980") === 26);
check("ageFrom: yyyy-mm-dd", ageFrom("2008-11-20", null, new Date("2026-11-19T12:00:00Z")) === 17);
check("ageFrom: future year → null", ageFrom("01/01/2030", null, new Date("2026-06-01T12:00:00Z")) === null);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
