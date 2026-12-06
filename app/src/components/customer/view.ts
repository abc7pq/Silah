// Display wrapper around passView() for every pass the customer sees (PWA, details, issue page, wallet previews).
// Pure; server- and client-safe.
import { fmtNum, fmtOpts, passView, type CardConfig, type CardState, type PassView } from "@/lib/cardModel";

/** "1,250.5 ر.س" -> "1,250.5 ر.س": the currency never wraps away from its number. */
export const nbCurrency = (s: string | undefined | null) => String(s ?? "—").replace(/ (ر\.س|SAR)(?=$|\s|\))/g, " $1");

/** Arabic counted noun for stamps with the card's number format: ختم واحد / ختمان / 3 أختام / 11 ختمًا. */
export function stampsLeftAr(n: number, cfg: CardConfig) {
  if (n === 1) return "ختم واحد";
  if (n === 2) return "ختمان";
  const num = fmtNum(n, cfg);
  return n >= 3 && n <= 10 ? `${num} أختام` : `${num} ختمًا`;
}

/**
 * passView() plus customer-facing copy fixes: currency kept with its number, correct Arabic stamp counts,
 * and a sentence instead of "—" when a points card has no rewards configured yet.
 */
export function passViewFor(cfg: CardConfig, st: CardState): PassView {
  const v = passView(cfg, st);
  const ar = fmtOpts(cfg).language !== "en";
  const fields = v.fields.map((f) => ({ ...f, value: nbCurrency(f.value) }));
  if (ar && cfg.type === "stamp" && v.grid && fields[0]) fields[0] = { ...fields[0], value: stampsLeftAr(v.grid.total - v.grid.filled, cfg) };
  if (cfg.type === "reward" && !cfg.settings.rewards.length && fields[1]) fields[1] = { ...fields[1], value: ar ? "لم تُحدَّد بعد" : "Not set yet" };
  return { ...v, headerValue: nbCurrency(v.headerValue), fields };
}
