"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import type { FieldDef, Rule } from "@/lib/segments";
import { deleteSavedFilter } from "@/app/dashboard/customers/actions";
import { FilterDrawer, describeRule } from "./FilterDrawer";
import { inkOf } from "@/components/ui/color";
import { ACTION_FAILED, attempt } from "@/components/ui/States";
import { useConfirm } from "@/components/ui/Dialog";

type PillV = { id: string; group: string; label: string; color: string; count: number };
type SavedV = { id: string; name: string; kind: "filter" | "segment"; count: number };

export function listHref(params: Record<string, string>, patch: Record<string, string | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) p.set(k, v);
  p.delete("page");
  const s = p.toString();
  return `/dashboard/customers${s ? `?${s}` : ""}`;
}

const CHIPS: { id: string; label: string; icon: string }[] = [
  { id: "filter", label: "فلاتري", icon: "search" },
  { id: "segment", label: "شرائحي", icon: "users" },
  { id: "health", label: "الصحة", icon: "heart" },
  { id: "loyalty", label: "الولاء", icon: "crown" },
  { id: "rfm", label: "RFM", icon: "bolt" },
  { id: "comm", label: "التواصل", icon: "chat" },
];

export function FilterBar({
  params,
  pills,
  saved,
  fields,
  drawerRules,
  matched,
  total,
}: {
  params: Record<string, string>;
  pills: PillV[];
  saved: SavedV[];
  fields: FieldDef[];
  drawerRules: Rule[];
  matched: number;
  total: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const activePill = pills.find((p) => p.id === params.pill);
  const activeSaved = saved.find((s) => s.id === params.saved);
  const [open, setOpen] = useState<string | null>(activePill?.group ?? activeSaved?.kind ?? null);
  const [drawer, setDrawer] = useState(false);
  const [confirm, confirmNode] = useConfirm();
  const go = (patch: Record<string, string | null>) => start(() => router.push(listHref(params, patch)));

  const items =
    open === "filter" || open === "segment"
      ? saved.filter((s) => s.kind === open).map((s) => ({ id: s.id, label: s.name, color: open === "segment" ? "#0D9488" : "#0E3B43", count: s.count, saved: true }))
      : pills.filter((p) => p.group === open).map((p) => ({ ...p, saved: false }));
  const anyFilter = !!(activePill || activeSaved || drawerRules.length || params.q);

  // grey filled chips inside the white strip, like the reference's filter bar (round 5)
  const GREY = "border-transparent bg-(--hc-chip) text-ink hover:bg-[#D9E0EA]";
  return (
    <div className="box my-3.5" data-testid="filter-bar">
      {confirmNode}
      <div className="flex flex-wrap items-center gap-2">
        {CHIPS.map((c) => {
          const hasActive = (activePill && activePill.group === c.id) || (activeSaved && activeSaved.kind === c.id);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setOpen(open === c.id ? null : c.id)}
              className={`chip ${open === c.id ? "chip-on" : `${GREY} ${hasActive ? "!border-navy text-navy" : ""}`}`}
              aria-expanded={open === c.id}
            >
              <Icon name={c.icon} size={14} />
              {c.label}
              {hasActive && <span className="h-1.5 w-1.5 rounded-full bg-amber" aria-hidden="true" />}
              {hasActive && <span className="sr-only">(مرشّحات نشطة)</span>}
            </button>
          );
        })}
        <button type="button" onClick={() => setDrawer(true)} className={`chip ${GREY} ${drawerRules.length ? "!border-navy text-navy" : ""}`} title="فلاتر متقدمة" aria-label="فلاتر متقدمة">
          <Icon name="plus" size={14} />
          {drawerRules.length > 0 && <b>{drawerRules.length}</b>}
        </button>
        <Link href="/dashboard/settings/rfm" className="grid h-11 w-11 place-items-center rounded-lg text-mut hover:bg-canvas md:h-8 md:w-8" title="إعدادات شرائح RFM" aria-label="إعدادات شرائح RFM">
          <Icon name="gear" size={16} />
        </Link>
        {pending && <span className="text-xs text-mut" role="status">جاري التحديث…</span>}
      </div>

      {open && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3" data-testid="pills">
          {items.length === 0 && (
            <span className="text-xs text-mut">
              {open === "filter" ? "لا توجد فلاتر محفوظة. افتح (+) واحفظ مجموعة شروط كفلتر." : "لا توجد شرائح محفوظة. افتح (+) واحفظ مجموعة شروط كشريحة."}
            </span>
          )}
          {items.map((it) => {
            const on = it.saved ? params.saved === it.id : params.pill === it.id;
            return (
              <span key={it.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => go(it.saved ? { saved: on ? null : it.id } : { pill: on ? null : it.id })}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition md:min-h-8"
                  style={on ? { background: inkOf(it.color, 4.8), borderColor: inkOf(it.color, 4.8), color: "#fff" } : { background: `${it.color}14`, borderColor: `${it.color}40`, color: inkOf(it.color) }}
                  aria-pressed={on}
                >
                  {it.label}
                  <span className="en rounded-full px-1.5 text-[10px]" style={on ? { background: "rgba(255,255,255,.25)" } : { background: `${it.color}22` }}>{it.count}</span>
                </button>
                {it.saved && (
                  <button
                    type="button"
                    title="حذف"
                    aria-label={`حذف ${it.label}`}
                    className="ms-0.5 grid h-11 w-11 place-items-center rounded-full text-mut hover:bg-bad-soft hover:text-bad md:h-7 md:w-7"
                    onClick={async () => {
                      if (!(await confirm({ title: "حذف المحفوظ", body: `سيُحذف «${it.label}» المحفوظ. لا يتأثر أي عميل.`, confirmLabel: "حذف", tone: "danger" }))) return;
                      start(async () => {
                        if ((await attempt(deleteSavedFilter(it.id))) === null) return alert(ACTION_FAILED);
                        router.push(listHref(params, on ? { saved: null } : {}));
                        router.refresh();
                      });
                    }}
                  >
                    <Icon name="x" size={12} />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {anyFilter && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs" data-testid="active-filters">
          <span className="text-mut" role="status">
            النتائج: <b className="text-navy">{matched}</b> من {total}
          </span>
          {activePill && <ActiveTag label={activePill.label} onX={() => go({ pill: null })} />}
          {activeSaved && <ActiveTag label={`${activeSaved.kind === "segment" ? "شريحة" : "فلتر"}: ${activeSaved.name}`} onX={() => go({ saved: null })} />}
          {drawerRules.map((r, i) => (
            <ActiveTag key={i} label={describeRule(r, fields)} title={r.field === "utmSource" && r.value ? `القيمة الأصلية: ${r.value}` : undefined} onX={() => go({ rules: drawerRules.length > 1 ? JSON.stringify(drawerRules.filter((_, j) => j !== i)) : null })} />
          ))}
          {params.q && <ActiveTag label={`بحث: ${params.q}`} onX={() => go({ q: null })} />}
          <button type="button" className="min-h-11 px-1 text-info underline md:min-h-0" onClick={() => start(() => router.push("/dashboard/customers"))}>مسح الكل</button>
        </div>
      )}

      <FilterDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        fields={fields}
        initial={drawerRules}
        onApply={(rules) => {
          setDrawer(false);
          go({ rules: rules.length ? JSON.stringify(rules) : null });
        }}
        onSaved={(id, kind) => {
          setDrawer(false);
          setOpen(kind);
          start(() => {
            router.push(listHref(params, { saved: id, rules: null }));
            router.refresh();
          });
        }}
      />
    </div>
  );
}

function ActiveTag({ label, onX, title }: { label: string; onX: () => void; title?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-canvas py-1 ps-2.5 pe-1 text-ink">
      <span className="min-w-0 break-words" dir="auto" title={title}>{label}</span>
      <button type="button" onClick={onX} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-mut hover:bg-white hover:text-bad max-md:h-11 max-md:w-11 md:h-6 md:w-6" aria-label={`إزالة ${label}`}>
        <Icon name="x" size={11} />
      </button>
    </span>
  );
}
