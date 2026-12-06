import type { Metadata } from "next";
import { PublicNotice } from "@/components/ui/States";

export const metadata: Metadata = { title: "برنامج الولاء غير متاح", robots: { index: false } };

/** /join/<slug> with an unknown slug: a customer-facing 404 (no dashboard links). */
export default function JoinNotFound() {
  return (
    <PublicNotice
      icon="qr"
      title="لم نجد برنامج الولاء هذا"
      body="قد يكون المتجر أوقف البرنامج أو تغيّر الرابط. امسح رمز QR في المتجر من جديد لتصل إلى صفحة التسجيل الصحيحة."
      action={{ href: "/", label: "التعرّف على صِلة" }}
    />
  );
}
