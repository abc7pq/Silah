// Hijri (Umm al-Qura) dates and the Saudi occasions merchants build offers around.
// Pure: uses the platform's Intl calendar support (Node ≥ 20 with full ICU, every modern browser). Safe on both sides.

export type HijriParts = { year: number; month: number; day: number };

const RIYADH = "Asia/Riyadh";
const partsFmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric", timeZone: RIYADH });
const longFmt = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: RIYADH });

/** Hijri year / month (1–12) / day of a date, in the Riyadh calendar. */
export function hijriParts(d: Date | string | number): HijriParts {
  const x = new Date(d);
  const p: Record<string, number> = {};
  for (const part of partsFmt.formatToParts(x)) if (part.type === "day" || part.type === "month" || part.type === "year") p[part.type] = Number(part.value);
  return { year: p.year, month: p.month, day: p.day };
}

/** "25 جمادى الآخرة 1448هـ" (Latin digits, like the rest of the app). "" for empty / invalid input. */
export function fmtHijri(d: Date | string | number | null | undefined): string {
  if (d === null || d === undefined || d === "") return "";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  return longFmt.format(x).replace(/\s*هـ$/, "هـ");
}

/** Noon in Riyadh on a Gregorian calendar day, so Riyadh-day arithmetic never crosses midnight in another zone. */
function riyadhNoon(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d, 9, 0, 0)); // 12:00 Riyadh = 09:00 UTC
}

/**
 * The Gregorian day on which a Hijri date falls (Umm al-Qura). Hijri years are ~354.37 days, so the estimate is
 * within a few days and the scan settles it. Returns noon in Riyadh of that day.
 */
export function hijriToDate(h: HijriParts): Date {
  const approxDays = (h.year - 1) * 354.367 + (h.month - 1) * 29.53 + (h.day - 1);
  const epoch = Date.UTC(622, 6, 16, 9); // 1 Muharram 1 AH (Julian 16 July 622, close enough for an estimate)
  let t = epoch + approxDays * 864e5;
  // the arithmetic drifts vs. Umm al-Qura: jump by the estimated gap while far, then step one day at a time
  // until the calendar parts match exactly (a 29/30-day month is never resolved by an average length)
  for (let i = 0; i < 120; i++) {
    const p = hijriParts(t);
    const cmp = p.year - h.year || p.month - h.month || p.day - h.day;
    if (cmp === 0) break;
    const approx = (p.year - h.year) * 354 + (p.month - h.month) * 29.5 + (p.day - h.day);
    t -= (Math.abs(approx) > 3 ? Math.round(approx) : Math.sign(cmp)) * 864e5;
  }
  // t may sit anywhere inside the matching Riyadh day; normalise to that day's noon (Riyadh calendar, not UTC)
  const [y, m, d] = isoDay(new Date(t)).split("-").map(Number);
  return riyadhNoon(y, m, d);
}

export type Occasion = {
  key: "ramadan" | "eid-fitr" | "eid-adha" | "national-day" | "founding-day";
  name: string;
  /** Hijri month/day (moves every year) or a fixed Gregorian month/day. */
  hijri?: { month: number; day: number };
  gregorian?: { month: number; day: number };
  /** Length of the offer window in days. */
  days: number;
  /** The window covers the whole Hijri month: it ends the day before the next month starts, whatever `days` says (an
   * Umm al-Qura month has 29 or 30 days; review 2026-12-21C, TIME-3: a fixed 30 ran into Eid in a 29-day Ramadan). */
  untilMonthEnd?: boolean;
  /** Suggested offer wording. */
  title: string;
  description: string;
  pushStart: string;
  pushEnd: string;
  image: string;
};

