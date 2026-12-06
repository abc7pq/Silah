// Asia/Riyadh wall-clock helpers (UTC+3 all year, no daylight saving). Merchants schedule in Saudi time whatever
// time zone their browser or the server is in.
const OFFSET = 3 * 3600 * 1000;
const pad = (v: number) => String(v).padStart(2, "0");

/** "yyyy-mm-ddTHH:MM" (the DateField / datetime-local format) for an instant, as Riyadh wall-clock time. */
export function riyadhInput(d: Date): string {
  const x = new Date(d.getTime() + OFFSET);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}T${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`;
}

/** The instant for a Riyadh wall-clock "yyyy-mm-ddTHH:MM" value; null when it is not a valid date-time. */
export function fromRiyadhInput(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+03:00`);
  return Number.isFinite(d.getTime()) ? d : null;
}
