/** Arabic relative time ("منذ 5 دقائق"). Never returns undefined/NaN text. */
function plural(n: number, one: string, two: string, few: string, many: string) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function relTime(d: Date | string | null | undefined, now: number = Date.now()) {
  if (!d) return "—";
  const t = new Date(d).getTime();
  if (!Number.isFinite(t)) return "—";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return "الآن";
  const m = Math.floor(s / 60);
  if (m < 60) return `منذ ${plural(m, "دقيقة", "دقيقتين", "دقائق", "دقيقة")}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `منذ ${plural(h, "ساعة", "ساعتين", "ساعات", "ساعة")}`;
  const days = Math.floor(h / 24);
  if (days === 1) return "أمس";
  if (days < 30) return `منذ ${plural(days, "يوم", "يومين", "أيام", "يومًا")}`;
  const mo = Math.floor(days / 30);
  if (mo < 12) return `منذ ${plural(mo, "شهر", "شهرين", "أشهر", "شهرًا")}`;
  const y = Math.floor(mo / 12);
  return `منذ ${plural(y, "سنة", "سنتين", "سنوات", "سنة")}`;
}

export const AR_WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** «8 ديسمبر 2026» on the Riyadh calendar (server and browser agree). */
export function arDate(d: Date) {
  const r = new Date(d.getTime() + 3 * 36e5);
  return `${r.getUTCDate()} ${AR_MONTHS[r.getUTCMonth()]} ${r.getUTCFullYear()}`;
}

export const CARD_COOKIE = "silah_card";
