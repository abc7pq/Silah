"use client";
// Offline / slow-network outbox for «أضف ختمًا»: an add that fails on the network (or times out) is kept in
// localStorage WITH its requestId and resent when the connection is back (online event + interval). The server dedupes
// by requestId, so a resend of an add that did reach the server returns the earlier result and never stamps twice.
// The queue is kept PER SIGNED-IN USER ("silah.scanner.queue:<user key>"): operations left by one staff member are only
// ever sent by that staff member's session (right person in the report, no 403 for someone without the permission).

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActionResult } from "./CardScreen";
import { post } from "./prefs";

export type Queued = {
  requestId: string;
  body: Record<string, unknown>;
  customer: string;
  cardName: string;
  label: string;
  at: string;
  /** set when the server refused it after reconnecting (e.g. daily limit reached meanwhile) */
  error?: string;
};

/** before round 6 the queue had one key per device; its items are handed once to the first user who signs in */
const K_LEGACY = "silah.scanner.queue";
const queueKey = (user: string) => `${K_LEGACY}:${user}`;
const RETRY_MS = 8000;

function parse(raw: string | null): Queued[] {
  const v = JSON.parse(raw || "[]");
  return Array.isArray(v) ? v.filter((x) => x && typeof x.requestId === "string" && x.body) : [];
}
export function loadQueue(user: string): Queued[] {
  try {
    return parse(window.localStorage.getItem(queueKey(user)));
  } catch {
    return [];
  }
}
function saveQueue(user: string, q: Queued[]) {
  try {
    if (q.length) window.localStorage.setItem(queueKey(user), JSON.stringify(q));
    else window.localStorage.removeItem(queueKey(user));
  } catch {
    /* storage blocked: the queue lives in memory for this session */
  }
}
/** One-time move of a pre-round-6 device queue into this user's queue (pending stamps are not lost on upgrade). */
function adoptLegacy(user: string) {
  try {
    const old = parse(window.localStorage.getItem(K_LEGACY));
    window.localStorage.removeItem(K_LEGACY);
    if (!old.length) return;
    const mine = loadQueue(user);
    saveQueue(user, [...mine, ...old.filter((x) => !mine.some((m) => m.requestId === x.requestId))]);
  } catch {
    /* storage blocked or bad JSON: nothing to move */
  }
}

export function useOutbox(user: string, onFlushed: (sent: ActionResult[], rejected: Queued[]) => void) {
  const [items, setItems] = useState<Queued[]>([]);
  const mem = useRef<Queued[]>([]);
  const busy = useRef(false);
  const cb = useRef(onFlushed);
  useEffect(() => {
    cb.current = onFlushed;
  });

  const write = useCallback((q: Queued[]) => {
    mem.current = q;
    saveQueue(user, q);
    setItems(q);
  }, [user]);
  const read = useCallback(() => {
    const stored = loadQueue(user);
    // storage blocked → fall back to the in-memory copy
    return stored.length || !mem.current.length ? stored : mem.current;
  }, [user]);

  const flush = useCallback(async () => {
    if (busy.current) return;
    const pending = read().filter((x) => !x.error);
    if (!pending.length) return;
    busy.current = true;
    const sent: ActionResult[] = [];
    const rejected: Queued[] = [];
    try {
      for (const item of pending) {
        const r = await post<ActionResult>("/api/scanner/action", item.body, 10000);
        if (r.network || r.status === 401) break; // still offline (or signed out): keep the rest for later, in order
        // «البطاقة مشغولة» (409 busy: another counter had the same card at that moment) is a retry-later answer, not a
        // refusal — the item stays pending and the next flush sends it again with the same requestId
        if (r.status === 409 && (r.data as { busy?: boolean } | undefined)?.busy) break;
        const rest = read().filter((x) => x.requestId !== item.requestId);
        if (r.ok) sent.push(r.data);
        else {
          const bad = { ...item, error: r.data.error || "رُفضت العملية" };
          rejected.push(bad);
          rest.push(bad);
        }
        write(rest);
      }
    } finally {
      busy.current = false;
    }
    if (sent.length || rejected.length) cb.current(sent, rejected);
  }, [write, read]);

  useEffect(() => {
    adoptLegacy(user);
    const q = loadQueue(user);
    mem.current = q;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate the device-local outbox after mount
    setItems(q);
    void flush();
    const on = () => void flush();
    window.addEventListener("online", on);
    const t = setInterval(() => {
      if (mem.current.some((x) => !x.error)) void flush();
    }, RETRY_MS);
    return () => {
      window.removeEventListener("online", on);
      clearInterval(t);
    };
  }, [flush, user]);

  const add = useCallback((q: Queued) => write([...read().filter((x) => x.requestId !== q.requestId), q]), [write, read]);
  const dismiss = useCallback((requestId: string) => write(read().filter((x) => x.requestId !== requestId)), [write, read]);

  return { items, pending: items.filter((x) => !x.error), rejected: items.filter((x) => x.error), add, dismiss, flush };
}
