import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { PreviewProvider } from "@/components/messages/Preview";

export const metadata: Metadata = { title: { default: "البريد الوارد", template: "%s — صِلة" } };

export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const m = await requireMerchant();
  return <PreviewProvider brand={m.companyName || "اسم النشاط"}>{children}</PreviewProvider>;
}
