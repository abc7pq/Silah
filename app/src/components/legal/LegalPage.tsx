import Link from "next/link";
import { Logo } from "@/components/Brand";

export function LegalPage({ title, sections }: { title: string; sections: [string, string][] }) {
  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link href="/"><Logo /></Link>
          <Link href="/" className="text-sm text-mut">الرئيسية</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="h1 text-3xl">{title}</h1>
        {/* TODO(launch): remove this draft notice once /privacy, /terms and /data-protection have passed legal review.
            These pages must not ship with it. */}
        <p className="sub mb-6">مسودة أولية — تُراجع قانونيًا قبل الإطلاق.</p>
        {sections.map(([h, p]) => (
          <section key={h} className="mb-5">
            <h2 className="h2 mb-1 text-base">{h}</h2>
            <p className="leading-8 text-ink/85">{p}</p>
          </section>
        ))}
      </main>
    </div>
  );
}
