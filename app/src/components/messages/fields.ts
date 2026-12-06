import "server-only";
import { FIELDS } from "@/lib/segments";
import { RFM_SEGMENTS } from "@/lib/pushRules";
import type { FieldLite } from "./ops";
import type { ExtraOptions } from "./RuleBuilder";
import { GLOSSARY_SOURCES, sourceLabel } from "@/lib/sources";

// customer source (UTM `source`): Arabic label + a pick list of the glossary sources; the raw value is what is stored
const SOURCE_OPTIONS = GLOSSARY_SOURCES.map((v) => ({ value: v, label: sourceLabel(v) }));

/** Segment fields for the rule builder (plain data for client components). */
export function builderFields(exclude: string[] = []): FieldLite[] {
  return FIELDS.filter((f) => !exclude.includes(f.id)).map((f) =>
    f.id === "utmSource" ? { id: f.id, label: "المصدر", type: f.type, options: SOURCE_OPTIONS } : { id: f.id, label: f.label, type: f.type, options: f.options },
  );
}

export function builderExtra(cards: { id: string; name: string }[]): ExtraOptions {
  return {
    rfm: RFM_SEGMENTS.map((s) => ({ value: s, label: s })),
    cardId: cards.map((c) => ({ value: c.id, label: c.name })),
  };
}
