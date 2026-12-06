"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";

/** Preview + download (SVG, or PNG rendered through a canvas) of one marketing-kit asset. */
export function KitAsset({ title, hint, svg, png, file, w, h }: { title: string; hint: string; svg?: string; png?: string; file: string; w: number; h: number }) {
  const [err, setErr] = useState("");
  const svgUrl = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : "";
  const src = png || svgUrl;
  async function toPng() {
    setErr("");
    try {
      const img = new Image();
      img.src = svgUrl;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.drawImage(img, 0, 0, w, h);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `${file}.png`;
      a.click();
    } catch {
      setErr("تعذّر التحويل إلى PNG — نزّل نسخة SVG.");
    }
  }
  return (
    <div className="box flex flex-col gap-3">
      <div className="flex h-[260px] items-center justify-center overflow-hidden rounded-lg bg-canvas p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={title} className="h-full w-full object-contain drop-shadow" />
      </div>
      <div>
        <b className="text-navy">{title}</b>
        <p className="sub mt-0">
          <span className="en">{w}×{h}</span> · {hint}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        {png && (
          <a href={png} download={`${file}.png`} className="btn">
            <Icon name="download" size={14} /> PNG
          </a>
        )}
        {svg && (
          <>
            <button type="button" onClick={toPng} className="btn">
              <Icon name="download" size={14} /> PNG
            </button>
            <a href={svgUrl} download={`${file}.svg`} className="btn btn-gh">
              <Icon name="download" size={14} /> SVG
            </a>
          </>
        )}
      </div>
      {err && <p className="text-xs text-bad">{err}</p>}
    </div>
  );
}
