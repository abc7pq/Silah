import type { CardConfig, Design, FormField, Info, Settings } from "@/lib/cardModel";

export type LocationLite = { id: string; name: string; address: string };

/** Everything a builder step needs. */
export type Ctx = {
  cfg: CardConfig;
  upd: (c: CardConfig) => void;
  setD: <K extends keyof Design>(k: K, v: Design[K]) => void;
  setS: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  setI: <K extends keyof Info>(k: K, v: Info[K]) => void;
  setF: (f: FormField[]) => void;
  /** Visible validation error for a path (only after the step was submitted once). */
  err: (path: string) => string | undefined;
  cardId: string | null;
  slug: string | null;
  origin: string;
  brand: string;
  locations: LocationLite[];
  /** a card was issued from it: the type step shows the other types disabled */
  typeLocked?: boolean;
};
