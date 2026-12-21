import { publicOrigin } from "./publicUrl";
import { GRACE_DAYS } from "@/lib/access";

/**
 * The branded Arabic account e-mails (round 18). One layout: right-to-left, brand v2 (teal #0E3B43 header, gold
 * #D9A441 button with teal text, sand #F7F3EA page), table-based and inline-styled so Gmail, Outlook and Apple Mail
 * render it the same; Readex Pro where the reader has it, Tahoma / Arial otherwise. Every e-mail also has a plain-text
 * part. Wording follows docs/GLOSSARY-AR.md. Names are escaped: a business name is merchant-typed text.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const FONT = "'Readex Pro',Tahoma,Arial,sans-serif";

export type EmailContent = { subject: string; html: string; text: string };

function layout(p: { preheader: string; title: string; paragraphs: string[]; button?: { label: string; url: string }; after?: string[] }) {
  const origin = publicOrigin();
  const para = (t: string) => `<p style="margin:0 0 14px;font-family:${FONT};font-size:16px;line-height:1.9;color:#13252A;">${t}</p>`;
  const small = (t: string) => `<p style="margin:0 0 10px;font-family:${FONT};font-size:13px;line-height:1.8;color:#4D5F62;">${t}</p>`;
  const button = p.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;"><tr><td align="center" bgcolor="#D9A441" style="border-radius:6px;">
<a href="${esc(p.button.url)}" target="_blank" style="display:inline-block;padding:14px 30px;font-family:${FONT};font-size:16px;font-weight:700;line-height:1.6;color:#0E3B43;text-decoration:none;border-radius:6px;">${esc(p.button.label)}</a>
</td></tr></table>
${small(`إن لم يعمل الزر فانسخ هذا الرابط وافتحه في المتصفح:<br><a href="${esc(p.button.url)}" style="color:#1F7A74;word-break:break-all;" dir="ltr">${esc(p.button.url)}</a>`)}`
    : "";
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(p.title)}</title>
</head>
<body style="margin:0;padding:0;background:#F7F3EA;" dir="rtl">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(p.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F7F3EA" dir="rtl">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td bgcolor="#0E3B43" style="padding:18px 28px;border-radius:8px 8px 0 0;" align="right">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-left:10px;"><img src="${origin}/icon-192.png" width="36" height="36" alt="" style="display:block;border:0;border-radius:6px;"></td>
<td style="font-family:${FONT};font-size:22px;font-weight:700;line-height:1.6;color:#FFFFFF;">صِلة</td>
</tr></table>
</td></tr>
<tr><td bgcolor="#FFFFFF" style="padding:30px 28px 18px;border:1px solid #D3DDDC;border-top:0;border-radius:0 0 8px 8px;" align="right">
<h1 style="margin:0 0 16px;font-family:${FONT};font-size:21px;font-weight:700;line-height:1.7;color:#0E3B43;">${esc(p.title)}</h1>
${p.paragraphs.map(para).join("\n")}
${button}
${(p.after ?? []).map(small).join("\n")}
</td></tr>
<tr><td style="padding:18px 28px;" align="center">
<p style="margin:0;font-family:${FONT};font-size:12px;line-height:1.8;color:#4D5F62;">رسالة آلية من صِلة، لا تردّ عليها.<br><a href="${origin}" style="color:#1F7A74;text-decoration:none;" dir="ltr">${esc(origin.replace(/^https?:\/\//, ""))}</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return html;
}

/** Plain-text part: the same words, the link on its own line. */
function plain(lines: (string | undefined)[]) {
  return [...lines.filter((l) => l !== undefined), "", "رسالة آلية من صِلة، لا تردّ عليها."].join("\n");
}

/**
 * Merchant-written text never carries a link or an address into an e-mail we sign (review 2026-12-21, SEC2-3). Since
 * round 41 (review 2026-12-21C, INPUT-3) by shape, not by a TLD list: any word that holds an e-mail address, a scheme,
 * «www.» or a domain shape (`x.yz`, `bit.ly/x`, full-width dots too) is dropped whole.
 */
const LINK_WORD = /@|[a-z][a-z0-9+.-]*:\/\/|www[.\u3002\uff0e]|[a-z0-9\u00c0-\u024f-][.\u3002\uff0e\uff61][a-z]{2,}(?![a-z])|xn--/i;
export const noLinks = (s: string) =>
  s
    .split(/\s+/)
    .filter((w) => w && !LINK_WORD.test(w))
    .join(" ")
    .trim();

const hello = (name: string) => (name.trim() ? `مرحبًا ${name.trim()}،` : "مرحبًا،");

