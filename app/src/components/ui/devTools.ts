/**
 * Developer / testing affordances (scheduler fast-forward, «تشغيل دورة الآن», «تقييم القواعد الآن», scheduler internals,
 * "local mode" notes) are shown only outside a production build, or when the operator sets
 * NEXT_PUBLIC_SILAH_DEV_TOOLS=1 on purpose (a staging server). Both values are inlined at build time, so this works in
 * server and client components alike.
 */
export const DEV_TOOLS = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_SILAH_DEV_TOOLS === "1";
