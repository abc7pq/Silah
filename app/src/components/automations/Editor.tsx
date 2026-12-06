"use client";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MarkerType,
  useNodesState, useEdgesState, useReactFlow, type Edge, type Connection, type NodeTypes,
} from "@xyflow/react";
import { Icon } from "@/components/Icon";
import { AIcon } from "./icons";
import { EditorCtx, StepNode, type EditorApi, type StepNodeT } from "./StepNode";
import { CatalogDrawer, StepPanel } from "./Panels";
import { AUTOMATION_LOCK, RunDialog, RunSteps, TAP, relTime, untilTime, useDialog, useToast, type CustomerOpt, type RunView } from "./ui";
import { DEV_TOOLS } from "@/components/ui/devTools";
import { fixTanween } from "@/lib/cardModel";
import { schedulerTick, tickSummary } from "@/components/messages/FastForward";
import { PlanLock } from "@/components/dash/PlanLock";
import { COL_W, ROW_H, autoLayout, defOf, makeStep, newId, validateGraph, type Branch, type Cfg, type Graph, type Link as GLink } from "./model";

const nodeTypes = { step: StepNode } as unknown as NodeTypes;

const EDGE_COLOR: Record<string, string> = { yes: "#16A34A", no: "#DC2626", out: "#94A3B8" };
function edgeOf(l: GLink): Edge {
  const c = EDGE_COLOR[l.branch ?? "out"];
  return { id: l.id, source: l.source, target: l.target, sourceHandle: l.branch ?? null, type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed, color: c, width: 16, height: 16 }, style: { stroke: c, strokeWidth: 1.6 } };
}
function toNodes(g: Graph, prev?: Map<string, StepNodeT>): StepNodeT[] {
  return g.nodes.map((s) => {
    const p = prev?.get(s.id);
    return { id: s.id, type: "step", position: s.position, data: { kind: s.kind, type: s.type, enabled: s.enabled, config: s.config }, ...(p?.measured ? { measured: p.measured } : {}) };
  });
}
function serialize(nodes: StepNodeT[], edges: Edge[]): Graph {
  return {
    nodes: nodes.map((n) => ({ id: n.id, kind: n.data.kind, type: n.data.type, enabled: n.data.enabled, config: n.data.config, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) } })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, ...(e.sourceHandle === "yes" || e.sourceHandle === "no" ? { branch: e.sourceHandle as Branch } : {}) })),
  };
}

export type EditorProps = {
  id: string;
  name: string;
  enabled: boolean;
  graph: Graph;
  cards: { id: string; name: string; type: string }[];
  customers: CustomerOpt[];
  segments: string[];
  webhookUrl: string;
  /** open the run log on load (link from the automations list «في الانتظار» marker) */
  openLog?: boolean;
  /** the plan lacks custom_push: view only — changes are not saved and the automation can only be switched off */
  locked?: boolean;
};

/** React Flow strings in Arabic (screen readers). */
const ARIA_AR = {
  "node.a11yDescription.default": "اضغط Enter أو المسافة لتحديد الخطوة، وDelete لحذفها، وEscape للإلغاء.",
  "node.a11yDescription.keyboardDisabled": "اضغط Enter أو المسافة لتحديد الخطوة، ثم الأسهم لتحريكها، وDelete لحذفها، وEscape للإلغاء.",
  "node.a11yDescription.ariaLiveMessage": ({ direction, x, y }: { direction: string; x: number; y: number }) => `نُقلت الخطوة (${direction}). الموضع الجديد: ${x}، ${y}`,
  "edge.a11yDescription.default": "اضغط Enter أو المسافة لتحديد الرابط، ثم Delete لحذفه أو Escape للإلغاء.",
  "controls.ariaLabel": "أدوات التكبير",
  "controls.zoomIn.ariaLabel": "تكبير",
  "controls.zoomOut.ariaLabel": "تصغير",
  "controls.fitView.ariaLabel": "عرض المسار كاملا",
  "controls.interactive.ariaLabel": "قفل التحريك",
  "minimap.ariaLabel": "خريطة مصغرة",
  "handle.ariaLabel": "نقطة ربط",
};

/** Bigger React Flow controls on phones / touch screens (React Flow's own CSS is unlayered, so this is too). */
const FLOW_CSS = `
@media (pointer: coarse), (max-width: 767px) {
  .silah-flow .react-flow__controls-button { width: 44px; height: 44px; padding: 10px; }
  .silah-flow .react-flow__controls-button svg { max-width: 16px; max-height: 16px; }
}`;

