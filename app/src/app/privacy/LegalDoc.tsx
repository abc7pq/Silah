import Link from "next/link";
import { Logo } from "@/components/Brand";

/** One section: a heading, optional paragraphs and an optional bullet list. */
export type DocSection = { h: string; p?: (string | React.ReactNode)[]; list?: (string | React.ReactNode)[] };

/**
 * The legal pages' frame (/privacy, /data-protection, /terms): heading, version / date, sections with paragraphs,
 * lists and links, and links to the other legal pages and the contact block.
 */
export function LegalDoc({ title, intro, updated, sections, related }: { title: string; intro: string; updated: React.ReactNode; sections: DocSection[]; related: { href: string; label: string } }) {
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
        {/* TODO(launch): remove this draft notice once /privacy, /terms and /data-protection have passed legal review
            by a lawyer licensed in Saudi Arabia. These pages must not ship with it. */}
        <p role="note" className="mb-3 mt-3 rounded-lg border border-amber/40 bg-amber-soft px-3 py-2 text-[13px] leading-6 text-amber-900">
          مسودة أولية بانتظار المراجعة القانونية، ولا تُعتمد قبل مراجعتها واعتمادها.
        </p>
        <p className="mb-6 text-sm text-mut">آخر تحديث: {updated}</p>
        <p className="mb-6 leading-8 text-ink/85">{intro}</p>
        {sections.map((s) => (
          <section key={s.h} className="mb-6">
            <h2 className="h2 mb-1.5 text-base">{s.h}</h2>
            {s.p?.map((x, i) => <p key={i} className="mb-2 leading-8 text-ink/85">{x}</p>)}
            {s.list && (
              <ul className="list-disc space-y-1.5 ps-5 leading-8 text-ink/85">
                {s.list.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            )}
          </section>
        ))}
        <p className="mt-8 border-t border-line pt-4 text-sm">
          <Link href={related.href} className="text-info underline">{related.label}</Link>
        </p>
        <nav aria-label="الصفحات القانونية" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-mut">
          <Link href="/terms" className="hover:text-navy">شروط الاستخدام</Link>
          <Link href="/privacy" className="hover:text-navy">سياسة الخصوصية</Link>
          <Link href="/data-protection" className="hover:text-navy">حماية البيانات</Link>
          <Link href="/#contact" className="hover:text-navy">تواصل معنا</Link>
        </nav>
      </main>
    </div>
  );
}
