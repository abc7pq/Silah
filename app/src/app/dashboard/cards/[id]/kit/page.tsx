import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { configFromRow } from "@/lib/cardModel";
import { origin } from "@/lib/origin";
import { Main } from "@/components/dash/ui";
import { CopyButton } from "@/components/dash/CopyButton";
import { KitAsset } from "@/components/builder/KitAsset";

export const metadata = { title: "حزمة التسويق — صِلة" };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const FONT = "Readex Pro, IBM Plex Sans Arabic, Tahoma, Arial, sans-serif";

function wrap(text: string, max: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

export default async function Kit({ params }: { params: Promise<{ id: string }> }) {
  const m = await requireMerchant();
  const card = await db.card.findFirst({ where: { id: (await params).id, merchantId: m.id } });
  if (!card) notFound();
  const cfg = configFromRow(card);
  const d = cfg.design;
  const brand = cfg.info.companyName || m.companyName || card.name;
  const short = `${await origin()}/c/${card.slug}`;
  const qrOpts = { margin: 1, color: { dark: "#0E3B43", light: "#FFFFFF" } };
  const qrPng = await QRCode.toDataURL(`${short}?utm_source=qr`, { ...qrOpts, width: 1024 });
  const qrSvg = await QRCode.toString(`${short}?utm_source=qr`, { ...qrOpts, type: "svg" });
  const qrFor = async (src: string) => QRCode.toDataURL(`${short}?utm_source=${src}`, { ...qrOpts, width: 600 });
  const [qStory, qPost, qSticker] = await Promise.all([qrFor("instagram_story"), qrFor("instagram_post"), qrFor("sticker")]);
  const desc = wrap(cfg.info.description || "بطاقة ولاء رقمية في جوالك", 30);

  const grad = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${d.stripBg}"/><stop offset=".65" stop-color="${d.bg}"/></linearGradient></defs>`;
  const story = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1920" viewBox="0 0 1080 1920" direction="rtl">${grad}
<rect width="1080" height="1920" fill="url(#g)"/>
<text x="540" y="260" text-anchor="middle" font-family="${FONT}" font-size="54" fill="${d.text}" opacity=".85">${esc(brand)}</text>
<text x="540" y="400" text-anchor="middle" font-family="${FONT}" font-size="92" font-weight="700" fill="${d.text}">${esc(card.name)}</text>
${desc.map((l, i) => `<text x="540" y="${510 + i * 66}" text-anchor="middle" font-family="${FONT}" font-size="46" fill="${d.text}" opacity=".85">${esc(l)}</text>`).join("")}
<rect x="250" y="760" width="580" height="580" rx="48" fill="#fff"/>
<image x="280" y="790" width="520" height="520" href="${qStory}" xlink:href="${qStory}"/>
<rect x="190" y="1440" width="700" height="120" rx="60" fill="${d.stampOn}"/>
<text x="540" y="1517" text-anchor="middle" font-family="${FONT}" font-size="50" font-weight="700" fill="${d.bg}">امسح واحصل على بطاقتك</text>
<text x="540" y="1700" text-anchor="middle" font-family="Readex Pro, Arial, sans-serif" font-size="36" fill="${d.text}" opacity=".75" direction="ltr">${esc(short.replace(/^https?:\/\//, ""))}</text>
</svg>`;
  const post = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1080" viewBox="0 0 1080 1080" direction="rtl">${grad}
<rect width="1080" height="1080" fill="url(#g)"/>
<text x="1000" y="170" text-anchor="start" font-family="${FONT}" font-size="44" fill="${d.text}" opacity=".85">${esc(brand)}</text>
<text x="1000" y="290" text-anchor="start" font-family="${FONT}" font-size="78" font-weight="700" fill="${d.text}">${esc(card.name)}</text>
${desc.map((l, i) => `<text x="1000" y="${380 + i * 56}" text-anchor="start" font-family="${FONT}" font-size="38" fill="${d.text}" opacity=".85">${esc(l)}</text>`).join("")}
<rect x="80" y="560" width="420" height="420" rx="36" fill="#fff"/>
<image x="105" y="585" width="370" height="370" href="${qPost}" xlink:href="${qPost}"/>
<text x="1000" y="780" text-anchor="start" font-family="${FONT}" font-size="46" font-weight="700" fill="${d.stampOn}">امسح الرمز</text>
<text x="1000" y="845" text-anchor="start" font-family="${FONT}" font-size="36" fill="${d.text}" opacity=".85">البطاقة تُحفظ في جوالك</text>
<text x="1000" y="900" text-anchor="start" font-family="${FONT}" font-size="36" fill="${d.text}" opacity=".85">بدون تطبيق</text>
</svg>`;
  const sticker = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1000" viewBox="0 0 1000 1000" direction="rtl">
<circle cx="500" cy="500" r="490" fill="${d.bg}"/><circle cx="500" cy="500" r="455" fill="none" stroke="${d.stampOn}" stroke-width="8" stroke-dasharray="4 18" stroke-linecap="round"/>
<text x="500" y="200" text-anchor="middle" font-family="${FONT}" font-size="58" font-weight="700" fill="${d.text}">${esc(brand)}</text>
<rect x="280" y="250" width="440" height="440" rx="36" fill="#fff"/>
<image x="305" y="275" width="390" height="390" href="${qSticker}" xlink:href="${qSticker}"/>
<text x="500" y="790" text-anchor="middle" font-family="${FONT}" font-size="54" font-weight="700" fill="${d.stampOn}">امسح واجمع مكافآتك</text>
</svg>`;
  const shareText = `${brand}: ${card.name}\n${cfg.info.description}\nاحصل على بطاقتك الرقمية الآن: ${short}?utm_source=whatsapp`;
  const caption = `✨ ${card.name} ✨\n${cfg.info.description}\n${cfg.info.howToEarn}\nالرابط في البايو 👆`;

  return (
    <Main>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">حزمة التسويق</h1>
          <p className="sub">ملفات جاهزة لنشر بطاقة «{card.name}»: رمز QR، قصة وإعلان لإنستقرام، ملصق دائري، ونصوص مشاركة. كل رمز يحمل مصدر UTM خاصًا به.</p>
        </div>
        <div className="flex gap-2">
          <Link href={`/dashboard/cards/${card.id}/poster`} className="btn btn-gh">ملصق A4 للطباعة</Link>
          <Link href={`/dashboard/cards/${card.id}/edit?step=info`} className="btn btn-gh">رجوع للبطاقة</Link>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KitAsset title="رمز QR" hint="للمطبوعات والكاشير" png={qrPng} file={`${card.slug}-qr`} w={1024} h={1024} />
        <KitAsset title="رمز QR (متجه)" hint="SVG للمطابع بأي مقاس" svg={qrSvg} file={`${card.slug}-qr-vector`} w={1024} h={1024} />
        <KitAsset title="قصة إنستقرام" hint="بمقاس شاشة الجوال" svg={story} file={`${card.slug}-story`} w={1080} h={1920} />
        <KitAsset title="منشور مربع" hint="لإنستقرام وفيسبوك" svg={post} file={`${card.slug}-post`} w={1080} h={1080} />
        <KitAsset title="ملصق دائري" hint="للطاولة أو الباب" svg={sticker} file={`${card.slug}-sticker`} w={1000} h={1000} />
        <div className="box flex flex-col gap-3">
          <b className="text-navy">نصوص المشاركة</b>
          <div>
            <div className="kl mb-1">رسالة واتساب</div>
            <p className="whitespace-pre-line rounded-lg bg-canvas p-2.5 text-xs leading-6">{shareText}</p>
            <div className="mt-2"><CopyButton text={shareText} /></div>
          </div>
          <div>
            <div className="kl mb-1">تعليق منشور</div>
            <p className="whitespace-pre-line rounded-lg bg-canvas p-2.5 text-xs leading-6">{caption}</p>
            <div className="mt-2"><CopyButton text={caption} /></div>
          </div>
        </div>
      </div>
    </Main>
  );
}