/** Offers Saudi merchants run every year. Dates come from hijriToDate() / the Gregorian calendar for the next occurrence. */
export const OCCASIONS: Occasion[] = [
  {
    key: "ramadan",
    name: "رمضان",
    hijri: { month: 9, day: 1 },
    days: 30,
    untilMonthEnd: true,
    title: "أختام رمضان المضاعفة",
    description: "ختمان مع كل زيارة بعد الإفطار طوال الشهر الكريم.",
    pushStart: "رمضان مبارك يا {customerFirstName} 🌙 طوال الشهر: ختمان مع كل زيارة بعد الإفطار.",
    pushEnd: "آخر يوم في عرض رمضان، {customerFirstName}. زيارة الليلة تكمل أختامك.",
    image: "/samples/occasions/ramadan.svg",
  },
  {
    key: "eid-fitr",
    name: "عيد الفطر",
    hijri: { month: 10, day: 1 },
    days: 4,
    title: "عيدية العيد",
    description: "ختم هدية لكل عميل يزورنا في أيام العيد.",
    pushStart: "عيدكم مبارك يا {customerFirstName} 🎉 عيديتك بانتظارك: ختم هدية مع أول زيارة في العيد.",
    pushEnd: "آخر يوم لعيدية العيد، {customerFirstName}. عيديتك بانتظارك قبل أن تنتهي.",
    image: "/samples/occasions/eid.svg",
  },
  {
    key: "eid-adha",
    name: "عيد الأضحى",
    hijri: { month: 12, day: 10 },
    days: 4,
    title: "عيدية الأضحى",
    description: "ختم هدية لكل عميل يزورنا في أيام العيد.",
    pushStart: "عيد أضحى مبارك يا {customerFirstName} 🐑 ختم هدية مع أول زيارة في العيد.",
    pushEnd: "آخر يوم لعيدية الأضحى، {customerFirstName}. نراك اليوم؟",
    image: "/samples/occasions/eid.svg",
  },
  {
    key: "national-day",
    name: "اليوم الوطني",
    gregorian: { month: 9, day: 23 },
    days: 3,
    title: "عرض اليوم الوطني",
    description: "خصم 23% على كل الطلبات في أيام اليوم الوطني.",
    pushStart: "كل عام والوطن بخير 🇸🇦 {customerFirstName}، خصم 23% على طلبك في أيام اليوم الوطني.",
    pushEnd: "آخر يوم في عرض اليوم الوطني، {customerFirstName}.",
    image: "/samples/occasions/national-day.svg",
  },
  {
    key: "founding-day",
    name: "يوم التأسيس",
    gregorian: { month: 2, day: 22 },
    days: 2,
    title: "عرض يوم التأسيس",
    description: "ختم إضافي مع كل زيارة في يوم التأسيس.",
    pushStart: "يوم بدينا 🇸🇦 {customerFirstName}، ختم إضافي مع كل زيارة اليوم وغدًا.",
    pushEnd: "انتهى عرض يوم التأسيس، شكرًا لزيارتك يا {customerFirstName}.",
    image: "/samples/occasions/founding-day.svg",
  },
];

/** The next window of an occasion on or after `now` (Riyadh days): start noon → end noon of its last day. */
export function nextOccurrence(o: Occasion, now = new Date()): { start: Date; end: Date } {
  // "today" on the Riyadh calendar: from 21:00 UTC the UTC date is still yesterday in Riyadh (and on 31 Dec the year)
  const [ty, tm, td] = isoDay(now).split("-").map(Number);
  const today = riyadhNoon(ty, tm, td);
  const windowFor = (start: Date) => ({ start, end: new Date(start.getTime() + (o.days - 1) * 864e5) });
  if (o.gregorian) {
    let w = windowFor(riyadhNoon(ty, o.gregorian.month, o.gregorian.day));
    if (w.end < today) w = windowFor(riyadhNoon(ty + 1, o.gregorian.month, o.gregorian.day));
    return w;
  }
  const h = o.hijri!;
  // a whole-month occasion (Ramadan) ends on the last day of that Hijri month: noon of the next month's 1st minus a day
  // (both noons in Riyadh, so the subtraction stays on the Riyadh calendar; TIME-3)
  const hijriWindow = (year: number) => {
    const start = hijriToDate({ year, month: h.month, day: h.day });
    if (!o.untilMonthEnd) return windowFor(start);
    const next = h.month === 12 ? { year: year + 1, month: 1, day: 1 } : { year, month: h.month + 1, day: 1 };
    return { start, end: new Date(hijriToDate(next).getTime() - 864e5) };
  };
  let year = hijriParts(now).year;
  let w = hijriWindow(year);
  if (w.end < today) w = hijriWindow(++year);
  return w;
}

/** YYYY-MM-DD of a date in the Riyadh calendar (for date inputs). */
export function isoDay(d: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: RIYADH, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return p; // en-CA gives YYYY-MM-DD
}