const isPhone = () => typeof window !== "undefined" && (window.innerWidth < 768 || !!window.matchMedia?.("(pointer: coarse)").matches);

export function AutomationEditor(props: EditorProps) {
  return (
    <ReactFlowProvider>
      <EditorInner {...props} />
    </ReactFlowProvider>
  );
}

type Drawer = null | { kind: "trigger" } | { kind: "action"; after?: string; branch?: Branch };

function EditorInner({ id, name: initialName, enabled: initialEnabled, graph: initialGraph, cards, customers, segments, webhookUrl, openLog, locked = false }: EditorProps) {
  const router = useRouter();
  const rf = useReactFlow();
  const { toast, toastNode } = useToast();
  const [nodes, setNodes, onNodesChange] = useNodesState<StepNodeT>(toNodes(initialGraph));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialGraph.edges.map(edgeOf));
  const [name, setName] = useState(initialName);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [showLog, setShowLog] = useState(!!openLog);
  /** tap-to-connect: the step (and its Yes/No side) waiting for the user to tap the target step */
  const [linking, setLinking] = useState<{ source: string; branch?: Branch } | null>(null);
  const [coarse] = useState(isPhone);
  const [runOpen, setRunOpen] = useState(false);
  const [runsVersion, setRunsVersion] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  /** lengths of the undo / redo stacks (the stacks live in refs; this mirrors them for rendering) */
  const [histLen, setHistLen] = useState({ past: 0, future: 0 });

  // long flows: open on the top of the flow at a readable zoom instead of fitting everything
  // phones: 100% zoom on the first steps, so node controls keep their 44 px touch size
  const [initialFit] = useState(() => {
    const top = [...initialGraph.nodes].sort((a, b) => a.position.y - b.position.y).slice(0, 5).map((n) => ({ id: n.id }));
    if (isPhone() && initialGraph.nodes.length) return { nodes: top.slice(0, 2), padding: 0.1, minZoom: 1, maxZoom: 1 };
    return initialGraph.nodes.length > 6 ? { nodes: top.slice(0, 3), padding: 0.15, minZoom: 0.9, maxZoom: 1 } : { padding: 0.25, minZoom: 0.6, maxZoom: 1 };
  });

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  useLayoutEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
  });

  /* ---------- layout height ---------- */
  const wrapRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const f = () => wrapRef.current && setHeight(Math.max(420, window.innerHeight - wrapRef.current.getBoundingClientRect().top - window.scrollY));
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);

  /* ---------- history (in-memory undo/redo) ---------- */
  const past = useRef<Graph[]>([]);
  const future = useRef<Graph[]>([]);
  const lastKey = useRef<{ k: string; t: number } | null>(null);
  const record = useCallback((coalesce?: string) => {
    const now = Date.now();
    if (coalesce && lastKey.current?.k === coalesce && now - lastKey.current.t < 1200) { lastKey.current.t = now; return; }
    past.current.push(serialize(nodesRef.current, edgesRef.current));
    if (past.current.length > 80) past.current.shift();
    future.current = [];
    lastKey.current = coalesce ? { k: coalesce, t: now } : null;
    setHistLen({ past: past.current.length, future: future.current.length });
  }, []);
  const apply = useCallback((g: Graph) => {
    setNodes((prev) => toNodes(g, new Map(prev.map((n) => [n.id, n]))).map((n) => ({ ...n, selected: prev.find((p) => p.id === n.id)?.selected })));
    setEdges(g.edges.map(edgeOf));
  }, [setNodes, setEdges]);
  const undo = useCallback(() => {
    const g = past.current.pop();
    if (!g) return;
    future.current.push(serialize(nodesRef.current, edgesRef.current));
    lastKey.current = null;
    apply(g);
    setHistLen({ past: past.current.length, future: future.current.length });
  }, [apply]);
  const redo = useCallback(() => {
    const g = future.current.pop();
    if (!g) return;
    past.current.push(serialize(nodesRef.current, edgesRef.current));
    lastKey.current = null;
    apply(g);
    setHistLen({ past: past.current.length, future: future.current.length });
  }, [apply]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
    };
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [undo, redo]);

  /* ---------- derived ---------- */
  const graphKey = useMemo(() => JSON.stringify(serialize(nodes, edges)), [nodes, edges]);
  const validation = useMemo(() => validateGraph(JSON.parse(graphKey) as Graph), [graphKey]);
  const outgoing = useMemo(() => {
    const m: Record<string, string[]> = {};
    const kinds = new Map(nodes.map((n) => [n.id, n.data.type]));
    for (const e of edges) {
      const h = e.sourceHandle ?? (kinds.get(e.source) === "condition" ? "yes" : "out");
      (m[e.source] ??= []).push(h);
    }
    return m;
  }, [nodes, edges]);

  /* ---------- autosave ---------- */
  const payloadKey = JSON.stringify([name, enabled, graphKey]);
  const latest = useRef({ payloadKey, name, enabled, graphKey });
  useLayoutEffect(() => {
    latest.current = { payloadKey, name, enabled, graphKey };
  });
  const savedKey = useRef(payloadKey);
  const saving = useRef<Promise<void> | null>(null);
  const save = useCallback(async () => {
    if (saving.current) await saving.current;
    const cur = latest.current;
    if (cur.payloadKey === savedKey.current) { setSaveState("saved"); return; }
    setSaveState("saving");
    const p = (async () => {
      try {
        // plan-locked: only «switch off» is sent (the server refuses edits and switching on)
        const body = locked ? { enabled: false } : { name: cur.name, enabled: cur.enabled, graph: JSON.parse(cur.graphKey) };
        if (locked && cur.enabled) throw new Error("locked");
        const r = await fetch(`/api/automations/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: fixTanween(JSON.stringify(body)) });
        if (!r.ok) throw new Error();
        savedKey.current = cur.payloadKey;
        setSaveState(latest.current.payloadKey === cur.payloadKey ? "saved" : "dirty");
      } catch {
        setSaveState("error");
      }
    })();
    saving.current = p;
    await p;
    saving.current = null;
  }, [id, locked]);
  useEffect(() => {
    if (payloadKey === savedKey.current) return;
    setSaveState("dirty");
    const t = setTimeout(() => void save(), 900);
    return () => clearTimeout(t);
  }, [payloadKey, save]);
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (latest.current.payloadKey !== savedKey.current) e.preventDefault(); };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, []);

  /* ---------- mutations ---------- */
  const current = () => serialize(nodesRef.current, edgesRef.current);

  const toggle = useCallback((nid: string) => {
    record();
    setNodes((ns) => ns.map((n) => (n.id === nid ? { ...n, data: { ...n.data, enabled: !n.data.enabled } } : n)));
  }, [record, setNodes]);

  const updateConfig = useCallback((nid: string, patch: Cfg, key: string) => {
    record(`cfg:${nid}:${key}`);
    setNodes((ns) => ns.map((n) => (n.id === nid ? { ...n, data: { ...n.data, config: { ...n.data.config, ...patch } } } : n)));
  }, [record, setNodes]);

  /** Center a node in the part of the canvas not covered by the side panel (panel = 380px on the right). */
  const focusNode = useCallback((nid: string) => {
    setTimeout(() => {
      const n = rf.getNode(nid);
      if (!n) return;
      const zoom = Math.min(1, Math.max(0.75, rf.getZoom()));
      const w = n.measured?.width ?? 264;
      const h = n.measured?.height ?? 110;
      const shift = window.innerWidth < 768 ? 0 : 190 / zoom;
      void rf.setCenter(n.position.x + w / 2 + shift, n.position.y + h / 2, { zoom, duration: 300 });
    }, 60);
  }, [rf]);

  const addAction = useCallback((type: string, after?: string, branch?: Branch) => {
    const g = current();
    let src = after ? g.nodes.find((n) => n.id === after) : undefined;
    if (!src) {
      // no anchor: deepest node that still has a free output
      const leaves = g.nodes.filter((n) => n.type !== "condition" && !g.edges.some((e) => e.source === n.id));
      src = leaves.sort((a, b) => b.position.y - a.position.y)[0];
    }
    record();
    const handle: Branch | undefined = src?.type === "condition" ? branch ?? "yes" : undefined;
    const pos = src ? { x: src.position.x + (handle === "no" ? COL_W : 0), y: src.position.y + ROW_H } : { x: 0, y: Math.max(-ROW_H, ...g.nodes.map((n) => n.position.y)) + ROW_H };
    const step = makeStep("action", type, pos);
    let edgesN = g.edges;
    let nodesN = g.nodes;
    if (src) {
      const outs = g.edges.filter((e) => e.source === src!.id && (!handle || (e.branch ?? "yes") === handle));
      edgesN = g.edges.filter((e) => !outs.includes(e));
      edgesN.push({ id: newId("e"), source: src.id, target: step.id, ...(handle ? { branch: handle } : {}) });
      for (const o of outs) edgesN.push({ id: newId("e"), source: step.id, target: o.target, ...(type === "condition" ? { branch: "yes" as Branch } : {}) });
      if (outs.length) {
        const down = new Set<string>();
        const stack = outs.map((o) => o.target);
        while (stack.length) {
          const x = stack.pop()!;
          if (down.has(x)) continue;
          down.add(x);
          g.edges.filter((e) => e.source === x).forEach((e) => stack.push(e.target));
        }
        nodesN = g.nodes.map((n) => (down.has(n.id) ? { ...n, position: { ...n.position, y: n.position.y + ROW_H } } : n));
      }
    }
    apply({ nodes: [...nodesN, step], edges: edgesN });
    setDrawer(null);
    setShowLog(false);
    setSelected(step.id);
    focusNode(step.id);
  }, [record, apply, focusNode]);

  const addTrigger = useCallback((type: string) => {
    const g = current();
    record();
    const triggers = g.nodes.filter((n) => n.kind === "trigger");
    const actions = g.nodes.filter((n) => n.kind === "action");
    const rootId = (triggers.length ? g.edges.find((e) => triggers.some((t) => t.id === e.source))?.target : undefined) ??
      actions.filter((a) => !g.edges.some((e) => e.target === a.id)).sort((a, b) => a.position.y - b.position.y)[0]?.id;
    const root = g.nodes.find((n) => n.id === rootId);
    const pos = triggers.length
      ? { x: Math.max(...triggers.map((t) => t.position.x)) + COL_W, y: Math.min(...triggers.map((t) => t.position.y)) }
      : root ? { x: root.position.x, y: root.position.y - ROW_H } : { x: 0, y: 0 };
    const step = makeStep("trigger", type, pos);
    apply({ nodes: [...g.nodes, step], edges: root ? [...g.edges, { id: newId("e"), source: step.id, target: root.id }] : g.edges });
    setDrawer(null);
    setShowLog(false);
    setSelected(step.id);
    focusNode(step.id);
  }, [record, apply, focusNode]);

  const deleteStep = useCallback((nid: string) => {
    const g = current();
    const node = g.nodes.find((n) => n.id === nid);
    if (!node) return;
    record();
    const ins = g.edges.filter((e) => e.target === nid);
    const outs = g.edges.filter((e) => e.source === nid && (node.type !== "condition" || (e.branch ?? "yes") === "yes"));
    const edgesN = g.edges.filter((e) => e.source !== nid && e.target !== nid);
    if (node.kind === "action" && outs.length === 1) for (const i of ins) edgesN.push({ ...i, id: newId("e"), target: outs[0].target });
    apply({ nodes: g.nodes.filter((n) => n.id !== nid), edges: edgesN });
    setSelected((s) => (s === nid ? null : s));
  }, [record, apply]);

  const tidy = useCallback(() => {
    record();
    apply(autoLayout(current()));
    setTimeout(() => void rf.fitView({ duration: 300, padding: 0.2, maxZoom: 1 }), 60);
  }, [record, apply, rf]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    record();
    const branch = c.sourceHandle === "yes" || c.sourceHandle === "no" ? (c.sourceHandle as Branch) : undefined;
    setEdges((es) => {
      const kept = es.filter((e) => !(e.source === c.source && (branch ? e.sourceHandle === branch : e.target === c.target)));
      return [...kept, edgeOf({ id: newId("e"), source: c.source, target: c.target, ...(branch ? { branch } : {}) })];
    });
  }, [record, setEdges]);

  const startLink = useCallback((source: string, branch?: Branch) => { setDrawer(null); setShowLog(false); setSelected(null); setLinking({ source, branch }); }, []);
  const finishLink = useCallback((target: string) => {
    if (!linking) return;
    const t = nodesRef.current.find((n) => n.id === target);
    if (!t || target === linking.source) return;
    if (t.data.kind === "trigger") { toast("لا يمكن ربط خطوة بمحفز — المحفز بداية المسار دائمًا", "bad"); return; }
    onConnect({ source: linking.source, target, sourceHandle: linking.branch ?? null, targetHandle: null });
    setLinking(null);
    toast("تم الربط");
  }, [linking, onConnect, toast]);
  useEffect(() => {
    if (!linking) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && setLinking(null);
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [linking]);

  const api: EditorApi = useMemo(() => ({
    issues: validation.issues,
    cards,
    outgoing,
    linking,
    onToggle: toggle,
    onEdit: (nid) => { setDrawer(null); setShowLog(false); setSelected(nid); },
    onAddAfter: (nid, branch) => setDrawer({ kind: "action", after: nid, branch }),
    onDelete: deleteStep,
    onLink: startLink,
  }), [validation.issues, cards, outgoing, linking, toggle, deleteStep, startLink]);
  const selEdge = edges.find((e) => e.selected);
  const deleteEdge = (eid: string) => { record(); setEdges((es) => es.filter((e) => e.id !== eid)); };

  const sel = nodes.find((n) => n.id === selected);
  const firstIssue = Object.keys(validation.issues)[0];
  const back = async () => { await save(); router.push("/dashboard/automations"); };
  const status = !enabled ? ["متوقفة", "bd-gr"] : validation.ok ? ["مفعّلة", "bd-ok"] : ["تحتاج إلى إعداد", "bd-red"];
  const saveLabel = { saved: "تم الحفظ", dirty: "تغييرات غير محفوظة", saving: "جاري الحفظ…", error: "تعذّر الحفظ — أعد المحاولة" }[saveState];

  return (
    <div ref={wrapRef} className="flex flex-col bg-canvas" style={{ height: height ?? "calc(100vh - 62px)" }}>
      {locked && (
        <PlanLock feature="custom_push" className="m-2 rounded-lg" message={AUTOMATION_LOCK}>
          <p className="text-xs">عرض فقط: التعديلات هنا لا تُحفظ، ويمكنك إيقاف الأتمتة فقط.</p>
        </PlanLock>
      )}
      {/* top bar — phones: name row + one wrapped row of 44 px icon buttons (labels stay for screen readers) */}
      <div className="flex flex-col gap-2 border-b border-line bg-white px-3 py-2 md:flex-row md:flex-wrap md:items-center md:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button onClick={back} className={`btn btn-white shrink-0 px-2.5 ${TAP}`} aria-label="رجوع إلى قائمة الأتمتة" title="رجوع"><Icon name="chevR" size={16} /></button>
          <input aria-label="اسم الأتمتة" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => !name.trim() && setName(initialName)} className="inp min-w-0 flex-1 py-2 font-semibold text-navy max-md:min-h-11 md:w-72 md:flex-none" />
          <span className={`bd shrink-0 ${status[1]}`} data-testid="status-pill">{status[0]}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 md:flex-1 md:gap-2">
          <button type="button" role="switch" aria-checked={enabled} disabled={locked && !enabled} onClick={() => setEnabled(!enabled)} className="flex items-center gap-1.5 rounded-lg px-1 text-xs text-mut max-md:min-h-11" title={enabled ? "إيقاف الأتمتة" : "تشغيل الأتمتة"}>
            <span className={`tg ${enabled ? "on" : ""}`} />
            {enabled ? "مفعّلة" : "متوقفة"}
          </button>
          <span className="mx-1 hidden h-6 w-px bg-line md:block" />
          <button className={`btn btn-white px-2.5 ${TAP}`} onClick={undo} disabled={!histLen.past} aria-label="تراجع" title={histLen.past ? "تراجع (Ctrl+Z)" : "لا توجد خطوات للتراجع عنها"}><AIcon name="undo" size={16} /></button>
          <button className={`btn btn-white px-2.5 ${TAP}`} onClick={redo} disabled={!histLen.future} aria-label="إعادة" title={histLen.future ? "إعادة (Ctrl+Y)" : "لا توجد خطوات لإعادتها"}><AIcon name="redo" size={16} /></button>
          <button className={`btn btn-white px-2.5 ${TAP}`} onClick={tidy} aria-label="ترتيب تلقائي" title="ترتيب تلقائي"><AIcon name="layout" size={16} /></button>
          <div className="flex flex-wrap items-center gap-1.5 md:ms-auto md:gap-2">
            <span className={`text-xs max-md:order-last ${saveState === "error" ? "text-bad" : "text-mut"}`} data-testid="save-state" role="status">{saveLabel}</span>
            <button className={`btn btn-white max-md:px-2.5 ${TAP}`} title="إضافة محفز" onClick={() => { setDrawer({ kind: "trigger" }); setSelected(null); setShowLog(false); }}><AIcon name="bolt" size={15} /><span className="max-md:sr-only">محفز</span></button>
            <button className={`btn btn-white max-md:px-2.5 ${TAP}`} title="إضافة خطوة" onClick={() => { setDrawer({ kind: "action", after: selected ?? undefined }); setShowLog(false); }} data-testid="add-step"><Icon name="plus" size={15} /><span className="max-md:sr-only">خطوة</span></button>
            <button className={`btn max-md:px-2.5 ${TAP} ${showLog ? "btn-gh" : "btn-white"}`} title="سجل التشغيل" aria-pressed={showLog} onClick={() => { setShowLog(!showLog); setSelected(null); setDrawer(null); }}><AIcon name="log" size={15} /><span className="max-md:sr-only">السجل</span></button>
            <button className={`btn btn-white max-md:px-2.5 ${TAP}`} title="حفظ الآن" onClick={() => void save()} disabled={saveState === "saving"}><AIcon name="save" size={15} /><span className="max-md:sr-only">حفظ</span></button>
            <button className={`btn btn-am ${TAP}`} onClick={() => setRunOpen(true)}><Icon name="play" size={14} />تشغيل</button>
          </div>
        </div>
      </div>

      {!validation.ok && (
        <div className="flex flex-wrap items-center gap-2 bg-bad px-4 py-2 text-sm text-white" role="alert" data-testid="config-banner">
          <AIcon name="warn" size={16} strokeWidth={2} />
          <b>أكمل إعداد الخطوات المحددة</b>
          {validation.global.length > 0 && <span className="text-white/85">— {validation.global.join("، ")}</span>}
          {firstIssue && (
            <button className="ms-auto rounded-md bg-white/15 px-2.5 py-1 text-xs font-semibold hover:bg-white/25" onClick={() => { setDrawer(null); setShowLog(false); setSelected(firstIssue); focusNode(firstIssue); }}>
              عرض أول خطوة ناقصة
            </button>
          )}
        </div>
      )}

      <div className="silah-flow relative min-h-0 flex-1 overflow-hidden" dir="ltr">
        <style>{FLOW_CSS}</style>
        <EditorCtx.Provider value={api}>
          <ReactFlow<StepNodeT, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(ev, n) => {
              if (linking) { finishLink(n.id); return; }
              // tap / click on an output dot = start "tap the target step" mode (React Flow's own click-connect is off:
              // its target dots are too small to hit on a phone, and the side panel would cover them)
              const h = (ev.target as HTMLElement).closest?.(".react-flow__handle");
              if (h?.classList.contains("source")) { const b = h.getAttribute("data-handleid"); startLink(n.id, b === "yes" || b === "no" ? b : undefined); return; }
              if (h) return;
              setDrawer(null); setShowLog(false); setSelected(n.id);
            }}
            onPaneClick={() => { setSelected(null); setLinking(null); }}
            onNodeDragStart={() => record()}
            onBeforeDelete={async () => { record(); return true; }}
            onDelete={({ nodes: dn }) => dn.some((n) => n.id === selected) && setSelected(null)}
            deleteKeyCode={["Delete"]}
            fitView
            fitViewOptions={initialFit}
            minZoom={0.15}
            maxZoom={1.6}
            defaultEdgeOptions={{ type: "smoothstep", interactionWidth: coarse ? 32 : 20 }}
            connectionRadius={coarse ? 44 : 24}
            connectOnClick={false}
            ariaLabelConfig={ARIA_AR}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.4} color="#CBD5E1" />
            <Controls showInteractive={false} position="top-left" />
          </ReactFlow>
        </EditorCtx.Provider>

        {(linking || selEdge) && (
          <div dir="rtl" role="status" className="absolute inset-x-2 top-2 z-10 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-xl border border-amber/50 bg-amber-soft px-3 py-2 text-[13px] text-amber-900 shadow-lg" data-testid={linking ? "link-banner" : "edge-banner"}>
            {linking ? (
              <>
                <span className="min-w-0 flex-1">
                  اضغط الخطوة التي يتصل بها «{defOf(nodes.find((n) => n.id === linking.source)?.data ?? { kind: "action", type: "" })?.label ?? "الخطوة"}»{linking.branch === "yes" ? " — مسار «نعم»" : linking.branch === "no" ? " — مسار «لا»" : ""}
                </span>
                <button className={`btn btn-white px-3 py-1.5 text-xs ${TAP}`} onClick={() => setLinking(null)}>إلغاء الربط</button>
              </>
            ) : selEdge ? (
              <>
                <span className="min-w-0 flex-1">رابط محدد بين خطوتين</span>
                <button className={`btn btn-danger px-3 py-1.5 text-xs ${TAP}`} onClick={() => deleteEdge(selEdge.id)} data-testid="delete-edge"><Icon name="trash" size={14} />حذف الرابط</button>
              </>
            ) : null}
          </div>
        )}

        {nodes.length === 0 && (
          <div dir="rtl" className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="pointer-events-auto grid max-w-sm place-items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/90 p-6 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-amber text-navy"><AIcon name="bolt" size={22} /></span>
              <b className="text-navy">ابدأ باختيار المحفز</b>
              <p className="text-xs text-mut">المحفز هو الحدث الذي يشغّل الأتمتة، مثل إصدار بطاقة أو عيد ميلاد العميل. بعده أضف الخطوات بالترتيب.</p>
              <button className="btn mt-1" onClick={() => setDrawer({ kind: "trigger" })}><Icon name="plus" size={15} />إضافة محفز</button>
            </div>
          </div>
        )}

        {drawer && (
          <CatalogDrawer
            kind={drawer.kind}
            subtitle={drawer.kind === "action" && drawer.after ? `بعد «${defOf(nodes.find((n) => n.id === drawer.after)?.data ?? { kind: "action", type: "" })?.label ?? "الخطوة"}»${drawer.branch === "no" ? " — مسار «لا»" : drawer.branch === "yes" ? " — مسار «نعم»" : ""}` : undefined}
            onClose={() => setDrawer(null)}
            onPick={(t) => (drawer.kind === "trigger" ? addTrigger(t) : addAction(t, drawer.after, drawer.branch))}
          />
        )}

        {sel && !showLog && (
          <StepPanel
            key={sel.id}
            id={sel.id}
            data={sel.data}
            issues={validation.issues[sel.id] ?? []}
            cards={cards}
            segments={segments}
            webhookUrl={webhookUrl}
            onChange={(patch, key) => updateConfig(sel.id, patch, key)}
            onToggle={() => toggle(sel.id)}
            onDelete={() => deleteStep(sel.id)}
            onAddAfter={() => setDrawer({ kind: "action", after: sel.id })}
            onLink={(branch) => startLink(sel.id, branch)}
            onClose={() => setSelected(null)}
          />
        )}

        {showLog && <RunsPanel id={id} version={runsVersion} onClose={() => setShowLog(false)} onRun={() => setRunOpen(true)} />}
        <p className="sr-only" aria-live="polite">{linking ? "وضع الربط: اختر الخطوة الهدف أو اضغط Escape للإلغاء" : ""}</p>
      </div>

      {runOpen && (
        <RunDialog
          automationId={id}
          customers={customers}
          beforeRun={save}
          onClose={() => setRunOpen(false)}
          onDone={() => { setRunsVersion((v) => v + 1); toast("تم التشغيل التجريبي — راجع «السجل»"); }}
        />
      )}
      {toastNode}
    </div>
  );
}

function RunsPanel({ id, version, onClose, onRun }: { id: string; version: number; onClose: () => void; onRun: () => void }) {
  const [runs, setRuns] = useState<RunView[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [ver, setVer] = useState(0);
  const [ff, setFf] = useState<{ busy: string; msg: string }>({ busy: "", msg: "" });
  const advance = async (runId?: string) => {
    setFf({ busy: runId ?? "all", msg: "" });
    try {
      const j = await schedulerTick(runId ? { runId } : { automationId: id });
      setFf({ busy: "", msg: tickSummary(j) });
    } catch (e) {
      setFf({ busy: "", msg: e instanceof Error ? e.message : "تعذّر تشغيل المجدول" });
    }
    setVer((v) => v + 1);
  };
  useEffect(() => {
    let live = true;
    fetch(`/api/automations/${id}/runs`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: RunView[]) => { if (live) { setRuns(j); setOpen((o) => o ?? j[0]?.id ?? null); } })
      .catch(() => live && setErr("تعذّر تحميل السجل"));
    return () => { live = false; };
  }, [id, version, ver]);
  const waiting = runs?.filter((r) => r.status === "waiting") ?? [];
  const ref = useDialog<HTMLDivElement>(onClose);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="false" dir="rtl" className="absolute inset-y-0 right-0 z-20 flex w-[400px] max-w-full flex-col border-s border-line bg-white shadow-2xl outline-none" aria-labelledby="runs-panel-title" data-testid="runs-panel">
      <div className="flex items-start justify-between gap-2 border-b border-line p-4">
        <div>
          <h2 className="h2" id="runs-panel-title">السجل</h2>
          <p className="sub">آخر عمليات التشغيل وخطواتها</p>
        </div>
        <button onClick={onClose} aria-label="إغلاق السجل" className={`grid h-8 w-8 place-items-center rounded-lg text-mut hover:bg-canvas ${TAP}`}><Icon name="x" size={16} /></button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {err && <p className="text-xs text-bad">{err}</p>}
        {waiting.length > 0 && (
          <div className="rounded-xl border border-amber/40 bg-amber-soft p-3 text-xs text-amber-800" data-testid="waiting-runs">
            <div className="flex items-center justify-between gap-2">
              <span>{waiting.length === 1 ? "تشغيل واحد في الانتظار" : waiting.length === 2 ? "تشغيلان في الانتظار" : `${waiting.length} ${waiting.length <= 10 ? "تشغيلات" : "تشغيلا"} في الانتظار`} — يستأنفها المجدول تلقائيًا في موعدها.</span>
              {DEV_TOOLS && <button className={`btn btn-white shrink-0 px-2.5 py-1 text-xs ${TAP}`} disabled={!!ff.busy} title={ff.busy ? "جاري تقديم الوقت…" : undefined} onClick={() => advance()} data-testid="fast-forward-all">{ff.busy === "all" ? "لحظة…" : "تقديم الكل ⏩"}</button>}
            </div>
          </div>
        )}
        {ff.msg && <p role="status" className="text-xs text-ok">{ff.msg}</p>}
        {!runs && !err && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-canvas" />)}</div>}
        {runs?.length === 0 && (
          <div className="grid place-items-center gap-2 py-10 text-center text-sm text-mut">
            <AIcon name="log" size={24} />
            لم تُشغَّل هذه الأتمتة بعد
            <button className="btn mt-1" onClick={onRun}><Icon name="play" size={14} />تشغيل تجريبي</button>
          </div>
        )}
        {runs?.map((r) => (
          <div key={r.id} className="rounded-xl border border-line">
            <button className="flex w-full items-center gap-2 p-3 text-start max-md:min-h-11" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${r.status === "failed" ? "bg-bad" : r.status === "waiting" || r.status === "running" ? "bg-amber" : r.status === "cancelled" ? "bg-slate-400" : "bg-ok"}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-navy">{r.customerName || "بدون عميل"}</span>
                <span className="block text-[11px] text-mut">{relTime(r.createdAt)} · {r.status === "failed" ? "فشل" : r.status === "waiting" ? `في الانتظار — يُستأنف ${r.resumeAt ? untilTime(r.resumeAt) : "لاحقًا"}${r.paths && r.paths > 1 ? ` (${r.paths === 2 ? "مساران" : `${r.paths} ${r.paths <= 10 ? "مسارات" : "مسارًا"}`} بالانتظار)` : ""}` : r.status === "running" ? "قيد التنفيذ" : r.status === "cancelled" ? "أُلغي" : "مكتمل"} · {r.steps.length === 1 ? "خطوة واحدة" : r.steps.length === 2 ? "خطوتان" : `${r.steps.length} ${r.steps.length % 100 >= 3 && r.steps.length % 100 <= 10 ? "خطوات" : "خطوة"}`}</span>
              </span>
              <Icon name="chev" size={15} className={`text-mut transition ${open === r.id ? "rotate-180" : ""}`} />
            </button>
            {r.status === "waiting" && DEV_TOOLS && (
              <div className="flex justify-end border-t border-line px-3 py-2">
                <button className={`btn btn-white px-2.5 py-1 text-xs ${TAP}`} disabled={!!ff.busy} title={ff.busy ? "جاري تقديم الوقت…" : undefined} onClick={() => advance(r.id)} data-testid="fast-forward">{ff.busy === r.id ? "لحظة…" : "تقديم الوقت ⏩"}</button>
              </div>
            )}
            {open === r.id && <div className="border-t border-line p-3 ps-5"><RunSteps steps={r.steps} /></div>}
          </div>
        ))}
      </div>
    </div>
  );
}

