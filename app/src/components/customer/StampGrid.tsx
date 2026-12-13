// Stamp grid of the pass strip. Kept apart from WalletPass so server-rendered customer pages (PWA, issue page) can use
// it without pulling WalletPass's client barcode chunk (LazyLinear -> barcodeCore -> qrcode) into their client bundle.
import { Icon } from "@/components/Icon";
import type { CardConfig } from "@/lib/cardModel";
import { StampIcon } from "@/components/builder/stampIcons";

function gridCols(total: number) {
  if (total <= 5) return total;
  if (total <= 10) return Math.ceil(total / 2);
  if (total <= 12) return 6;
  if (total <= 21) return 7;
  return Math.min(10, Math.ceil(total / 3));
}

const alpha = (hex: string, a: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + a : hex);

/**
 * Stamp cards: `filled` stamps are lit and the last empty slot shows the gift.
 * Prepaid packs (kind "visits"): `filled` = used visits, drawn dim; the remaining visits stay lit and there is no gift.
 */
export function StampGrid({ cfg, total, filled, onImage, kind = "stamps" }: { cfg: CardConfig; total: number; filled: number; onImage: boolean; kind?: "stamps" | "visits" }) {
  const d = cfg.design;
  const cols = gridCols(total);
  const small = total > 12;
  const visits = kind === "visits";
  return (
    <div className={`grid ${total > 20 ? "gap-[4px]" : "gap-[6px]"}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: total }, (_, i) => {
        const on = visits ? i >= filled : i < filled;
        const last = !visits && i === total - 1 && !on;
        const style: React.CSSProperties = on
          ? { background: d.stampBg, color: d.stampOn, borderColor: d.outline, boxShadow: "0 1px 3px color-mix(in oklch, var(--shadow-color) 25%, transparent)" }
          : {
              // on a photo the empty circle is mostly opaque, so the image (e.g. the cup in the coffee strip) does not show through it
              background: alpha(d.stampBg, onImage ? "A6" : "40"),
              color: d.stampOff,
              borderColor: alpha(d.outline, "73"),
              backdropFilter: onImage ? "blur(3px)" : undefined,
            };
        return (
          <div key={i} className="mx-auto grid aspect-square w-full max-w-[44px] place-items-center rounded-full border" style={style}>
            {last ? (
              <Icon name="gift" size={small ? 11 : 15} strokeWidth={1.5} style={{ opacity: 0.8 }} />
            ) : (
              <StampIcon name={on ? d.stampIconOn : d.stampIconOff} size={small ? 11 : 17} strokeWidth={on ? 2 : 1.4} style={{ opacity: on ? 1 : 0.55 }} />
            )}
          </div>
        );
      })}
    </div>
  );
}
