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
