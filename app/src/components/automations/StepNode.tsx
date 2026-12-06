"use client";
import { createContext, memo, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Icon } from "@/components/Icon";
import { AIcon, TONE } from "./icons";
import { defOf, summarize, type Branch, type Cfg, type StepKind } from "./model";
import { TAP, useDialog } from "./ui";

export type StepData = { kind: StepKind; type: string; enabled: boolean; config: Cfg };
export type StepNodeT = Node<StepData, "step">;

export type EditorApi = {
  issues: Record<string, string[]>;
  cards: { id: string; name: string }[];
  outgoing: Record<string, string[]>; // handle keys with an outgoing edge: "out" | "yes" | "no"
  /** tap-to-connect in progress (from this step / side) */
  linking: { source: string; branch?: Branch } | null;
  onToggle: (id: string) => void;
  onLink: (id: string, branch?: Branch) => void;
  onEdit: (id: string) => void;
  onAddAfter: (id: string, branch?: Branch) => void;
  onDelete: (id: string) => void;
};
export const EditorCtx = createContext<EditorApi | null>(null);

/** Node actions menu (no hover / right-click needed): edit, add after, connect by tap, delete. Arrow keys move, Escape closes. */
function NodeMenu({ id, isCond, onClose, anchor }: { id: string; isCond: boolean; onClose: () => void; anchor: DOMRect }) {
  const api = useContext(EditorCtx)!;
  const ref = useDialog<HTMLDivElement>(onClose, { initial: "[role=menuitem]" });
  // the menu is portaled, but React still bubbles its events to the node (React Flow would select / drag it): stop them here
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const outside = (e: React.PointerEvent) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); };
  const item = (label: string, icon: string, fn: () => void, danger = false) => (
    <button role="menuitem" className={`flex w-full items-center gap-2 px-3 py-2 text-start text-[13px] hover:bg-canvas focus:bg-canvas focus:outline-none max-md:min-h-11 pointer-coarse:min-h-11 ${danger ? "text-bad" : "text-ink"}`} onClick={() => { onClose(); fn(); }}>
      <Icon name={icon} size={15} />
      {label}
    </button>
  );
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };
  const top = Math.min(anchor.bottom + 4, window.innerHeight - (isCond ? 260 : 220));
  return createPortal(
    <div className="fixed inset-0 z-[90]" onPointerDown={outside} onWheel={onClose} onClick={stop} onMouseDown={stop} onTouchStart={stop} onDoubleClick={stop} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.stopPropagation()}>
      <div ref={ref} tabIndex={-1} role="menu" aria-label="خيارات الخطوة" dir="rtl" onKeyDown={onKey} className="fixed w-52 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-xl outline-none" style={{ top: Math.max(8, top), left: Math.max(8, Math.min(anchor.right - 208, window.innerWidth - 216)) }}>
        {item("تعديل", "edit", () => api.onEdit(id))}
        {item("إضافة خطوة بعدها", "plus", () => api.onAddAfter(id))}
        {isCond ? (
          <>
            {item("ربط مسار «نعم» بخطوة…", "share", () => api.onLink(id, "yes"))}
            {item("ربط مسار «لا» بخطوة…", "share", () => api.onLink(id, "no"))}
          </>
        ) : (
          item("ربط بخطوة موجودة…", "share", () => api.onLink(id))
        )}
        {item("حذف", "trash", () => api.onDelete(id), true)}
      </div>
    </div>,
    document.body,
  );
}

function PlusBtn({ onClick, label, style }: { onClick: () => void; label: string; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`nodrag nopan absolute -bottom-12 grid h-7 w-7 -translate-x-1/2 place-items-center rounded-full border border-dashed border-slate-400 bg-white text-mut shadow-sm transition hover:border-navy hover:bg-navy hover:text-white max-md:-bottom-14 pointer-coarse:-bottom-14 ${TAP}`}
      style={style}
    >
      <Icon name="plus" size={14} />
    </button>
  );
}

/** Handles: small dots with a ≥44 px invisible hit area on phones / touch screens (tap source, then tap target, to connect). */
const HANDLE = (bg: string) =>
  `!h-2.5 !w-2.5 !border-2 !border-white ${bg} max-md:!h-4 max-md:!w-4 pointer-coarse:!h-4 pointer-coarse:!w-4 max-md:after:absolute max-md:after:-inset-[14px] max-md:after:content-[''] pointer-coarse:after:absolute pointer-coarse:after:-inset-[14px] pointer-coarse:after:content-['']`;

