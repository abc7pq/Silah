import { NotificationPreview, PhoneFrame } from "@/components/WalletPass";

export function LockPreview({ brand, text, extra }: { brand: string; text: string; extra?: React.ReactNode }) {
  return (
    <aside className="flex flex-col items-center border-line bg-white px-4 py-[22px] xl:border-s">
      <span className="bd bd-ok mb-3">● مفعّلة</span>
      <PhoneFrame width={264} wallet={false} bg="linear-gradient(170deg,#1F5A63,#0E3B43)">
        <NotificationPreview brand={brand} text={text || "نص الإشعار يظهر هنا"} />
      </PhoneFrame>
      {extra}
    </aside>
  );
}
