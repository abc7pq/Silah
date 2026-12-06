import { Icon } from "@/components/Icon";
import { CONTACT, HAS_DIRECT_CONTACT, whatsappHref } from "@/config/contact";
import { OpenButton } from "./LandingClient";

const MailIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3.5 6.5 12 13l8.5-6.5" />
  </svg>
);

const ROW = "lp-btn inline-flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-[14px] font-semibold text-navy hover:border-navy/40";

/**
 * «تواصل معنا» (L8): only the channels set in src/config/contact.ts are shown, never a placeholder number.
 * With none set yet, the visitor can still leave a name and number for a call back (the lead form).
 */
export function ContactBlock() {
  const wa = whatsappHref("مرحبًا، عندي سؤال عن صِلة");
  return (
    <section id="contact" aria-labelledby="contact-h" className="scroll-mt-20 text-center md:text-start">
      <h2 id="contact-h" className="text-[16px] font-bold text-navy">تواصل معنا</h2>
      <div className="mt-3 flex flex-wrap justify-center gap-2 md:justify-start">
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={ROW}>
            <Icon name="chat" size={16} /> واتساب
            <bdi className="en font-normal text-slate-600" dir="ltr">+{CONTACT.whatsapp}</bdi>
          </a>
        )}
        {CONTACT.phone && (
          <a href={`tel:${CONTACT.phone}`} className={ROW}>
            <Icon name="phone" size={16} /> اتصال
            <bdi className="en font-normal text-slate-600" dir="ltr">{CONTACT.phone}</bdi>
          </a>
        )}
        {CONTACT.email && (
          <a href={`mailto:${CONTACT.email}`} className={ROW}>
            <MailIcon />
            <bdi className="en font-normal" dir="ltr">{CONTACT.email}</bdi>
          </a>
        )}
        <OpenButton kind="lead" arg="contact" className={ROW}>
          <Icon name="phone" size={16} /> {HAS_DIRECT_CONTACT ? "اطلب مكالمة" : "اترك رقمك ونتصل بك"}
        </OpenButton>
      </div>
      {CONTACT.hours && <p className="mt-2 text-[13px]">{CONTACT.hours}</p>}
      {(CONTACT.cr || CONTACT.vat) && (
        <p className="mt-2 text-[12.5px]">
          {CONTACT.cr && <>السجل التجاري: <bdi className="en" dir="ltr">{CONTACT.cr}</bdi></>}
          {CONTACT.cr && CONTACT.vat && " · "}
          {CONTACT.vat && <>الرقم الضريبي: <bdi className="en" dir="ltr">{CONTACT.vat}</bdi></>}
        </p>
      )}
    </section>
  );
}
