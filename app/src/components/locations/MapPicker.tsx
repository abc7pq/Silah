"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { looksLikeMapsLink } from "@/lib/mapsLink";
import { resolveMapsLink } from "@/app/dashboard/locations/mapsLinkAction";

/** Client-only Leaflet map (Leaflet touches `window` on import). */
export const MapPicker = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => <div className="grid h-[260px] animate-pulse place-items-center rounded-xl border border-line bg-canvas text-xs text-mut">جاري تحميل الخريطة…</div>,
});

export type GeoHit = { label: string; lat: number; lng: number };

/** Geocode through our own server (`/api/geocode`, round 40: a named app with a cache and a rate limit instead of the
 *  browser calling OpenStreetMap itself) — only on an explicit search. Saudi Arabia first; the world only when nothing
 *  matches there (a merchant abroad, or a spelling OSM only knows elsewhere). */
export async function geocode(q: string): Promise<GeoHit[]> {
  // a network failure throws the generic marker, never the browser's English «Failed to fetch» (review R40-CLI-1)
  const r = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } }).catch(() => {
    throw new Error("geocode");
  });
  const j = (await r.json().catch(() => ({}))) as { hits?: GeoHit[]; error?: string };
  if (!r.ok) throw new Error(j.error || "geocode");
  return j.hits ?? [];
}

/** Search box + result list. Searches only when the user presses Enter or the button; a pasted Google Maps link is
 *  read at once (the exact pin from the link, see lib/mapsLink.ts). */
export function AddressSearch({
  value,
  onChange,
  onPick,
  placeholder = "ابحث عن عنوان أو الصق رابط الموقع",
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
  const [note, setNote] = useState("");
  // the label of the last place that was set (from a link or a result): «بحث» on it again must not search that name
  // (2026-12-14: a pasted link set the pin, then «بحث» searched the place name and showed «لم نجد نتائج»)
  const [picked, setPicked] = useState("");
  async function fromLink(text: string) {
    setBusy(true);
    setErr("");
    setNote("");
    setHits(null);
    try {
      const r = await resolveMapsLink(text);
      if (r.ok) {
        const { lat, lng, name: place } = r.pin;
        const label = place || `${lat}, ${lng}`;
        onPick({ label, lat, lng });
        setPicked(label);
        setNote("تم تحديد الموقع من الرابط. تأكد من العلامة على الخريطة.");
      } else if (r.name) {
        // the link names the place but carries no coordinates: search that name and let the merchant pick
        onChange(r.name);
        const h = await geocode(r.name);
        setHits(h);
        setErr(h.length ? "هذا الرابط لا يحمل الإحداثيات. اختر المكان من النتائج ثم تأكد من العلامة." : "هذا الرابط لا يحمل الإحداثيات. حدد الموقع على الخريطة.");
      } else setErr(r.error);
    } catch {
      setErr("تعذّر قراءة الرابط. حدد الموقع على الخريطة يدويًا.");
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    const q = value.trim();
    if (looksLikeMapsLink(q)) return fromLink(q);
    if (picked && q === picked.trim()) {
      setErr("");
      setHits(null);
      return setNote("الموقع محدد على الخريطة. اسحب العلامة إن احتجت ضبطه.");
    }
    if (q.length < 3) return setErr("اكتب 3 أحرف على الأقل ثم اضغط بحث.");
    setBusy(true);
    setErr("");
    setNote("");
    try {
      const h = await geocode(q);
      setHits(h);
      if (!h.length) setErr("لم نجد نتائج. جرّب اسمًا أدق، أو الصق رابط المكان من خرائط Google أو Apple، أو حدد الموقع على الخريطة.");
    } catch (e) {
      // the server's own sentence when it has one (too many searches, the search service down), else the generic one
      const msg = e instanceof Error && e.message && e.message !== "geocode" ? e.message : "تعذّر الاتصال بخدمة البحث. حدد الموقع على الخريطة يدويًا.";
      setErr(msg);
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
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (looksLikeMapsLink(t)) {
              e.preventDefault();
              onChange(t.trim());
              fromLink(t);
            }
          }}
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
      {err ? (
        <p className="mt-1 text-xs text-bad">{err}</p>
      ) : note ? (
        <p className="mt-1 text-xs text-ok">{note}</p>
      ) : (
        <p className="mt-1 text-xs text-mut">من خرائط Google أو خرائط Apple: افتح المكان ← مشاركة ← نسخ الرابط، ثم الصقه هنا. وتقبل الإحداثيات أيضًا.</p>
      )}
      {hits && hits.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-[600] mt-1 max-h-56 overflow-y-auto rounded-xl border border-line bg-white text-sm shadow-xl" role="listbox">
          {hits.map((h) => (
            <li key={`${h.lat},${h.lng}`}>
              <button
                type="button"
                onClick={() => {
                  onPick(h);
                  setPicked(h.label);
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
