import { NextResponse } from "next/server";
import { limitedByIp } from "@/lib/http";
import { deviceCookie, findPass } from "@/components/customer/server";

/** Remember that this browser opened the card (see DEVICE_COOKIE). Opening /app/{serial} already proves possession of the serial. */
export async function POST(req: Request, ctx: { params: Promise<{ serial: string }> }) {
  const limited = limitedByIp(req, "pass-seen", 60, 60_000);
  if (limited) return limited;
  const cc = await findPass((await ctx.params).serial);
  if (!cc) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  const res = NextResponse.json({ ok: true });
  res.headers.append("set-cookie", deviceCookie(req.headers.get("cookie"), cc.code));
  return res;
}
