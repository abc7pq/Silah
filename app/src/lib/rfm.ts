export type RfmSeg = { name: string; fFrom: number; fTo: number; rFrom: number; rTo: number };

// frequency = visits, recency = days since last visit
export const RFM_DEFAULTS: RfmSeg[] = [
  { name: "يحتاج اهتمام", fFrom: 8, fTo: 12, rFrom: 61, rTo: 90 },
  { name: "منتظم", fFrom: 8, fTo: 12, rFrom: 31, rTo: 60 },
  { name: "أبطال", fFrom: 8, fTo: 12, rFrom: 0, rTo: 30 },
  { name: "معرّض للخسارة", fFrom: 3, fTo: 7, rFrom: 61, rTo: 90 },
  { name: "متوسط", fFrom: 3, fTo: 7, rFrom: 31, rTo: 60 },
  { name: "في نمو", fFrom: 3, fTo: 7, rFrom: 0, rTo: 30 },
  { name: "خامل", fFrom: 0, fTo: 2, rFrom: 61, rTo: 90 },
  { name: "غير مؤكد", fFrom: 0, fTo: 2, rFrom: 31, rTo: 60 },
  { name: "مبتدئ", fFrom: 0, fTo: 2, rFrom: 0, rTo: 30 },
];

export function rfmSegment(visits: number, last: Date | null, segs: RfmSeg[] = RFM_DEFAULTS) {
  const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 864e5) : 999;
  const f = Math.min(visits, Math.max(...segs.map((s) => s.fTo)));
  const r = Math.min(days, Math.max(...segs.map((s) => s.rTo)));
  return segs.find((s) => f >= s.fFrom && f <= s.fTo && r >= s.rFrom && r <= s.rTo)?.name ?? "خامل";
}

/** The RFM bands of a merchant. Since 2026-12-20 (owner) every merchant uses the defaults: the editor under
 *  «الإعدادات › شرائح العملاء» is hidden and an old `settings.rfm` value is ignored, so pills, segments, the dashboard
 *  and the «تغيّر شريحة» rules all mean the same thing everywhere. The parameter stays so the callers do not change. */
export function merchantRfm(settings?: string | null): RfmSeg[] {
  void settings;
  return RFM_DEFAULTS;
}

/** Colour per RFM segment for pills (bg / text). */
export const SEG_COLOR: Record<string, string> = {
  "أبطال": "#16A34A",
  "منتظم": "#0D9488",
  "في نمو": "#2563EB",
  "يحتاج اهتمام": "#B98322",
  "معرّض للخسارة": "#DC2626",
  "متوسط": "#7C3AED",
  "خامل": "#64748B",
  "غير مؤكد": "#94A3B8",
  "مبتدئ": "#0EA5E9",
};
