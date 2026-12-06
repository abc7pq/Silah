"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Icon } from "@/components/Icon";

/** Client-only Leaflet map (Leaflet touches `window` on import). */
export const MapPicker = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => <div className="grid h-[260px] animate-pulse place-items-center rounded-xl border border-line bg-canvas text-xs text-mut">جاري تحميل الخريطة…</div>,
});

export type GeoHit = { label: string; lat: number; lng: number };

/** Geocode via OpenStreetMap Nominatim — only called on an explicit user search. */
export async function geocode(q: string): Promise<GeoHit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=ar&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("geocode");
  const rows = (await r.json()) as { display_name: string; lat: string; lon: string }[];
  return rows
    .map((x) => ({ label: x.display_name, lat: +Number(x.lat).toFixed(6), lng: +Number(x.lon).toFixed(6) }))
    .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
}

/** Search box + result list. Searches only when the user presses Enter or the button. */
export function AddressSearch({
  value,
  onChange,
  onPick,
  placeholder = "ابحث عن عنوان أو اسم مكان",
  name,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (hit: GeoHit) => void;
  placeholder?: string;
  name?: string;
}) {
  const [hits, setHits] = useState<GeoHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function run() {
    const q = value.trim();
    if (q.length < 3) return setErr("اكتب 3 أحرف على الأقل ثم اضغط بحث.");
    setBusy(true);
    setErr("");
    try {
      const h = await geocode(q);
      setHits(h);
      if (!h.length) setErr("لم نجد نتائج. جرّب اسمًا أدق أو حدد الموقع على الخريطة.");
    } catch {
      setErr("تعذّر الاتصال بخدمة البحث. حدد الموقع على الخريطة يدويًا.");
      setHits(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="relative">
      <div className="flex gap-2">
        <input
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              run();
            }
          }}
          placeholder={placeholder}
          aria-label="البحث عن عنوان"
          className="inp"
          autoComplete="off"
        />
        <button type="button" onClick={run} disabled={busy} className="btn btn-gh shrink-0 px-3" aria-label="بحث">
          <Icon name="search" size={16} />
          <span className="hidden sm:inline">{busy ? "جاري البحث…" : "بحث"}</span>
        </button>
      </div>
      {err && <p className="mt-1 text-xs text-bad">{err}</p>}
      {hits && hits.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-[600] mt-1 max-h-56 overflow-y-auto rounded-xl border border-line bg-white text-sm shadow-xl" role="listbox">
          {hits.map((h) => (
            <li key={`${h.lat},${h.lng}`}>
              <button
                type="button"
                onClick={() => {
                  onPick(h);
                  setHits(null);
                }}
                className="flex w-full items-start gap-2 border-b border-line px-3 py-2 text-start last:border-0 hover:bg-canvas"
              >
                <span className="mt-0.5 text-mut"><Icon name="pin" size={14} /></span>
                <span className="line-clamp-2">{h.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
