// The eight landing card-type examples, built on the server (app/page.tsx) and passed to <Showcase> as plain data, so
// the visitor's browser never downloads config/templates.ts and config/industries-sa.ts (~17 KB gzipped, round 23):
// the section only needs one ready config per type.
import { CARD_TYPES, type CardTypeInfo } from "@/config/cardTypes";
import { TEMPLATES } from "@/config/templates";
import { SAMPLE_BRAND, SAMPLE_LOGO, SAMPLE_STATE } from "@/config/samples";
import { EMPTY_STATE, type CardConfig, type CardState } from "@/lib/cardModel";

export type ShowcaseItem = { t: CardTypeInfo; cfg: CardConfig | null; st: CardState };

// One example business per type (config/samples.ts): the same brand, logo and numbers the seed's showcase cards use.
export function showcaseItems(): ShowcaseItem[] {
  return CARD_TYPES.map((t) => {
    const tpl = TEMPLATES.find((x) => x.type === t.id);
    const cfg = tpl ? tpl.build(SAMPLE_BRAND[t.id]) : null;
    if (cfg) {
      cfg.info.companyName = SAMPLE_BRAND[t.id];
      cfg.design.logo = SAMPLE_LOGO[t.id];
      // the shorter PDF417 code real Wallet store cards use (QR stays the default for merchants)
      cfg.settings.barcode = "pdf417";
    }
    return { t, cfg, st: { ...EMPTY_STATE, ...SAMPLE_STATE[t.id] } as CardState };
  });
}
