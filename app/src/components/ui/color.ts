// Readable text colours for tinted chips (segment / filter pills use a brand colour as text on a 10–15% tint of it).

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
