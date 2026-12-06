"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Sheet, copyText, useToast } from "./Sheet";
import { publicUrl } from "@/lib/publicUrl";

import type { InfoRow } from "./lib";

/** Issue-page footer: copy link + card information / privacy / terms modals. */
export function JoinFooter({
  slug,
  color,
  info,
  privacy,
  terms,
  termsHref,
}: {
  slug: string;
  color: string;
  info: InfoRow[];
  privacy: string;
  terms: string;
  termsHref: string;
}) {
  const [open, setOpen] = useState<"" | "info" | "privacy" | "terms">("");
  const { toast, toastNode } = useToast();
  const close = () => setOpen("");
  const link = (k: typeof open, t: string) => (
    <button type="button" onClick={() => setOpen(k)} className="min-h-11 px-1.5 underline-offset-4 hover:underline">
      {t}
    </button>
  );
  return (
    <>
      <div className="mt-6 flex flex-col items-center gap-3 text-[13px]" style={{ color }}>
        <button
          type="button"
          onClick={async () => {
            const ok = await copyText(publicUrl(`/join/${slug}`));
            toast(ok ? "تم نسخ رابط البطاقة" : "تعذّر النسخ، انسخ الرابط من شريط العنوان");
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 font-medium"
          style={{ borderColor: color + "55" }}
        >
          <Icon name="copy" size={15} /> نسخ رابط البطاقة
        </button>
        <div className="flex flex-wrap items-center justify-center gap-x-1 opacity-90">
          {link("info", "معلومات البطاقة")}
          <span aria-hidden>·</span>
          {link("privacy", "الخصوصية")}
          <span aria-hidden>·</span>
          {link("terms", "الشروط")}
        </div>
      </div>

      <Sheet open={open === "info"} onClose={close} title="معلومات البطاقة" labelledBy="sh-info">
        {info.length ? (
          <dl className="divide-y divide-line">
            {info.map((r) => (
              <div key={r.label} className="py-2.5">
                <dt className="text-[11.5px] text-mut">{r.label}</dt>
                <dd className="mt-0.5 whitespace-pre-line text-sm leading-6">
                  {r.href ? (
                    <a href={r.href} target="_blank" rel="noreferrer" className="text-info underline">
                      {r.value}
                    </a>
                  ) : (
                    r.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-mut">لم يُضف النشاط التجاري معلومات إضافية لهذه البطاقة بعد.</p>
        )}
      </Sheet>
      <Sheet open={open === "privacy"} onClose={close} title="سياسة الخصوصية" labelledBy="sh-privacy">
        <p className="whitespace-pre-line text-sm leading-7 text-ink">{privacy}</p>
      </Sheet>
      <Sheet open={open === "terms"} onClose={close} title="شروط الاستخدام" labelledBy="sh-terms">
        <p className="whitespace-pre-line text-sm leading-7 text-ink">{terms}</p>
        {termsHref && (
          <a href={termsHref} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-info underline">
            الشروط والأحكام الكاملة
          </a>
        )}
      </Sheet>
      {toastNode}
    </>
  );
}
