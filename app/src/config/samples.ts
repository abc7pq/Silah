// Every example shown to visitors and in demo data lives here, so the landing page, the templates gallery,
// the sign-up placeholders and the seed's showcase cards all tell the same story (QA report, Dec 2026).
import type { CardType } from "./cardTypes";
import type { CardState } from "@/lib/cardModel";

/** One fictional business per card type. Names were chosen to be clearly invented (no real Saudi chains). */
export const SAMPLE_BRAND: Record<CardType, string> = {
  stamp: "قهوة الرُّكن",
  reward: "مطبخ السدرة",
  membership: "نادي نَبض",
  discount: "صالون لُجين",
  cashback: "ورد الخزامى",
  coupon: "مخبز الحارة",
  multipass: "حلّاق المقص",
  gift: "سبا هدوء",
};

/** A wordmark per example business: its own mark and lettering, rendered to PNG (~3.2:1, see /public/samples/logos) so it looks the same in every browser. */
export const SAMPLE_LOGO: Record<CardType, string> = {
  stamp: "/samples/logos/cafe.png",
  reward: "/samples/logos/restaurant.png",
  membership: "/samples/logos/gym.png",
  discount: "/samples/logos/salon.png",
  cashback: "/samples/logos/flowers.png",
  coupon: "/samples/logos/bakery.png",
  multipass: "/samples/logos/barber.png",
  gift: "/samples/logos/spa.png",
};

/** The café used in the hero, the illustrations, the demo merchant and every "مثال:" placeholder. */
export const SAMPLE_CAFE = SAMPLE_BRAND.stamp;
export const SAMPLE_CAFE_EMAIL = "hello@alrukn.sa";

/** Phone mock-ups: the clock in the status bar and on the lock screen, and the lock-screen date (5 Dec 2026 is a Saturday). */
export const SAMPLE_TIME = "10:24";
export const SAMPLE_DATE = "السبت، 5 ديسمبر";
/** The same day in the Umm al-Qura calendar (shown beside it on lock screens). */
export const SAMPLE_DATE_HIJRI = "25 جمادى الآخرة 1448هـ";

/** Customer-side numbers for the showcase passes. Each number appears once on its card (header, strip, two fields). */
export const SAMPLE_STATE: Record<CardType, Partial<CardState>> = {
  stamp: { stamps: 6, rewardsAvailable: 1 },
  reward: { points: 240 },
  // Riyadh instants (+03:00): a zone-less ISO string is parsed in the machine's local zone, so a UTC server and a
  // Riyadh browser printed different days for the same sample and React reported a hydration mismatch (deploy, 2026-12-06)
  // far-off expiries: a sample must never show «منتهية» on the landing page (review 2026-12-19B, M8: the coupon sample
  // carried 2026-12-31)
  membership: { expiresAt: "2031-01-15T12:00:00+03:00", createdAt: "2026-09-15T12:00:00+03:00" },
  discount: { totalSpend: 1200 },
  cashback: { balance: 37.5, lastVisitAt: "2026-12-01T18:00:00+03:00" },
  coupon: { expiresAt: "2031-12-31T23:59:59+03:00" },
  multipass: { visits: 3, expiresAt: "2031-06-05T12:00:00+03:00", lastVisitAt: "2026-11-28T18:00:00+03:00" },
  gift: { balance: 250, expiresAt: "2031-12-05T12:00:00+03:00" },
};
