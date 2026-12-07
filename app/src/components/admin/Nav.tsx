"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Logo } from "@/components/Brand";

const ITEMS = [
  { href: "/admin", label: "نظرة عامة" },
  { href: "/admin/merchants", label: "التجار" },
  { href: "/admin/customers", label: "العملاء" },
  { href: "/admin/subscriptions", label: "الاشتراكات" },
  { href: "/admin/leads", label: "طلبات الاتصال" },
  { href: "/admin/signups", label: "التسجيلات والتجارب" },
  { href: "/admin/sends", label: "سجل الإرسال" },
  { href: "/admin/audit", label: "سجل الإدارة" },
];

export function AdminNav({ email, openLeads, openSubs }: { email: string; openLeads: number; openSubs: number }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
    router.replace("/admin/login");
    router.refresh();
  }
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Logo size={28} />
          <span className="bd bd-am">إدارة المنصة</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-mut">
          <bdi className="en">{email}</bdi>
          <button type="button" onClick={logout} className="btn btn-white">
            خروج
          </button>
        </div>
      </div>
      <nav aria-label="أقسام الإدارة" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
        {ITEMS.map((it) => {
          const on = it.href === "/admin" ? path === "/admin" : path.startsWith(it.href);
          return (
            <Link key={it.href} href={it.href} aria-current={on ? "page" : undefined} className={`chip ${on ? "chip-on" : ""}`}>
              {it.label}
              {it.href === "/admin/leads" && openLeads > 0 && <span className="bd bd-red en">{openLeads}</span>}
              {it.href === "/admin/subscriptions" && openSubs > 0 && <span className="bd bd-red en">{openSubs}</span>}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
