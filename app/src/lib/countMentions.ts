/**
 * Does a card text name a stamp count other than `n`? Latin / Arabic-Indic numbers and the Arabic ordinals used by the
 * templates («القهوة العاشرة», «السادسة علينا»). Pure: the builder warns with it when the merchant changes the stamp
 * count but the name, offer or description still says the old one (QA 2026-12-08 M5).
 */
const ORDINALS: Record<string, number> = {
  الثانية: 2, الثاني: 2, الثالثة: 3, الثالث: 3, الرابعة: 4, الرابع: 4, الخامسة: 5, الخامس: 5, السادسة: 6, السادس: 6,
  السابعة: 7, السابع: 7, الثامنة: 8, الثامن: 8, التاسعة: 9, التاسع: 9, العاشرة: 10, العاشر: 10,
};

export function mentionsOtherCount(text: string, n: number): boolean {
  const t = String(text ?? "").replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660));
  for (const m of t.matchAll(/\d+/g)) {
    const v = Number(m[0]);
    if (v >= 2 && v <= 30 && v !== n) return true;
  }
  for (const w of t.split(/[\s،,.!؟?«»"()]+/)) {
    const v = ORDINALS[w.replace(/^(و|ف|ب)(?=ال)/, "")];
    if (v && v !== n) return true;
  }
  return false;
}

const ORD_M = ["", "", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const ORD_F = ["", "", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];
/** «8 أختام», «12 ختمًا»: the noun that follows a stamp count written in digits. */
export const stampsWord = (n: number) => (n >= 3 && n <= 10 ? "أختام" : n >= 11 ? "ختمًا" : "ختم");

/**
 * The stamp count changed from `from` to `to`: rewrite what the template wrote about the old count, so the card does
 * not promise «اجمع 10 أختام» on an 8-stamp card (live test 2026-12-14). Only safe rewrites: a number followed by a
 * stamp word («10 أختام» → «8 أختام») and an ordinal of the old count («القهوة العاشرة» → «القهوة الثامنة», same
 * gender), the ordinal only for counts 2–10. Anything else stays, and the builder's note still points at it.
 */
export function retargetCount(text: string, from: number, to: number): string {
  if (!text || from === to) return text;
  let out = text.replace(/(^|[^\d٠-٩])(\d+|[٠-٩]+)(\s*)(أختام|ختمًا|ختما|ختم)(?![\u0600-\u06FF])/g, (all, pre: string, num: string, sp: string) => {
    const v = Number(num.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)));
    return v === from ? `${pre}${to}${sp || " "}${stampsWord(to)}` : all;
  });
  if (from >= 2 && from <= 10 && to >= 2 && to <= 10) {
    for (const [list, other] of [[ORD_F, ORD_F], [ORD_M, ORD_M]] as const) {
      const re = new RegExp(`(^|[\\s،,.!؟?«»"()]|[وفب])${list[from]}(?![\\u0600-\\u06FF])`, "g");
      out = out.replace(re, (_all, pre: string) => `${pre}${other[to]}`);
    }
  }
  return out;
}
