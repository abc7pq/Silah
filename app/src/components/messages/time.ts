// Arabic relative time + date formatting (pure). Never renders "undefined"/"NaN".
export const pl = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;

export function relTime(d: Date | string | null | undefined, now: Date = new Date()) {
  if (!d) return "—";
  const t = new Date(d).getTime();
  if (!Number.isFinite(t)) return "—";
  const diff = now.getTime() - t;
  const future = diff < 0;
  const s = Math.abs(diff) / 1000;
  let w: string;
  if (s < 60) return future ? "خلال لحظات" : "الآن";
  if (s < 3600) w = pl(Math.round(s / 60), "دقيقة", "دقيقتين", "دقائق", "دقيقة");
  else if (s < 86400) w = pl(Math.round(s / 3600), "ساعة", "ساعتين", "ساعات", "ساعة");
  else if (s < 86400 * 30) w = pl(Math.round(s / 86400), "يوم", "يومين", "أيام", "يومًا");
  else return fmtDateTime(d);
  return `${future ? "بعد" : "قبل"} ${w}`;
}

/** dd/mm/yyyy HH:MM in Asia/Riyadh (UTC+3, no daylight saving) — the same on the server and in any browser. */
export function fmtDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  const t = new Date(d).getTime();
  if (!Number.isFinite(t)) return "—";
  const x = new Date(t + 3 * 3600 * 1000);
  const p = (v: number) => String(v).padStart(2, "0");
  return `${p(x.getUTCDate())}/${p(x.getUTCMonth() + 1)}/${x.getUTCFullYear()} ${p(x.getUTCHours())}:${p(x.getUTCMinutes())}`;
}
