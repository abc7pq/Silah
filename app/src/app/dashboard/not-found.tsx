import Link from "next/link";
import { Main } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";

const SECTIONS = [
  ["card", "/dashboard/cards", "البطاقات"],
  ["users", "/dashboard/customers", "العملاء"],
  ["chat", "/dashboard/messages", "الرسائل"],
  ["flow", "/dashboard/automations", "الأتمتة"],
  ["gear", "/dashboard/settings", "الإعدادات"],
] as const;

/** 404 inside the dashboard: rendered within the dashboard layout, so the header, rail and bottom bar stay. */
export default function DashboardNotFound() {
  return (
    <Main>
      <div className="mx-auto mt-6 max-w-xl rounded-[4px] border border-line bg-white px-6 py-10 text-center md:mt-12">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-amber-soft text-amber-700">
          <Icon name="search" size={26} />
        </span>
        <h1 className="h1">هذه الصفحة غير موجودة</h1>
        <p className="sub mx-auto mt-2 max-w-md">قد يكون العنصر حُذف أو تغيّر رابطه. يمكنك العودة إلى لوحة التحكم أو فتح أحد الأقسام.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/dashboard" className="btn">العودة إلى لوحة التحكم</Link>
        </div>
        <ul className="mt-6 flex flex-wrap justify-center gap-2 border-t border-line pt-5">
          {SECTIONS.map(([ic, href, label]) => (
            <li key={href}>
              <Link href={href} className="btn btn-white"><Icon name={ic} size={15} /> {label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </Main>
  );
}
