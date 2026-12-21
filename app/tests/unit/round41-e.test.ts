/**
 * Round 41 (review 2026-12-21C), the wallet protocol group, pure parts:
 *  - INPUT-6: grapheme-safe caps (`cut`, `firstChar`) and their use in pass.json / Google payloads;
 *  - WALLETPROTO-1: a Google delete clears the legacy «google» word's evidence (walletState, googleTracked);
 *  - WALLETPROTO-3: the signed hero URL (no serial in it; a valid signature verifies, a changed one does not) and a
 *    removed (INACTIVE) object keeps its hero;
 *  - WALLETPROTO-4: messages pruned to the newest 8 before an addMessage;
 *  - WALLETPROTO-5: the conservative «passes updated since» tag;
 *  - WALLETPROTO-6: Code 128 gets a QR fallback, and the legacy key carries the QR.
 *
 *   npx tsx --conditions=react-server tests/unit/round41-e.test.ts
 */
import { cut, firstChar } from "../../src/lib/wallet/text";
import { googleEvidence, walletState } from "../../src/lib/wallet/state";
import { googleTracked, heroImageUrl, heroSig, loyaltyClass, loyaltyObject, MESSAGE_KEEP, prunedMessages, verifyHeroSig } from "../../src/lib/wallet/google";
import { passBarcodes, passesUpdatedTag, passJson } from "../../src/lib/wallet/apple";
import type { PassContent } from "../../src/lib/wallet/content";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
const loneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

// ---- INPUT-6: cut / firstChar ----
check("cut: a short string is unchanged", cut("قهوة", 10) === "قهوة");
check("cut: plain text cut at n units", cut("abcdef", 3) === "abc");
const emo = "a".repeat(199) + "🍰b";
check("cut: an emoji across the cap is dropped whole, no lone surrogate", cut(emo, 200) === "a".repeat(199) && !loneSurrogate(cut(emo, 200)), JSON.stringify(cut(emo, 200).slice(-3)));
check("cut: never longer than n UTF-16 units", cut("☕🍰🍩🍪", 5).length <= 5 && cut("☕🍰🍩🍪", 5) === "☕🍰🍩", cut("☕🍰🍩🍪", 5));
check("cut: a ZWJ family stays whole or is dropped", !loneSurrogate(cut("x👨‍👩‍👧", 4)) && cut("x👨‍👩‍👧", 4) === "x");
check("firstChar: an emoji brand gives the whole emoji", firstChar("🍩 دونات") === "🍩");
check("firstChar: Arabic brand gives its first letter", firstChar("قهوة") === "ق");
check("firstChar: empty gives empty", firstChar("") === "");

// a pass content with emoji on every capped field
const content = (o: Partial<PassContent> = {}): PassContent =>
  ({
    lang: "ar", brand: "🍩".repeat(30), cardName: "☕".repeat(40), description: "د".repeat(199) + "🍰", holder: "🍪".repeat(40), serial: "123456-789-012",
    header: { key: "h", label: "🎁".repeat(30), value: "5 من 10" }, fields: [], aux: [], back: [{ key: "b", label: "🎉".repeat(30), value: "x" }], links: [], locations: [{ lat: 1, lng: 2, radius: 100, text: "م".repeat(119) + "🎈" }],
    colors: { bg: "#0E3B43", fg: "#FFFFFF", label: "#D9A441" }, hasLogo: false, message: "", removed: false, voided: false, expiresAt: null,
    barcode: { format: "code128", message: "ABCD1234", altText: "ABCD-1234" }, stampGrid: null,
    ...o,
  }) as unknown as PassContent;
const appleCfg = { passTypeId: "pass.test", teamId: "T" } as Parameters<typeof passJson>[1];
const pj = passJson(content(), appleCfg, { origin: "https://x.test", token: "t", cardSlug: "s" });
const pjText = JSON.stringify(pj);
check("pass.json: no lone surrogate after the caps", !loneSurrogate(String(pj.description)) && !loneSurrogate(String(pj.logoText)) && !loneSurrogate(pjText));
check("pass.json: description ≤ 200 units, logoText ≤ 40", String(pj.description).length <= 200 && String(pj.logoText).length <= 40);

// ---- WALLETPROTO-6: barcodes ----
const bcs = pj.barcodes as { format: string; message: string }[];
check("Code 128: two entries, Code 128 first then a QR with the same message", bcs.length === 2 && bcs[0].format === "PKBarcodeFormatCode128" && bcs[1].format === "PKBarcodeFormatQR" && bcs[1].message === "ABCD1234");
check("Code 128: the legacy `barcode` key is the QR", (pj.barcode as { format: string }).format === "PKBarcodeFormatQR");
const qr = passBarcodes({ format: "PKBarcodeFormatQR", message: "m", messageEncoding: "iso-8859-1", altText: "a" });
check("QR / PDF417: one entry, unchanged", qr.length === 1 && passBarcodes({ format: "PKBarcodeFormatPDF417", message: "m", messageEncoding: "iso-8859-1", altText: "a" }).length === 1);
const pjQr = passJson(content({ barcode: { format: "qr", message: "M", altText: "A" } } as Partial<PassContent>), appleCfg, { origin: "https://x.test", token: "t", cardSlug: "s" });
check("QR card: barcode key equals the single barcodes entry", JSON.stringify(pjQr.barcode) === JSON.stringify((pjQr.barcodes as unknown[])[0]));

