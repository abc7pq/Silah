import Link from "next/link";
import { Logo } from "@/components/Brand";
import { CONTACT } from "@/config/contact";

/** "support@silah.win أو صفحة التواصل": how the legal pages point to Silah's team (the e-mail only when one is set). */
export function ContactRef() {
  const page = <Link href="/#contact" className="text-info underline">صفحة التواصل</Link>;
  if (!CONTACT.email) return page;
  return (
    <>
      البريد <a href={`mailto:${CONTACT.email}`} className="text-info underline"><bdi className="en" dir="ltr">{CONTACT.email}</bdi></a> أو {page}
    </>
  );
}

/** One section: a heading, optional paragraphs and an optional bullet list. */
export type DocSection = { h: string; p?: (string | React.ReactNode)[]; list?: (string | React.ReactNode)[] };

/**
 * The legal pages' frame (/privacy, /data-protection, /terms): heading, version / date, sections with paragraphs,
 * lists and links, and links to the other legal pages and the contact block.
 */
export function LegalDoc({ title, intro, updated, sections, related }: { title: string; intro: string; updated: React.ReactNode; sections: DocSection[]; related: { href: string; label: string } }) {
  return (
    <div className="min-h-svh bg-surface">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link href="/"><Logo /></Link>
          <Link href="/" className="text-sm text-mut">الرئيسية</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="h1 text-3xl">{title}</h1>
        {/* approved by the owner 2026-12-08, processors described without naming them 2026-12-12 (owner's choice), the e-mail provider line added 2026-12-13 and the SMS provider line (version 2026-12-13b) the same day (owner's yes each time), the 30-day voided Apple pass sentence 2026-12-20 (round 35, plan decision 9; version 2026-12-20); POLICY_VERSION records which text was accepted */}
        <p className="mb-6 mt-3 text-sm text-mut">آخر تحديث: {updated}</p>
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