function StepNodeView({ id, data, selected }: NodeProps<StepNodeT>) {
  const api = useContext(EditorCtx)!;
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const def = defOf(data);
  const issues = api.issues[id] ?? [];
  const isCond = data.type === "condition";
  const outs = api.outgoing[id] ?? [];
  const tone = data.kind === "trigger" ? TONE.amber : TONE[def?.tone ?? "slate"];
  const link = api.linking;
  const isSource = link?.source === id;
  const canTarget = !!link && !isSource && data.kind === "action";
  return (
    <div
      dir="rtl"
      className={`relative w-[264px] rounded-2xl border bg-white px-3.5 pb-3 pt-6 shadow-sm transition ${isSource ? "border-amber ring-4 ring-amber/30" : canTarget ? "cursor-pointer border-dashed border-navy ring-2 ring-navy/20" : selected ? "border-navy ring-2 ring-navy/15" : issues.length ? "border-amber" : "border-line"} ${data.enabled ? "" : "opacity-60"}`}
      data-testid={`node-${data.type}`}
    >
      {data.kind === "action" && <Handle type="target" position={Position.Top} className={HANDLE("!bg-slate-400")} />}
      <span className={`absolute -top-5 left-1/2 grid h-10 w-10 -translate-x-1/2 place-items-center rounded-full border-4 border-canvas ${tone}`}>
        <AIcon name={def?.icon ?? "bolt"} size={17} />
      </span>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-semibold text-mut">{data.kind === "trigger" ? "محفز" : isCond ? "شرط" : "خطوة"}</div>
          <div className="truncate text-[13.5px] font-bold text-navy">{def?.label ?? data.type}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={data.enabled}
          aria-label={`تفعيل «${def?.label ?? data.type}»`}
          title={data.enabled ? "مفعّلة — اضغط للتعطيل" : "معطّلة — اضغط للتفعيل"}
          className={`nodrag grid place-items-center rounded-lg ${TAP}`}
          onClick={(e) => { e.stopPropagation(); api.onToggle(id); }}
        >
          <span className={`tg ${data.enabled ? "on" : ""}`} />
        </button>
        {outs.length > 0 && !isCond && (
          <button
            type="button"
            aria-label={`إضافة خطوة بعد «${def?.label ?? data.type}»`}
            title="إضافة خطوة بعدها"
            className={`nodrag grid h-7 w-7 place-items-center rounded-lg text-mut hover:bg-canvas hover:text-navy ${TAP}`}
            onClick={(e) => { e.stopPropagation(); api.onAddAfter(id); }}
            data-testid="node-add"
          >
            <Icon name="plus" size={16} />
          </button>
        )}
        <button
          type="button"
          aria-label={`خيارات «${def?.label ?? data.type}»`}
          aria-haspopup="menu"
          aria-expanded={!!menu}
          className={`nodrag grid h-7 w-7 place-items-center rounded-lg text-mut hover:bg-canvas ${TAP}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); setMenu(menu ? null : (e.currentTarget as HTMLElement).getBoundingClientRect()); }}
          data-testid="node-menu"
        >
          <Icon name="dots" size={16} strokeWidth={2.4} />
        </button>
      </div>
      <p className="mt-1 truncate text-xs text-mut" title={summarize({ id, position: { x: 0, y: 0 }, ...data }, { cards: api.cards })}>
        {summarize({ id, position: { x: 0, y: 0 }, ...data }, { cards: api.cards })}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {issues.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-800" title={issues.join("\n")}>
            <AIcon name="warn" size={12} strokeWidth={2} />
            حقول مطلوبة
          </span>
        )}
        {!data.enabled && <span className="bd bd-gr">معطّلة</span>}
      </div>

      {isCond ? (
        <>
          <Handle type="source" id="yes" position={Position.Bottom} style={{ left: "30%" }} className={HANDLE("!bg-ok")} title="مسار «نعم»" />
          <Handle type="source" id="no" position={Position.Bottom} style={{ left: "70%" }} className={HANDLE("!bg-bad")} title="مسار «لا»" />
          <span className="pointer-events-none absolute -bottom-5 text-[10.5px] font-bold text-ok" style={{ left: "30%", transform: "translateX(-50%)" }}>نعم</span>
          <span className="pointer-events-none absolute -bottom-5 text-[10.5px] font-bold text-bad" style={{ left: "70%", transform: "translateX(-50%)" }}>لا</span>
          {!outs.includes("yes") && <PlusBtn label="إضافة خطوة في مسار «نعم»" onClick={() => api.onAddAfter(id, "yes")} style={{ left: "30%" }} />}
          {!outs.includes("no") && <PlusBtn label="إضافة خطوة في مسار «لا»" onClick={() => api.onAddAfter(id, "no")} style={{ left: "70%" }} />}
        </>
      ) : (
        <>
          <Handle type="source" position={Position.Bottom} className={HANDLE("!bg-navy")} />
          {!outs.includes("out") && <PlusBtn label="إضافة خطوة بعدها" onClick={() => api.onAddAfter(id)} style={{ left: "50%" }} />}
        </>
      )}
      {menu && <NodeMenu id={id} isCond={isCond} anchor={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

export const StepNode = memo(StepNodeView);