// ---- WALLETPROTO-5: conservative tag ----
const now = 1_800_000_000_000;
check("tag: a value ahead of the clock is pulled back to now − 5 s", passesUpdatedTag(now + 3000, now) === String(now - 5000));
check("tag: an older value is kept", passesUpdatedTag(now - 60_000, now) === String(now - 60_000));
check("tag: exactly now − 5 s is kept", passesUpdatedTag(now - 5000, now) === String(now - 5000));

// ---- WALLETPROTO-1: Google delete ----
const ex = (o: Record<string, unknown>) => JSON.stringify(o);
check("legacy word «google» with no delete still counts", googleEvidence("google", {}) && walletState({ installedVia: "google", extra: "{}" }).google);
check("legacy word «google» after a delete callback no longer counts", !googleEvidence("google", { googleRemovedAt: "2026-12-21T10:00:00Z" }) && !walletState({ installedVia: "google", extra: ex({ googleRemovedAt: "2026-12-21T10:00:00Z" }) }).inWallet);
check("a confirmed save counts whatever the word", googleEvidence("", { googleConfirmedAt: "2026-12-21T10:00:00Z" }));
// the callback's del patch: word cleared + confirmation removed → state follows what is left
const afterDel = { installedVia: "", extra: ex({ googleRemovedAt: "2026-12-21T10:00:00Z", webAt: "2026-12-20T10:00:00Z" }) };
const s1 = walletState(afterDel);
check("after a Google delete of a web card: web, not in a wallet (the notification bar shows)", !s1.google && !s1.inWallet && s1.via === "pwa");
const s2 = walletState({ installedVia: "", extra: ex({ googleRemovedAt: "x" }), appleDevices: 1 });
check("after a Google delete with a registered iPhone: apple", s2.apple && s2.via === "apple");
check("googleTracked: false after the delete (word cleared)", !googleTracked(afterDel));
check("googleTracked: false for a legacy word with googleRemovedAt", !googleTracked({ installedVia: "google", extra: ex({ googleRemovedAt: "x" }) }));
check("googleTracked: true for a legacy word with no delete", googleTracked({ installedVia: "google", extra: "{}" }));

// ---- WALLETPROTO-3: signed hero URL ----
const sig = heroSig("card1", "cc1", "v1-abc");
check("hero signature verifies", verifyHeroSig("card1", "cc1", "v1-abc", sig));
check("hero signature refuses another customer card / version / card / garbage", !verifyHeroSig("card1", "cc2", "v1-abc", sig) && !verifyHeroSig("card1", "cc1", "v2", sig) && !verifyHeroSig("card2", "cc1", "v1-abc", sig) && !verifyHeroSig("card1", "cc1", "v1-abc", "x"));
const url = new URL(heroImageUrl("https://x.test", "card1", "cc1", "v1-abc"));
check("hero URL: cc, v and a verifying sig; no serial", url.pathname === "/api/wallet/img/card1/strip.png" && !url.searchParams.has("serial") && verifyHeroSig("card1", url.searchParams.get("cc") ?? "", url.searchParams.get("v") ?? "", url.searchParams.get("sig") ?? ""));
const gcfg = { issuerId: "3388" } as Parameters<typeof loyaltyObject>[2];
const row = { id: "cc1", card: { id: "card1", slug: "s" } } as unknown as Parameters<typeof loyaltyObject>[0];
const live = loyaltyObject(row, content(), gcfg, "https://x.test", "v1-abc") as { heroImage?: { sourceUri: { uri: string } } };
check("active object: hero is the signed URL without the serial", !!live.heroImage && !live.heroImage.sourceUri.uri.includes("123456") && live.heroImage.sourceUri.uri.includes("sig="));
const gone = loyaltyObject(row, content({ removed: true }), gcfg, "https://x.test", "v2-abc") as Record<string, unknown>;
check("removed (INACTIVE) object: no heroImage in the PATCH (Google keeps the old one)", gone.state === "INACTIVE" && !("heroImage" in gone));
const gobj = JSON.stringify(live) + JSON.stringify(loyaltyClass(row, content(), gcfg, "https://x.test"));
check("Google payloads: no lone surrogate after the caps", !loneSurrogate(gobj));

// ---- WALLETPROTO-4: prune ----
const msgs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}` }));
check("prune: up to 8 messages untouched", prunedMessages(msgs(8)) === null && prunedMessages(undefined) === null && prunedMessages([]) === null);
const p9 = prunedMessages(msgs(9)) as { id: string }[];
check("prune: 9 → the newest 8 (so the object holds 9 after addMessage)", MESSAGE_KEEP === 8 && p9.length === 8 && p9[0].id === "m1" && p9[7].id === "m8");
const p10 = prunedMessages(msgs(10)) as { id: string }[];
check("prune: 10 → the newest 8", p10.length === 8 && p10[0].id === "m2");

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
