import type { Metadata } from "next";
import { PublicNotice } from "@/components/ui/States";

export const metadata: Metadata = { title: "البطاقة غير موجودة", robots: { index: false } };

/** /app/<serial> with an unknown serial: a customer-facing 404 (no dashboard links). */
export default function CardNotFound() {
  return (
    <PublicNotice
      icon="card"
      title="لم نجد هذه البطاقة"
      body="قد يكون الرابط ناقصًا أو حُذفت البطاقة. افتح الرابط الذي وصلك من المتجر مرة أخرى، أو امسح رمز QR في المتجر لتحصل على بطاقتك."
      action={{ href: "/", label: "التعرّف على صِلة" }}
    />
  );
}
