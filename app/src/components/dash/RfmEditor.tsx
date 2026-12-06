"use client";
import { useState } from "react";
import type { RfmSeg } from "@/lib/rfm";
import { NumberInput } from "@/components/ui/NumberInput";

export function RfmEditor({ initial, action }: { initial: RfmSeg[]; action: (fd: FormData) => Promise<void> }) {
  const [segs, setSegs] = useState(initial);
  const set = (i: number, k: keyof RfmSeg, v: number) => setSegs(segs.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  return (
    <form action={action}>
      <input type="hidden" name="section" value="rfm" />
      <input type="hidden" name="back" value="/dashboard/settings/rfm" />
      <input type="hidden" name="segs" value={JSON.stringify(segs)} />
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {segs.map((s, i) => (
          <div key={s.name} className="box">
            <h2 className="h2">RFM - {s.name}</h2>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {([["fFrom", "التكرار من"], ["fTo", "التكرار إلى"], ["rFrom", "الحداثة من"], ["rTo", "الحداثة إلى"]] as const).map(([k, l]) => (
                <div key={k}>
                  <label className="lb mt-1" htmlFor={`rfm-${i}-${k}`}>{l}</label>
                  <NumberInput id={`rfm-${i}-${k}`} min={0} value={s[k]} onChange={(e) => set(i, k, Number(e.target.value))} className="inp" />
                </div>
              ))}
            </div>
            <button className="btn btn-gh mt-3 w-full" aria-label={`حفظ شريحة ${s.name}`}>حفظ</button>
          </div>
        ))}
      </div>
      <button className="btn mt-3.5">حفظ كل الشرائح</button>
    </form>
  );
}