export function verifyEmail(p: { name: string; url: string; hours: number }): EmailContent {
  const subject = "أكّد بريدك الإلكتروني في صِلة";
  return {
    subject,
    html: layout({
      preheader: "خطوة أخيرة قبل تفعيل بطاقاتك.",
      title: "أكّد بريدك الإلكتروني",
      paragraphs: [esc(hello(noLinks(p.name))), "شكرًا لتسجيلك في صِلة. أكّد بريدك الإلكتروني لتستطيع تفعيل بطاقاتك وإصدارها لعملائك."],
      button: { label: "تأكيد البريد", url: p.url },
      after: [`الرابط صالح لمدة ${p.hours} ساعة، ويُستخدم مرة واحدة.`, `يُحذف الحساب تلقائيًا بعد انتهاء التجربة بـ ${GRACE_DAYS} أيام إن لم يُؤكَّد البريد وبقي بلا بطاقات ولا عملاء.`, "إن لم تنشئ حسابًا في صِلة فتجاهل هذه الرسالة."],
    }),
    text: plain([hello(noLinks(p.name)), "", "شكرًا لتسجيلك في صِلة. أكّد بريدك الإلكتروني لتستطيع تفعيل بطاقاتك وإصدارها لعملائك:", p.url, "", `الرابط صالح لمدة ${p.hours} ساعة، ويُستخدم مرة واحدة.`, `يُحذف الحساب تلقائيًا بعد انتهاء التجربة بـ ${GRACE_DAYS} أيام إن لم يُؤكَّد البريد وبقي بلا بطاقات ولا عملاء.`, "إن لم تنشئ حسابًا في صِلة فتجاهل هذه الرسالة."]),
  };
}

export function resetPasswordEmail(p: { name: string; url: string; minutes: number }): EmailContent {
  const subject = "تعيين كلمة مرور جديدة في صِلة";
  return {
    subject,
    html: layout({
      preheader: "رابط لتعيين كلمة مرور جديدة لحسابك.",
      title: "تعيين كلمة مرور جديدة",
      paragraphs: [esc(hello(noLinks(p.name))), "وصلنا طلب لتعيين كلمة مرور جديدة لحسابك في صِلة. اضغط الزر واختر كلمة المرور الجديدة."],
      button: { label: "تعيين كلمة المرور", url: p.url },
      after: [`الرابط صالح لمدة ${p.minutes} دقيقة، ويُستخدم مرة واحدة. بعد التعيين نُخرج حسابك من الأجهزة الأخرى.`, "إن لم تطلب ذلك فتجاهل هذه الرسالة، وكلمة مرورك الحالية تبقى كما هي."],
    }),
    text: plain([hello(noLinks(p.name)), "", "وصلنا طلب لتعيين كلمة مرور جديدة لحسابك في صِلة. افتح الرابط واختر كلمة المرور الجديدة:", p.url, "", `الرابط صالح لمدة ${p.minutes} دقيقة، ويُستخدم مرة واحدة.`, "إن لم تطلب ذلك فتجاهل هذه الرسالة، وكلمة مرورك الحالية تبقى كما هي."]),
  };
}


export function staffInviteEmail(p: { name: string; business: string; email: string; url: string }): EmailContent {
  const business = noLinks(p.business) || "صاحب النشاط";
  // a fixed subject: the business name is merchant text and stays in the body
  const subject = "أضافك نشاط تجاري موظفًا في ماسح صِلة";
  return {
    subject,
    html: layout({
      preheader: "رابط ماسح البطاقات وبيانات الدخول.",
      title: "أصبحت موظفًا في ماسح صِلة",
      paragraphs: [
        esc(hello(noLinks(p.name))),
        `أضافك <strong>${esc(business)}</strong> موظفًا في ماسح صِلة، لتضيف الأختام وتصرف المكافآت من جوالك.`,
        `ادخل ببريدك: <span dir="ltr">${esc(p.email)}</span>. كلمة المرور يعطيك إياها صاحب النشاط، ولا نرسلها بالبريد.`,
      ],
      button: { label: "افتح الماسح", url: p.url },
      after: ["إن لم تكن تتوقع هذه الرسالة فتجاهلها."],
    }),
    text: plain([hello(noLinks(p.name)), "", `أضافك ${business} موظفًا في ماسح صِلة، لتضيف الأختام وتصرف المكافآت من جوالك.`, `افتح الماسح: ${p.url}`, `ادخل ببريدك: ${p.email}`, "كلمة المرور يعطيك إياها صاحب النشاط، ولا نرسلها بالبريد."]),
  };
}
