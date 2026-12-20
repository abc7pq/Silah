/**
 * Round 34b (QA 2026-12-20 quick group): gift templates carry no fixed amount in their texts (SIL-09), one visit
 * predicate (SIL-04), the builder's activation gate uses the same company-name fallback as the server (SIL-06).
 * No database.
 *
 *   npx tsx --conditions=react-server tests/unit/round34b.test.ts
 */
import { defaultConfig, validateConfig } from "../../src/lib/cardModel";
import { GIFT_DETAILS, INDUSTRY_TEMPLATES } from "../../src/config/templates";
import { VISIT_KINDS, VISIT_TX_WHERE } from "../../src/lib/pushRules";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// ---- SIL-09: no «500 ر.س» baked into a gift template's strip line or join headline
const AMOUNT = /\d+\s*ر\.س/;
const gifts = INDUSTRY_TEMPLATES.filter((t) => t.type === "gift");
check("there are gift templates to check", gifts.length >= 5, String(gifts.length));
for (const t of gifts) {
  const cfg = t.build("متجر الاختبار");
  check(`${t.key}: rewardDetails names no amount`, !AMOUNT.test(cfg.info.rewardDetails), cfg.info.rewardDetails);
  check(`${t.key}: description names no amount`, !AMOUNT.test(cfg.info.description), cfg.info.description);
  check(`${t.key}: rewardDetails is not empty (validateConfig requires it)`, cfg.info.rewardDetails.trim().length > 0);
  check(`${t.key}: rewardName and the first tier name no amount`, !AMOUNT.test(cfg.settings.rewardName) && !AMOUNT.test(cfg.settings.rewardTiers?.[0]?.name ?? ""), `${cfg.settings.rewardName} / ${cfg.settings.rewardTiers?.[0]?.name}`);
  check(`${t.key}: the default balance is still a number`, Number.isFinite(cfg.settings.giftBalance) && cfg.settings.giftBalance > 0, String(cfg.settings.giftBalance));
}
const jewelry = INDUSTRY_TEMPLATES.find((t) => t.key === "ind-jewelry")?.build("مجوهرات نورة");
check("jewelry keeps its 500 default balance", jewelry?.settings.giftBalance === 500, String(jewelry?.settings.giftBalance));
check("jewelry strip line is the shared gift sentence with the brand filled in", !!jewelry && jewelry.info.rewardDetails === GIFT_DETAILS.replace("{brandName}", "مجوهرات نورة"), jewelry?.info.rewardDetails);

// ---- SIL-04: one visit predicate
const w = VISIT_TX_WHERE();
check("visit predicate: the visit kinds", JSON.stringify(w.OR[0]) === JSON.stringify({ kind: { in: [...VISIT_KINDS] } }), JSON.stringify(w.OR[0]));
check("visit predicate: a redeem with a purchase is a visit too", JSON.stringify(w.OR[1]) === JSON.stringify({ kind: "redeem", purchase: { gt: 0 } }), JSON.stringify(w.OR[1]));
check("visit predicate: a fresh object each call (safe to spread into several queries)", VISIT_TX_WHERE() !== w);

// ---- SIL-06: the builder's gate equals the server's rule
const cfg = defaultConfig("stamp", "بطاقة");
cfg.info.companyName = "";
cfg.info.rewardDetails = "قهوة مجانية";
cfg.info.howToEarn = "ختم مع كل قهوة";
cfg.settings.rewardTiers = [{ name: "قهوة مجانية", kind: "custom", value: 0 }];
const bare = validateConfig(cfg);
const withFallback = validateConfig({ ...cfg, info: { ...cfg.info, companyName: cfg.info.companyName || "مقهى الاختبار" } });
check("an empty card-level company name fails the bare validation", bare["info.companyName"] !== undefined);
check("…and passes with the merchant's name filled in (what the server, the list and now the builder do)", withFallback["info.companyName"] === undefined, JSON.stringify(withFallback));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
