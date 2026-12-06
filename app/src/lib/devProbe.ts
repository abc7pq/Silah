import "server-only";
import { headers } from "next/headers";

/**
 * Test-only failure / latency injection for the error.tsx and loading.tsx boundaries.
 * Honoured ONLY when NODE_ENV !== "production" (a no-op in production builds).
 *   x-silah-test-fail: customers            → throws in pages that call devProbe("customers")  ("*" = every probe)
 *   x-silah-test-delay: customers           → waits x-silah-test-delay-ms (default 2500, max 15000) first
 * Scopes can be comma separated. Playwright sets these with page.setExtraHTTPHeaders().
 */
export async function devProbe(scope: string) {
  if (process.env.NODE_ENV === "production") return;
  const h = await headers();
  const hit = (v: string | null) => !!v && v.split(",").some((s) => s.trim() === scope || s.trim() === "*");
  if (hit(h.get("x-silah-test-delay"))) {
    const ms = Math.min(15000, Math.max(0, Number(h.get("x-silah-test-delay-ms")) || 2500));
    await new Promise((r) => setTimeout(r, ms));
  }
  if (hit(h.get("x-silah-test-fail"))) throw new Error(`[test] forced failure in "${scope}" (x-silah-test-fail)`);
}
