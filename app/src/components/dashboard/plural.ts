/**
 * Arabic counted noun: 1 → one, 2 → two, 3–10 → few (plural), 11–99 → many (singular accusative, «11 عميلا»).
 * Hundreds / thousands ending in 00, 01, 02 take the plain singular («100 عميل»، «1,000 زيارة»): the tanween of
 * `many` is dropped. Server- and client-safe.
 */
// the accusative ending of `many`: «ًا» / «اً», or a bare alef after lam («عميلا» is written without the mark, since
// WebKit misdraws lam-alef with tanween)
const C = String.fromCharCode;
const TANWEEN_END = new RegExp(`(${C(0x64b, 0x627)}|${C(0x627, 0x64b)}|(?<=${C(0x644)})${C(0x627)})$`);

export function arCount(n: number, [one, two, few, many]: [string, string, string, string]) {
  if (n === 1) return one;
  if (n === 2) return two;
  const k = n % 100;
  const num = new Intl.NumberFormat("en-US").format(n);
  if (k >= 3 && k <= 10) return `${num} ${few}`;
  if ((n === 0 || n >= 100) && k <= 2) return `${num} ${many.replace(TANWEEN_END, "")}`;
  return `${num} ${many}`;
}
