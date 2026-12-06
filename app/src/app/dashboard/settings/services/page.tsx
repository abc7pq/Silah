import { requireMerchant } from "@/lib/auth";
import { Main } from "@/components/dash/ui";
import { Icon } from "@/components/Icon";
import { saveSettingsPatch } from "../../actions";
import { jsonObject } from "@/lib/jsonObject";

// [key, name, description, provider docs (the reference shows an «Instructions» link on each card)]
const SERVICES = [
  ["twilio", "Twilio SMS", "اربط حساب Twilio لاسم مرسل خاص. تكلفة الرسائل حسب المزود.", "https://www.twilio.com/docs/sms"],
  ["mailgun", "Mailgun", "اربط حساب Mailgun لاسم مرسل خاص للبريد.", "https://documentation.mailgun.com/"],
  ["smtp", "SMTP مخصص", "اربط خادم بريدك الخاص.", ""],
  ["telegram", "بوت تيليجرام", "اربط البوت لاستلام التقارير.", "https://core.telegram.org/bots"],
  ["resend", "Resend", "اربط حساب Resend لإرسال البريد.", "https://resend.com/docs"],
  ["unifonic", "Unifonic SMS", "مزود رسائل محلي في السعودية.", "https://docs.unifonic.com/"],
] as const;

export default async function Services({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const m = await requireMerchant();
  const q = (await searchParams).q ?? "";
  const st = (jsonObject(m.settings).services ?? {}) as Record<string, { connected?: boolean }>;
  return (
    <Main>
      <h1 className="h1 mb-3.5">الخدمات</h1>
      <form className="relative mb-3.5">
        <input name="q" type="search" defaultValue={q} placeholder="ابحث عن خدمة" aria-label="ابحث عن خدمة" className="inp pe-10" />
        <span className="absolute end-3 top-1/2 -translate-y-1/2 text-mut"><Icon name="search" /></span>
      </form>
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {SERVICES.filter(([, n, d]) => !q || n.includes(q) || d.includes(q)).map(([k, n, d, doc]) => (
          <form key={k} action={saveSettingsPatch} className="box flex min-h-[170px] flex-col gap-2.5">
            <input type="hidden" name="section" value="service" />
            <input type="hidden" name="service" value={k} />
            <input type="hidden" name="back" value="/dashboard/settings/services" />
            <div className="flex items-center justify-between"><h2 className="h2">{n}</h2>{st[k]?.connected && <span className="bd bd-ok">مربوط (تجريبي)</span>}</div>
            <p className="sub flex-1">
              {d}
              {doc && (
                <span className="mt-2 block">
                  التعليمات: <a href={doc} target="_blank" rel="noopener noreferrer" className="en text-navy underline">{doc.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>
                </span>
              )}
            </p>
            <button className={`btn w-full ${st[k]?.connected ? "btn-gh" : ""}`}>{st[k]?.connected ? "إلغاء الربط" : "ربط الحساب"}</button>
          </form>
        ))}
      </div>
      <p className="sub mt-3">الربط هنا يسجل الحالة فقط؛ إدخال مفاتيح المزودين والإرسال الفعلي غير مفعّل في هذه النسخة.</p>
    </Main>
  );
}
