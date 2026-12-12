import type { Metadata, Viewport } from "next";
import { currentScanner } from "@/lib/auth";
import { db } from "@/lib/db";
import { NOT_UNDONE, riyadhDayStart, scannerPerms } from "@/lib/scanner";
import { ScannerApp, ScannerLogin } from "@/components/scanner/ScannerApp";

export const metadata: Metadata = {
  title: "الماسح",
  manifest: "/scanner/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ماسح صِلة", statusBarStyle: "default" },
};
// no maximum-scale: staff must be able to pinch-zoom (WCAG 1.4.4)
export const viewport: Viewport = { themeColor: "#0E3B43", width: "device-width", initialScale: 1 };

export default async function Scanner() {
  const s = await currentScanner();
  if (!s) return <ScannerLogin />;
  // "today" = since midnight in Riyadh; test-mode and undone («تراجع») operations are kept out of the counters
  const where = { merchantId: s.merchant.id, createdAt: { gte: riyadhDayStart() }, test: false, ...NOT_UNDONE, ...(s.manager ? { managerId: s.manager.id } : {}) };
  const perms = scannerPerms(s);
  const reports = perms.includes("reports"); // without «عرض التقارير» the counters are neither shown nor computed
  const [scans, rewards, cards] = await Promise.all([
    reports ? db.transaction.count({ where: { ...where, kind: { notIn: ["issue"] } } }) : 0,
    reports ? db.transaction.count({ where: { ...where, kind: "redeem" } }) : 0,
    db.card.findMany({ where: { merchantId: s.merchant.id }, select: { id: true, name: true, type: true, status: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return (
    <ScannerApp
      name={s.name}
      role={s.role}
      email={s.manager?.email ?? s.merchant.email}
      phone={s.manager?.phone ?? s.merchant.phone}
      location={s.locationName || s.merchant.companyName}
      scansToday={scans}
      rewardsToday={rewards}
      programs={cards}
      initialPerms={perms}
      userKey={s.manager ? `m:${s.manager.id}` : `owner:${s.merchant.id}`}
      kioskSession={s.kiosk}
    />
  );
}
