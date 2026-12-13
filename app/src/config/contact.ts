/**
 * Silah's own public contact details (L8): the landing footer, its «تواصل معنا» section, the FAQ line and the legal
 * pages read them from here.
 *
 * The e-mail is support@silah.win (owner, 2026-12-13): Cloudflare Email Routing forwards it to Silah's own inbox (the
 * only address that receives mail; hello@ was removed the same day). The other values are still empty until the owner gives them. Fill each one in below (or set the
 * matching NEXT_PUBLIC_CONTACT_* variable in .env.local / the host, which wins over the value here) and redeploy
 * (NEXT_PUBLIC_* values are inlined at build).
 * An empty value is simply not shown: the site never prints a made-up number. While every channel is empty, the
 * contact section offers the call-back form (it stores a lead in the database, which the team sees).
 *
 * Formats (examples only, NOT real values):
 *   email     "support@your-domain.sa"
 *   whatsapp  international digits only, no "+" or spaces: "9665XXXXXXXX"
 *   phone     as it should be dialled, with country code: "+96611XXXXXXX"
 *   cr        Commercial Registration number (السجل التجاري), 10 digits
 *   vat       VAT registration number (الرقم الضريبي), 15 digits
 *   hours     free Arabic text, e.g. "الأحد – الخميس، 9 ص – 5 م"
 */
const RAW = {
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "support@silah.win",
  whatsapp: process.env.NEXT_PUBLIC_CONTACT_WHATSAPP || "", // PLACEHOLDER: owner to supply
  phone: process.env.NEXT_PUBLIC_CONTACT_PHONE || "", // PLACEHOLDER: owner to supply
  cr: process.env.NEXT_PUBLIC_CONTACT_CR || "", // PLACEHOLDER: owner to supply once issued
  vat: process.env.NEXT_PUBLIC_CONTACT_VAT || "", // PLACEHOLDER: owner to supply once issued
  hours: process.env.NEXT_PUBLIC_CONTACT_HOURS || "", // optional
};

const digits = (s: string) => s.replace(/\D/g, "");

export const CONTACT = {
  email: RAW.email.trim(),
  /** digits only, e.g. 9665XXXXXXXX */
  whatsapp: digits(RAW.whatsapp),
  /** "+" + digits, e.g. +96611XXXXXXX */
  phone: digits(RAW.phone) ? `+${digits(RAW.phone)}` : "",
  cr: digits(RAW.cr),
  vat: digits(RAW.vat),
  hours: RAW.hours.trim(),
};

/** wa.me link with an optional pre-filled message, or "" when no WhatsApp number is configured. */
export function whatsappHref(text?: string): string {
  if (!CONTACT.whatsapp) return "";
  return `https://wa.me/${CONTACT.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** At least one direct channel (e-mail, WhatsApp or phone) is configured. */
export const HAS_DIRECT_CONTACT = !!(CONTACT.email || CONTACT.whatsapp || CONTACT.phone);
