/**
 * Eased gradients (round 22, the owner's design rules): a two-colour gradient whose middle follows an ease-in-out curve
 * (mixed in oklch), so it has no flat, muddy linear middle and no visible edge where it starts or ends. Use it wherever
 * a gradient is built from data (card colours) or passed as an inline style; static ones live in globals.css.
 */
const T = [0, 0.15, 0.3, 0.45, 0.55, 0.7, 0.85, 1];
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** easeGradient("135deg", "#1F7A74", "#0E3B43") → linear-gradient(135deg in oklch, …8 eased stops…). `end` (%) where `to` is reached. */
export function easeGradient(direction: string, from: string, to: string, end = 100): string {
  const stops = T.map((t) => {
    const mix = Math.round(ease(t) * 1000) / 10;
    const color = mix <= 0 ? from : mix >= 100 ? to : `color-mix(in oklch, ${to} ${mix}%, ${from})`;
    return `${color} ${Math.round(t * end * 10) / 10}%`;
  });
  return `linear-gradient(${direction} in oklch, ${stops.join(", ")})`;
}

/** The brand teal panel behind phone previews (builder, lock screen, locations, promotions, messages). */
export const TEAL_PANEL = easeGradient("170deg", "#1F5A63", "#0E3B43");
