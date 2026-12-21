// Readable text colours for tinted chips (segment / filter pills use a brand colour as text on a 10–15% tint of it),
// card labels, the join button and the builder's contrast check. Pure: client- and server-safe.

const lum = (r: number, g: number, b: number) => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/**
 * The same hue, darkened until it reaches `min` contrast against white (default 5.5:1, so it also passes 4.5:1 on a
 * light tint of itself). Invalid input falls back to the app's muted ink.
 */
export function inkOf(hex: string, min = 5.5): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#566375";
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  for (let i = 0; i < 20 && 1.05 / (lum(r, g, b) + 0.05) < min; i++) [r, g, b] = [r, g, b].map((v) => Math.round(v * 0.88));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
};
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a[0], a[1], a[2]), lum(b[0], b[1], b[2])];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const hexOf = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/** WCAG contrast ratio of two #RRGGBB colours (1–21), or null when either is not a 6-digit hex (review 2026-12-21C, A11Y-1/3). */
export function contrastRatio(a: string, b: string): number | null {
  const x = rgb(a);
  const y = rgb(b);
  return x && y ? ratio(x, y) : null;
}

/**
 * The background of a button with white text, in the merchant's colour (review 2026-12-21C, A11Y-1): the colour itself
 * when white reads on it at `min`, else the same hue darkened until it does. A near-grey (white, cream-grey, silver)
 * has no hue to keep, so it takes the brand teal, as before. Invalid input → the brand teal.
 */
export function readableAccent(bg: string, min = 4.5): string {
  const c = rgb(bg);
  if (!c) return "#0E3B43";
  if (ratio([255, 255, 255], c) >= min) return hexOf(c);
  if (Math.max(...c) - Math.min(...c) < 24) return "#0E3B43";
  return inkOf(hexOf(c), min).toUpperCase();
}

/**
 * A text colour that reads at `min` on every background given (the card's background and its strip colour; review
 * 2026-12-21C, A11Y-3): white when it passes, else the first background's hue darkened step by step, else near-black.
 * null when nothing passes on all of them (two backgrounds too far apart: one light, one dark).
 */
export function readableTextOn(bgs: string[], min = 4.5): string | null {
  const list = bgs.map(rgb).filter((c): c is number[] => !!c);
  if (!list.length) return null;
  const ok = (t: number[]) => list.every((b) => ratio(t, b) >= min);
  if (ok([255, 255, 255])) return "#FFFFFF";
  let c = list[0];
  for (let i = 0; i < 30; i++) {
    c = c.map((v) => Math.round(v * 0.85));
    if (ok(c)) return hexOf(c);
  }
  const ink = [6, 26, 29];
  return ok(ink) ? hexOf(ink) : null;
}

/**
 * The builder's check of the card's text colour (review 2026-12-21C, A11Y-3): against the card background, and against
 * the strip colour when the strip has no image (with an image the strip text is white on a scrim). null when it reads
 * at `min` everywhere (or a colour is not a valid hex yet); else the worst ratio, where it fails, and a suggestion
 * (null when no single text colour reads on both).
 */
export function textContrastIssue(
  d: { text: string; bg: string; stripBg: string; stripImage?: string },
  min = 4.5,
): { ratio: number; where: string; suggest: string | null } | null {
  const onBg = contrastRatio(d.text, d.bg);
  const onStrip = d.stripImage ? null : contrastRatio(d.text, d.stripBg);
  const badBg = onBg !== null && onBg < min;
  const badStrip = onStrip !== null && onStrip < min;
  if (!badBg && !badStrip) return null;
  const where = badBg && badStrip ? "خلفية البطاقة وخلفية الشريط" : badBg ? "خلفية البطاقة" : "خلفية الشريط";
  const worst = Math.min(badBg ? onBg! : Infinity, badStrip ? onStrip! : Infinity);
  const suggest = readableTextOn(d.stripImage ? [d.bg] : [d.bg, d.stripBg], min);
  return { ratio: Math.floor(worst * 10) / 10, where, suggest };
}

/**
 * A muted label colour for wallet passes: the text colour mixed toward the background (up to 45%), but never below
 * `min` contrast. If the merchant's own text colour already fails, it is returned unchanged.
 */
export function mutedOn(text: string, bg: string, min = 4.6): string {
  const t = rgb(text);
  const b = rgb(bg);
  if (!t || !b) return text;
  for (let k = 0.45; k > 0; k -= 0.05) {
    const c = t.map((v, i) => Math.round(v + (b[i] - v) * k));
    if (ratio(c, b) >= min) return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }
  return text;
}
