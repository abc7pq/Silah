import QRCode from "qrcode";

/**
 * One shared sample QR for the template gallery previews (D12). Each preview used to inline its own ~200-rect QR SVG
 * (118 of them on «كل القوالب»); now every tile points at this one cached image.
 */
let svg: string | null = null;

export async function GET() {
  svg ??= await QRCode.toString("https://silah.win/c/sample", { type: "svg", margin: 0, color: { dark: "#0E3B43", light: "#FFFFFF" } });
  return new Response(svg, {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=86400, immutable" },
  });
}
