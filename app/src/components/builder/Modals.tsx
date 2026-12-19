"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/Icon";
import { Dialog } from "@/components/ui/Dialog";

export function PreviewModal({
  cardId,
  slug,
  origin,
  status,
  busy,
  msg,
  onActivate,
  onClose,
}: {
  cardId: string;
  slug: string;
  origin: string;
  status: string;
  busy: boolean;
  msg: string;
  onActivate: () => void;
  onClose: () => void;
}) {
  const short = `${origin}/c/${slug}`;
  const qrUrl = `${short}?utm_source=qr`;
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toDataURL(qrUrl, { margin: 1, width: 480, color: { dark: "#0E3B43", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(""));
  }, [qrUrl]);
  return (
    <Dialog open onClose={onClose} label="بطاقتك جاهزة" z="z-[70]" className="box w-full max-w-[460px] p-[26px] text-center" testId="preview-modal">
        <div className="flex items-start justify-between">
          <span className={`bd ${status === "active" ? "bd-ok" : "bd-gr"}`}>● {status === "active" ? "نشطة" : status === "paused" ? "موقوفة" : "تجريبية"}</span>
          <button type="button" onClick={onClose} className="-m-2 grid h-11 w-11 place-items-center rounded-lg text-mut hover:bg-canvas hover:text-ink" aria-label="إغلاق"><Icon name="x" size={18} /></button>
        </div>
        <h2 className="h2 mt-1 text-lg" data-autofocus tabIndex={-1}>بطاقتك جاهزة</h2>
        <p className="sub">امسح الرمز لتجربة البطاقة على جوالك، أو انسخ الرابط وشاركه.</p>
        <div className="mx-auto my-4 grid h-[220px] w-[220px] place-items-center rounded-xl border border-line bg-white p-2">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="رمز QR لرابط البطاقة" className="h-full w-full" data-testid="preview-qr" />
          ) : (
            <span className="text-xs text-mut">جاري إنشاء الرمز…</span>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-md border border-line px-3 py-2">
          <code className="en min-w-0 flex-1 truncate text-start text-sm text-ink" data-testid="short-link">{short}</code>
          <button
            type="button"
            className="chip shrink-0"
            onClick={() => {
              navigator.clipboard?.writeText(short).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
          >
            <Icon name={copied ? "check" : "copy"} size={13} /> {copied ? "تم النسخ" : "نسخ"}
          </button>
        </div>
        {status === "inactive" && <p className="mt-2 rounded-lg bg-amber-soft px-3 py-2 text-xs text-amber-800">البطاقة غير مفعّلة: يمكن إصدار حتى 10 بطاقات تجريبية فقط قبل التفعيل.</p>}
        {status === "paused" && <p className="mt-2 rounded-lg bg-amber-soft px-3 py-2 text-xs text-amber-800">البطاقة موقوفة مؤقتًا: لا تُصدر بطاقات جديدة حتى تعيد تفعيلها.</p>}
        {/* round 22: one column on phones (two download buttons side by side made the dialog 394px wide on a 375px screen) */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a href={`/dashboard/cards/${cardId}/poster?print=1`} target="_blank" className="btn btn-gh">
            <Icon name="download" size={14} /> تنزيل ملصق PDF
          </a>
          <a href={`/dashboard/cards/${cardId}/kit`} target="_blank" className="btn btn-gh">
            <Icon name="download" size={14} /> تنزيل حزمة التسويق
          </a>
          {status === "active" ? (
            <a href={qrUrl} target="_blank" className="btn btn-gh">
              <Icon name="eye" size={14} /> فتح صفحة الإصدار
            </a>
          ) : (
            <button type="button" disabled={busy} onClick={onActivate} className="btn btn-am" data-testid="modal-activate">
              {busy ? "جاري التفعيل…" : "تفعيل البطاقة"}
            </button>
          )}
          <button type="button" onClick={onClose} className="btn btn-white">إغلاق</button>
        </div>
        {msg && <p className="mt-2 text-sm text-bad" role="alert">{msg}</p>}
    </Dialog>
  );
}

const HELP: [string, string][] = [
  ["نوع البطاقة", "اختر آلية الولاء: أختام أو نقاط أو عضوية أو خصم أو استرداد نقدي أو كوبون أو باقة زيارات أو بطاقة هدية."],
  ["الإعدادات", "قواعد الكسب والمكافآت، الساعات السعيدة، الصلاحية، نموذج الإصدار، روابط UTM والحدود."],
  ["التصميم", "عدد الأختام والأيقونات والشعار وصورة الشريط والألوان السبعة — مع معاينة فورية."],
  ["المعلومات", "الوصف ورسائل الإشعارات والإحالة والروابط والشروط وبيانات المُصدر."],
];

export function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} label="كيف تنشئ بطاقتك؟" z="z-[70]" className="box w-full max-w-[480px] p-6">
        <div className="flex items-center justify-between">
          <h2 className="h2 text-base">كيف تنشئ بطاقتك؟</h2>
          <button type="button" onClick={onClose} className="-m-2 grid h-11 w-11 place-items-center rounded-lg text-mut hover:bg-canvas hover:text-ink" aria-label="إغلاق"><Icon name="x" size={18} /></button>
        </div>
        <ol className="mt-3 space-y-3">
          {HELP.map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="en grid h-7 w-7 shrink-0 place-items-center rounded-full bg-navy text-xs font-bold text-amber">{i + 1}</span>
              <span>
                <b className="text-navy">{t}</b>
                <span className="sub mt-0 block text-[12.5px]">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="sub mt-4">تُحفظ تغييراتك تلقائيًا بعد أول «متابعة». الحقول المميزة بـ <span className="text-bad">*</span> (إلزامية) مطلوبة قبل الإنهاء.</p>
        <button type="button" onClick={onClose} className="btn mt-4 w-full">فهمت</button>
    </Dialog>
  );
}
