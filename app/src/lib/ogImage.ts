/**
 * Link-preview image for a merchant's join link (round 22, /og/card/[slug]): only raster logos the image renderer can
 * draw (PNG / JPEG data URLs, or the sample PNGs under /samples/). Anything else returns null, and the join page then
 * keeps Silah's default preview image.
 */
export function usableLogo(logo: string | undefined | null): string | null {
  if (!logo) return null;
  if (/^data:image\/(png|jpe?g);base64,/.test(logo)) return logo;
  // no ".." can match: folder and file names are word characters and dashes only
  if (/^\/samples\/(?:[\w-]+\/)*[\w-]+\.png$/.test(logo)) return logo;
  return null;
}

/** Silah's default preview image (app/opengraph-image.png). A page that sets its own openGraph must list it again:
 *  Next does not merge a parent's file-based image into a child's openGraph object. */
export const DEFAULT_OG_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: "صِلة: بطاقات ولاء رقمية داخل محفظة الجوال، بلا تطبيقات" };
