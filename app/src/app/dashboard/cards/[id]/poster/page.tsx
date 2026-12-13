import { easeGradient } from "@/lib/easeGradient";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { requireMerchant } from "@/lib/auth";
import { configFromRow, EMPTY_STATE } from "@/lib/cardModel";
import { origin } from "@/lib/origin";
import { PrintButton } from "@/components/dash/PrintButton";
import { WalletPass } from "@/components/WalletPass";

export const metadata = { title: "ملصق البطاقة — صِلة" };

const PRINT_CSS = `
@page { size: A4 portrait; margin: 0; }
@media print {
  html, body { background: #fff !important; }
  body * { visibility: hidden !important; }
  #poster, #poster * { visibility: visible !important; }
  #poster { position: absolute !important; inset: 0 !important; overflow: visible !important; }
  #poster .sheet { box-shadow: none !important; margin: 0 !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}`;

export default async function Poster({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const m = await requireMerchant();
  const card = await db.card.findFirst({ where: { id: (await params).id, merchantId: m.id } });
  if (!card) notFound();
  const sp = await searchParams;
  const cfg = configFromRow(card);
  const short = `${await origin()}/c/${card.slug}`;
  const url = `${short}?utm_source=poster`;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 800, color: { dark: "#0E3B43", light: "#FFFFFF" } });
  const brand = cfg.info.companyName || m.companyName;
  const d = cfg.design;
  return (
    <div id="poster" className="fixed inset-0 z-[60] overflow-auto bg-slate-200 print:bg-white">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <div className="flex flex-col items-center py-8 print:py-0">
        <div className="mb-4 flex gap-2 print:hidden">
          <PrintButton auto={sp.print === "1"} label="تنزيل PDF / طباعة" />
          <a href={`/dashboard/cards/${card.id}/kit`} className="btn btn-gh mt-4">حزمة التسويق</a>
        </div>
        <div className="sheet flex aspect-[210/297] w-[210mm] max-w-full flex-col overflow-hidden bg-white shadow-2xl" style={{ color: d.text }}>
          <div className="flex flex-1 flex-col items-center px-[14mm] pb-[10mm] pt-[16mm] text-center" style={{ background: easeGradient("170deg", d.stripBg, d.bg, 60) }}>
            {d.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.logo} alt="" className="h-[18mm] max-w-[60mm] object-contain" />
            ) : (
              <div className="text-[15pt] font-semibold opacity-90">{brand}</div>
            )}
            <h1 className="mt-[6mm] text-[30pt] font-bold leading-tight">{card.name}</h1>
            {cfg.info.description && <p className="mx-auto mt-[3mm] max-w-[150mm] text-[13pt] leading-relaxed opacity-85">{cfg.info.description}</p>}
            <div className="mt-[8mm] rounded-[6mm] bg-white p-[5mm] shadow-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="رمز QR" className="h-[78mm] w-[78mm]" />
            </div>
            <p className="mt-[7mm] text-[18pt] font-bold">امسح الرمز واحصل على بطاقتك في ثوان</p>
            <p className="mt-[1.5mm] text-[11pt] opacity-75">بدون تطبيق — تُحفظ البطاقة في محفظة جوالك</p>
            <div className="mt-auto w-[92mm] pt-[8mm]">
              <WalletPass cfg={cfg} brand={brand} state={{ ...EMPTY_STATE, stamps: Math.min(3, d.stampCount - 1) }} link={short} />
            </div>
          </div>
          <div className="flex items-center justify-between bg-white px-[14mm] py-[5mm] text-[10pt] text-slate-600">
            <span className="en">{short}</span>
            <span>بطاقة رقمية عبر صِلة</span>
          </div>
        </div>
      </div>
    </div>
  );
}
