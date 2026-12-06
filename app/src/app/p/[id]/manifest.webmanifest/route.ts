import { db } from "@/lib/db";

/** Legacy manifest URL: forward to the /app/{serial} manifest. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const cc = await db.customerCard.findUnique({ where: { id }, select: { code: true } });
  if (!cc) return new Response("Not found", { status: 404 });
  return Response.redirect(new URL(`/app/${cc.code}/manifest.webmanifest`, req.url), 308);
}
