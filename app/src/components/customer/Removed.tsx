import Link from "next/link";
import { Icon } from "@/components/Icon";

/** Shown on /app/{serial} (and its details) after the customer removed the card. */
export function RemovedState({ brand, slug, cardName }: { brand: string; slug: string; cardName: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-center">
      <span className="grid h-16 w-16 place-items-center rounded-3xl bg-white/10 text-white/70">
        <Icon name="card" size={30} />
      </span>
      <h1 className="mt-5 text-[20px] font-bold">تمت إزالة البطاقة</h1>
      <p className="mt-2 text-[14px] leading-7 text-white/70">
        أزلت بطاقة «<bdi>{cardName}</bdi>» من <bdi>{brand}</bdi>. رصيدك محفوظ، ويمكنك استعادة البطاقة من هذا الجوال بالتسجيل من جديد برقم جوالك نفسه.
      </p>
      <Link href={`/join/${slug}`} className="mt-6 w-full rounded-2xl bg-amber py-3.5 text-[15px] font-semibold text-navy">
        استعادة البطاقة
      </Link>
      <p className="mt-8 text-[11px] text-white/55">صُنعت هذه البطاقة بواسطة صِلة</p>
    </main>
  );
}
