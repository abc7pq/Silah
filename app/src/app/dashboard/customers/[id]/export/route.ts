import { NextResponse } from "next/server";
import { currentMerchant } from "@/lib/auth";
import { collectCustomerData, exportCsv } from "../data";

/**
 * «تصدير بيانات العميل» (PDPL right of access): GET ?format=json (default) | csv — a download of everything Silah
 * holds about this customer of the signed-in merchant.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "سجّل الدخول أولا" }, { status: 401 });
  const data = await collectCustomerData(m.id, (await ctx.params).id);
  if (!data) return NextResponse.json({ error: "العميل غير موجود" }, { status: 404 });
  const csv = new URL(req.url).searchParams.get("format") === "csv";
  const day = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // Riyadh date
  // Arabic file name (RFC 5987) with an ASCII fallback; characters a file system rejects are dropped from the name
  const safe = data.customer.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").trim().slice(0, 40) || "عميل";
  const ext = csv ? "csv" : "json";
  const name = `بيانات-العميل-${safe.replace(/\s+/g, "-")}-${day}.${ext}`;
  const body = csv ? exportCsv(data) : JSON.stringify(data, null, 2);
  return new NextResponse(body, {
    headers: {
      "content-type": csv ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="customer-${data.customer.id}-${day}.${ext}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
