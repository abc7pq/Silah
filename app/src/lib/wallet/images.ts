// Pass images rendered on the server with sharp (librsvg): icon, logo and the strip with the live stamp grid.
// Apple needs PNG files inside the .pkpass; Google loads PNGs from public https URLs (api/wallet/img).
import { createHash } from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import sharp, { type OverlayOptions, type Sharp } from "sharp";
import type { CardConfig } from "@/lib/cardModel";
import { STAMP_LIBRARY } from "@/components/builder/stampIcons";
import { ICON_SVG } from "@/components/Icon";
import { ensurePassFonts } from "./fonts";
import { fetchRemoteImage } from "./remoteImage";
import { cut, firstChar } from "./text";

// Readex Pro (brand v2) is bundled (fonts.ts registers it before the first text render); the rest are fallbacks only
const FONT = "Readex Pro, IBM Plex Sans Arabic, Segoe UI, Tahoma, Noto Sans Arabic, Noto Naskh Arabic, Arial, sans-serif";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hex6 = (h: string, fb: string) => (/^#[0-9a-f]{6}$/i.test(h) ? h : fb);

/**
 * Every sharp() over merchant / remote bytes: a 25-megapixel ceiling (a 30k×30k PNG header would otherwise allocate
 * gigabytes), no animation frames (a GIF / animated WebP renders as its first frame instead of all of them), and a hard
 * error on any corrupt input instead of a best-effort decode. Our own SVG layers are small and trusted.
 */
const SHARP_OPTS = { limitInputPixels: 25e6, failOn: "error" as const, animated: false };

/** PNG / JPEG / WebP by magic bytes: merchant uploads and remote logos are rasters, never an SVG (librsvg would run it). */
function isRaster(b: Buffer): boolean {
  if (b.length >= 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) return true;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  return b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
}

/**
 * data: URL, /public path or https image URL → bytes (null when missing / unreadable). Untrusted sources (data URLs,
 * remote URLs) must be rasters; files under public/ (the sample strips are SVG) are ours.
 */
export async function loadImage(src: string | undefined | null): Promise<Buffer | null> {
  const s = (src ?? "").trim();
  if (!s) return null;
  try {
    if (s.startsWith("data:")) {
      const m = /^data:image\/(png|jpe?g|webp);base64,([\s\S]*)$/i.exec(s);
      if (!m) return null;
      const buf = Buffer.from(m[2], "base64");
      return isRaster(buf) ? buf : null;
    }
    if (s.startsWith("/")) {
      // only files inside public/: "/../" (or an encoded variant) must not reach the rest of the disk
      const root = path.join(process.cwd(), "public");
      const file = path.resolve(root, decodeURIComponent(s.split(/[?#]/)[0]).replace(/^\/+/, ""));
      if (!file.startsWith(root + path.sep)) return null;
      return await readFile(file);
    }
    // remote logos: https only, public addresses only (checked after DNS, connection pinned), redirects re-checked
    // hop by hop (max 3), images only, at most 2 MB streamed, 8 s — see remoteImage.ts. Anything else (http:, file:,
    // ftp:, internal hosts) is refused.
    if (/^https:\/\//i.test(s)) {
      const buf = await fetchRemoteImage(s);
      return buf && isRaster(buf) ? buf : null;
    }
  } catch {}
  return null;
}

/**
 * Rendered PNGs keyed by everything that goes into them (design, brand, grid, text, size). A pass build renders nine
 * images and every registered iPhone fetches the pass after each push, so the same strip would otherwise be drawn
 * dozens of times a minute. Bounded (entries + age) and shared across HMR bundles on globalThis.
 */
const PNG_MAX = 400;
const PNG_TTL_MS = 10 * 60_000;
const gp = globalThis as unknown as { __silahPngCache?: Map<string, { buf: Buffer; at: number }> };
const pngCache = (): Map<string, { buf: Buffer; at: number }> => (gp.__silahPngCache ??= new Map());
const keyOf = (kind: string, input: unknown) => kind + ":" + createHash("sha1").update(JSON.stringify(input)).digest("base64url");
async function memoPng(key: string, make: () => Promise<Buffer>): Promise<Buffer> {
  const c = pngCache();
  const hit = c.get(key);
  if (hit && Date.now() - hit.at < PNG_TTL_MS) {
    c.delete(key);
    c.set(key, hit); // most recently used last
    return hit.buf;
  }
  const buf = await make();
  c.set(key, { buf, at: Date.now() });
  while (c.size > PNG_MAX) c.delete(c.keys().next().value as string);
  return buf;
}
/** Tests / dashboard: drop every cached image. */
export function resetImageCache() {
  pngCache().clear();
}

function initialSvg(cfg: CardConfig, brand: string, size: number) {
  const bg = hex6(cfg.design.stampOn, "#D9A441");
  const fg = hex6(cfg.design.bg, "#0E3B43");
  // the first whole character: charAt(0) gave half an emoji («🍩 دونات» → «�»; review 2026-12-21C, INPUT-6)
  const ch = firstChar((brand || cfg.name || "ص").trim()) || "ص";
  const r = Math.round(size * 0.22);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="${bg}"/><text x="50%" y="50%" dy="0.36em" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${Math.round(size * 0.56)}" fill="${fg}">${esc(ch)}</text></svg>`;
}

/** Square icon: the card's push icon, else its logo on the card colour, else the brand initial. */
export function renderIcon(cfg: CardConfig, brand: string, size: number): Promise<Buffer> {
  const d = cfg.design;
  return memoPng(keyOf("icon", [d.pushIcon, d.logo, d.bg, d.stampOn, cfg.name, brand, size]), () => renderIconNow(cfg, brand, size));
}

async function renderIconNow(cfg: CardConfig, brand: string, size: number): Promise<Buffer> {
  const src = (await loadImage(cfg.design.pushIcon)) ?? (await loadImage(cfg.design.logo));
  if (src) {
    try {
      const bg = hex6(cfg.design.bg, "#0E3B43");
      const inner = await sharp(src, SHARP_OPTS).resize(Math.round(size * 0.8), Math.round(size * 0.8), { fit: "inside", withoutEnlargement: false }).png().toBuffer();
      return await sharp({ create: { width: size, height: size, channels: 4, background: bg } })
        .composite([{ input: inner, gravity: "centre" }])
        .png()
        .toBuffer();
    } catch {}
  }
  await ensurePassFonts();
  return sharp(Buffer.from(initialSvg(cfg, brand, size))).png().toBuffer();
}

/** Wide logo slot (Apple: 160×50 pt): the uploaded logo fitted, else the icon at the slot height (the wordmark is logoText). */
export function renderLogo(cfg: CardConfig, brand: string, w: number, h: number): Promise<Buffer> {
  const d = cfg.design;
  return memoPng(keyOf("logo", [d.logo, d.pushIcon, d.bg, d.stampOn, cfg.name, brand, w, h]), () => renderLogoNow(cfg, brand, w, h));
}

async function renderLogoNow(cfg: CardConfig, brand: string, w: number, h: number): Promise<Buffer> {
  const src = await loadImage(cfg.design.logo);
  if (src) {
    try {
      return await sharp(src, SHARP_OPTS).resize(w, h, { fit: "inside", withoutEnlargement: false }).png().toBuffer();
    } catch {}
  }
  return renderIcon(cfg, brand, h);
}

function gridCols(total: number) {
  if (total <= 5) return total;
  if (total <= 10) return Math.ceil(total / 2);
  if (total <= 12) return 6;
  if (total <= 21) return 7;
  return Math.min(10, Math.ceil(total / 3));
}

const alpha = (hex: string, a: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + a : hex);

export type StripState = { total: number; filled: number; kind: "stamps" | "visits" } | null;

/**
 * The strip: background image (cover, darkened like the web card) or the card's gradient, the stamp grid for stamp /
 * prepaid cards, and the offer sentence (when there is room). Right-to-left order for Arabic cards.
 */
export function renderStrip(cfg: CardConfig, grid: StripState, offer: string, w: number, h: number): Promise<Buffer> {
  return memoPng(keyOf("strip", [cfg.design, cfg.settings.language, grid, offer, w, h]), () => renderStripNow(cfg, grid, offer, w, h));
}

async function renderStripNow(cfg: CardConfig, grid: StripState, offer: string, w: number, h: number): Promise<Buffer> {
  const d = cfg.design;
  const stripBg = hex6(d.stripBg, "#1F7A74");
  const bg = hex6(d.bg, "#0E3B43");
  const text = hex6(d.text, "#FFFFFF");
  const img = await loadImage(d.stripImage);
  let base: Sharp;
  if (img) {
    try {
      base = sharp(await sharp(img, SHARP_OPTS).resize(w, h, { fit: "cover" }).png().toBuffer());
    } catch {
      base = sharp(Buffer.from(gradientSvg(w, h, stripBg, bg)));
    }
  } else base = sharp(Buffer.from(gradientSvg(w, h, stripBg, bg)));

  const layers: OverlayOptions[] = [];
  if (img) layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#o)"/></svg>`) });

  const rtl = cfg.settings.language !== "en";
  const showOffer = !!offer.trim() && (!grid || grid.total <= 10);
  const gridH = showOffer ? Math.round(h * 0.68) : h;

  if (grid) {
    const total = Math.max(1, Math.min(30, grid.total));
    const cols = gridCols(total);
    const rows = Math.ceil(total / cols);
    const pad = Math.round(Math.min(w, h) * 0.08);
    const cellW = (w - pad * 2) / cols;
    const cellH = (gridH - pad * 2) / rows;
    const r = Math.max(8, Math.min(cellW, cellH) * 0.42);
    const sw = Math.max(1.5, r * 0.09);
    const onImg = !!img;
    const parts: string[] = [];
    const imgLayers: { x: number; y: number; size: number; src: Buffer }[] = [];
    const iconFor = (name: string) => (STAMP_LIBRARY[name]?.svg ?? ICON_SVG[name] ?? ICON_SVG.star);
    const gridTop = (gridH - rows * cellH) / 2;
    for (let i = 0; i < total; i++) {
      const row = Math.floor(i / cols);
      let col = i % cols;
      // last row centred when it is not full
      const inRow = row === rows - 1 ? total - row * cols : cols;
      const offset = ((cols - inRow) * cellW) / 2;
      if (rtl) col = inRow - 1 - col;
      const cx = pad + offset + col * cellW + cellW / 2;
      const cy = gridTop + row * cellH + cellH / 2;
      const visits = grid.kind === "visits";
      const on = visits ? i >= grid.filled : i < grid.filled;
      const last = !visits && i === total - 1 && !on;
      const fill = on ? hex6(d.stampBg, "#12434B") : alpha(hex6(d.stampBg, "#12434B"), onImg ? "59" : "40");
      const stroke = on ? hex6(d.outline, "#FFFFFF") : alpha(hex6(d.outline, "#FFFFFF"), "73");
      parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw.toFixed(2)}"/>`);
      const iconName = on ? d.stampIconOn : d.stampIconOff;
      const color = on ? hex6(d.stampOn, "#D9A441") : hex6(d.stampOff, "#3E6B70");
      const isz = r * (last ? 0.95 : 1.05);
      if (!last && iconName && (iconName.startsWith("data:") || iconName.startsWith("/"))) {
        const src = await loadImage(iconName);
        if (src) imgLayers.push({ x: Math.round(cx - isz / 2), y: Math.round(cy - isz / 2), size: Math.round(isz), src });
        continue;
      }
      const svg = last ? ICON_SVG.gift : iconFor(iconName || "star");
      const s = isz / 24;
      parts.push(
        `<g transform="translate(${(cx - isz / 2).toFixed(1)},${(cy - isz / 2).toFixed(1)}) scale(${s.toFixed(3)})" fill="none" stroke="${color}" stroke-width="${(on ? 2 : 1.5).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity="${on ? 1 : 0.6}">${svg}</g>`,
      );
    }
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${parts.join("")}</svg>`) });
    for (const l of imgLayers) {
      try {
        layers.push({ input: await sharp(l.src, SHARP_OPTS).resize(l.size, l.size, { fit: "inside" }).png().toBuffer(), left: l.x, top: l.y });
      } catch {}
    }
  }

  if (showOffer) {
    await ensurePassFonts();
    const fs =Math.round(Math.max(14, Math.min(h * 0.15, w * 0.04)));
    const y = grid ? gridH + (h - gridH) / 2 : h / 2;
    const color = img ? "#FFFFFF" : text;
    layers.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><text x="50%" y="${y.toFixed(1)}" dy="0.36em" text-anchor="middle" direction="${rtl ? "rtl" : "ltr"}" font-family="${FONT}" font-weight="600" font-size="${fs}" fill="${color}" style="paint-order:stroke" stroke="rgba(0,0,0,.25)" stroke-width="${(fs * 0.08).toFixed(1)}">${esc(cut(offer.trim(), 70))}</text></svg>`,
      ),
    });
  }

  // palette PNG: Wallet strips are flat art, and a 500 KB pass is slow to add over mobile data
  return base.composite(layers).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer();
}

function gradientSvg(w: number, h: number, a: string, b: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
}
