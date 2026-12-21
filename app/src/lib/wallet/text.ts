// Length caps for wallet text (review 2026-12-21C, INPUT-6). `s.slice(0, n)` counts UTF-16 code units, so a cap that
// falls inside an emoji («☕🍰», a flag, a skin-tone or ZWJ sequence) leaves half a character: a lone surrogate in
// pass.json / a Google payload, or «�» as the no-logo icon letter. These cut whole user-perceived characters
// (grapheme clusters), never more than `n` of them; a cluster is dropped whole rather than split.

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** The graphemes of `s` (code points where Intl.Segmenter is missing: never a split surrogate pair either way). */
function graphemes(s: string): string[] {
  if (!seg) return Array.from(s);
  const out: string[] = [];
  for (const g of seg.segment(s)) out.push(g.segment);
  return out;
}

/** At most `n` whole characters of `s`, and never more than `n` UTF-16 units (the provider caps count units too). */
export function cut(s: string, n: number): string {
  if (s.length <= n) return s;
  let out = "";
  for (const g of graphemes(s)) {
    if (out.length + g.length > n) break;
    out += g;
  }
  return out;
}

/** The first whole character of `s` ("" for an empty string): the icon letter of a brand that starts with an emoji. */
export function firstChar(s: string): string {
  return graphemes(s)[0] ?? "";
}
