import Link from "next/link";
import { Icon } from "@/components/Icon";

/** The page's single <main> landmark (the shell has none; pages that do not use Main render their own). */
export function Main({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <main className={`px-4 pb-28 pt-5 md:px-[26px] md:pt-[22px] ${className}`}>{children}</main>;
}

export function PageHead({ title, sub, children, badge }: { title: string; sub?: string; children?: React.ReactNode; badge?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3" data-page-head="">
      <div>
        <h1 className="h1">
          {title} {badge && <span className="bd bd-bl ms-1">{badge}</span>}
        </h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Empty({ icon = "chat", text, children }: { icon?: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 py-10 text-center text-mut">
      <Icon name={icon} size={26} />
      {text}
      {children}
    </div>
  );
}

export function Pager({ total, page, size, base }: { total: number; page: number; size: number; base: string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const sep = base.includes("?") ? "&" : "?";
  return (
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-mut">
      <span className="flex items-center gap-1">
        عرض
        {[10, 20, 50, 100].map((n) => (
          <Link
            key={n}
            href={`${base}${sep}size=${n}`}
            aria-current={n === size ? "true" : undefined}
            aria-label={`عرض ${n} في الصفحة`}
            className={`en grid min-w-9 place-items-center rounded-md border px-2.5 py-1 max-md:min-h-11 max-md:min-w-11 ${n === size ? "border-navy bg-navy font-semibold text-white" : "border-line bg-white text-ink"}`}
          >
            {n}
          </Link>
        ))}
      </span>
      <nav aria-label="التنقل بين الصفحات" className="flex items-center gap-2">
        {page > 1 && (
          <Link href={`${base}${sep}size=${size}&page=${page - 1}`} className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-ink max-md:min-h-11">
            <Icon name="prev" size={14} />السابق
          </Link>
        )}
        <span>
          <bdi className="en">{total === 0 ? 0 : Math.min(total, (page - 1) * size + 1)}–{Math.min(total, page * size)}</bdi> من <bdi className="en">{total}</bdi>
        </span>
        {page < pages && (
          <Link href={`${base}${sep}size=${size}&page=${page + 1}`} className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-ink max-md:min-h-11">
            التالي<Icon name="next" size={14} />
          </Link>
        )}
      </nav>
    </div>
  );
}

export function Toggle({ on }: { on: boolean }) {
  return <span className={`tg ${on ? "on" : ""}`} />;
}
