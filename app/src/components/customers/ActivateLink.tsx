import Link from "next/link";

/** «فعّل البطاقة» next to a "test-card limit reached" error; /dashboard/cards?activate=<id> opens the card's activation dialog. */
export function ActivateLink({ cardId, className = "" }: { cardId?: string | null; className?: string }) {
  if (!cardId) return null;
  return (
    <Link
      href={`/dashboard/cards?activate=${encodeURIComponent(cardId)}`}
      className={`ms-1 inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-2 md:min-h-0 ${className}`}
      data-testid="activate-card-link"
    >
      فعّل البطاقة
    </Link>
  );
}
