import { NextResponse } from "next/server";
import { limitedByIp } from "@/lib/http";
import { deviceCookie, findPass } from "@/components/customer/server";
import { MERCHANT_COOKIE, SCANNER_COOKIE } from "@/lib/auth";

/** Remember that this browser opened the card (see DEVICE_COOKIE). Opening /app/{serial} already proves possession of the serial. */
export async function POST(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-seen", 60, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const res = NextResponse.json({ ok: true });
  // a browser signed in to a dashboard or the scanner is the merchant's, not the customer's: it must not become «the
  // customer's device» by previewing the card page (QA 2026-12-20 SIL-01)
  const jar = req.headers.get("cookie") ?? "";
  if (new RegExp(`(?:^|;\\s*)(${MERCHANT_COOKIE}|${SCANNER_COOKIE})=`).test(jar)) return NextResponse.json({ ok: true, skipped: true });
  res.headers.append("set-cookie", deviceCookie(jar, cc.code));
  return res;
}
