// The brand font for server-rendered pass images. sharp renders SVG text with librsvg + Pango + fontconfig, which only
// know the fonts installed on the machine: a server without IBM Plex Sans Arabic drew the strip's Arabic offer text
// in whatever fallback it had (Segoe UI / DejaVu / none). The font ships with the app instead, from the OFL-1.1 npm
// package @ibm/plex-sans-arabic (WOFF 1.0 files). FreeType in the bundled libvips does not read WOFF, so each needed
// weight is unpacked once to its original TrueType bytes (WOFF 1.0 is a lossless zlib wrapper of the sfnt tables)
// in the OS temp folder and registered with fontconfig through sharp's `text` input (`fontfile`). After that, SVG
// <text font-family="IBM Plex Sans Arabic"> in any later sharp call uses it. Missing package / any failure → the
// previous fallback fonts, never an error.
import { mkdir, readFile, rename, stat, unlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { inflateSync } from "zlib";
import sharp from "sharp";

// Brand v2 (2026-12-06): Readex Pro, shipped as static TrueType files in assets/fonts/readex-pro (OFL-1.1, from
// Google Fonts) — TTF needs no WOFF unpacking. IBM Plex Sans Arabic (npm package) stays as the fallback path.
export const PASS_FONT_FAMILY = "Readex Pro";
const LEGACY_FAMILY = "IBM Plex Sans Arabic";
const WEIGHTS = ["Regular", "SemiBold", "Bold"] as const;

/** WOFF 1.0 → the original sfnt (TrueType / CFF) bytes. */
export function woffToSfnt(w: Buffer): Buffer {
  if (w.length < 44 || w.readUInt32BE(0) !== 0x774f4646) throw new Error("not a WOFF 1.0 file");
  const flavor = w.readUInt32BE(4);
  const numTables = w.readUInt16BE(12);
  let es = 0;
  while (1 << (es + 1) <= numTables) es++;
  const searchRange = (1 << es) * 16;
  const head = Buffer.alloc(12 + numTables * 16);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(numTables, 4);
  head.writeUInt16BE(searchRange, 6);
  head.writeUInt16BE(es, 8);
  head.writeUInt16BE(numTables * 16 - searchRange, 10);
  let off = head.length;
  const bodies: Buffer[] = [];
  for (let i = 0; i < numTables; i++) {
    const o = 44 + i * 20;
    const tag = w.readUInt32BE(o), offset = w.readUInt32BE(o + 4), compLength = w.readUInt32BE(o + 8), origLength = w.readUInt32BE(o + 12), checksum = w.readUInt32BE(o + 16);
    const raw = w.subarray(offset, offset + compLength);
    const data = compLength < origLength ? inflateSync(raw) : raw;
    if (data.length !== origLength) throw new Error("corrupt WOFF table");
    const p = 12 + i * 16;
    head.writeUInt32BE(tag, p);
    head.writeUInt32BE(checksum, p + 4);
    head.writeUInt32BE(off, p + 8);
    head.writeUInt32BE(origLength, p + 12);
    const pad = (4 - (data.length % 4)) % 4;
    bodies.push(data, Buffer.alloc(pad));
    off += data.length + pad;
  }
  return Buffer.concat([head, ...bodies]);
}

const g = globalThis as unknown as { __silahPassFonts?: Promise<boolean> };

async function registerReadex(): Promise<number> {
  const dir = path.join(process.cwd(), "assets", "fonts", "readex-pro");
  let n = 0;
  for (const wgt of WEIGHTS) {
    try {
      const ttf = path.join(dir, `ReadexPro-${wgt}.ttf`);
      await sharp({ text: { text: "ص", font: `${PASS_FONT_FAMILY} ${wgt} 12`, fontfile: ttf } }).png().toBuffer();
      n++;
    } catch (e) {
      console.warn(`[wallet:fonts] ${PASS_FONT_FAMILY} ${wgt} not registered:`, e instanceof Error ? e.message : e);
    }
  }
  return n;
}

async function registerNow(): Promise<boolean> {
  if ((await registerReadex()) > 0) return true;
  return registerLegacy();
}

async function registerLegacy(): Promise<boolean> {
  const src = path.join(process.cwd(), "node_modules", "@ibm", "plex-sans-arabic", "fonts", "complete", "woff");
  const dir = path.join(tmpdir(), "silah-pass-fonts");
  await mkdir(dir, { recursive: true });
  let n = 0;
  for (const wgt of WEIGHTS) {
    try {
      const ttf = path.join(dir, `IBMPlexSansArabic-${wgt}.ttf`);
      const have = await stat(ttf).then((s) => s.size > 1000).catch(() => false);
      if (!have) {
        // write + rename: another process starting at the same time never sees a half-written file
        const tmp = `${ttf}.${process.pid}.tmp`;
        await writeFile(tmp, woffToSfnt(await readFile(path.join(src, `IBMPlexSansArabic-${wgt}.woff`))));
        await rename(tmp, ttf).catch(() => unlink(tmp).catch(() => null));
      }
      // rendering one glyph with `fontfile` adds the file to fontconfig for the whole process
      await sharp({ text: { text: "ص", font: `${LEGACY_FAMILY} ${wgt} 12`, fontfile: ttf } }).png().toBuffer();
      n++;
    } catch (e) {
      console.warn(`[wallet:fonts] ${LEGACY_FAMILY} ${wgt} not registered:`, e instanceof Error ? e.message : e);
    }
  }
  return n > 0;
}

/** Register the bundled font once per process (awaited before the first text render). */
export function ensurePassFonts(): Promise<boolean> {
  return (g.__silahPassFonts ??= registerNow().catch(() => false));
}
