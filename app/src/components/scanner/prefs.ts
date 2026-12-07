"use client";
// Device-local scanner preferences (localStorage, every access guarded) + feedback helpers.

/** continuous: «مسح متواصل» — after a scanned card is stamped, a big green confirmation shows for ~1.5 s and the camera reopens. */
export type Prefs = { vibrate: boolean; beep: boolean; showResult: boolean; copySerial: boolean; continuous: boolean };
export const DEFAULT_PREFS: Prefs = { vibrate: true, beep: true, showResult: true, copySerial: false, continuous: true };

export type KioskPrefs = { delay: number; auto: Record<string, boolean>; active: boolean };
export const DEFAULT_KIOSK: KioskPrefs = { delay: 10, auto: {}, active: false };

const K_PREFS = "silah.scanner.prefs";
const K_KIOSK = "silah.scanner.kiosk";

function read<T extends object>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? { ...fallback, ...v } : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked: settings stay for this session only */
  }
}

export const loadPrefs = () => read(K_PREFS, DEFAULT_PREFS);
export const savePrefs = (p: Prefs) => write(K_PREFS, p);
export const loadKiosk = () => {
  const k = read(K_KIOSK, DEFAULT_KIOSK);
  const delay = Number(k.delay);
  return { ...k, delay: Number.isFinite(delay) ? Math.min(300, Math.max(0, Math.round(delay))) : 10, auto: k.auto && typeof k.auto === "object" ? k.auto : {} };
};
export const saveKiosk = (k: KioskPrefs) => write(K_KIOSK, k);

let ctx: AudioContext | null = null;
/** iPhone Safari only starts WebAudio inside a tap: unlock it on the cashier's first touch so the beep that follows a
 *  network round-trip (not a gesture any more) is audible. Cheap no-op once running. */
export function unlockAudio() {
  try {
    if (ctx?.state === "running") return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    /* audio unavailable */
  }
}

/** WebAudio tones (no audio files): success = two short rising notes, error = one longer low buzz. */
export function beep(ok = true) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const c = ctx;
    const tone = (freq: number, start: number, dur: number, type: OscillatorType) => {
      const o = c.createOscillator();
      const g = c.createGain();
      const t = c.currentTime + start;
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(ok ? 0.25 : 0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    };
    if (ok) {
      tone(988, 0, 0.09, "sine");
      tone(1319, 0.09, 0.12, "sine");
    } else tone(196, 0, 0.35, "square");
  } catch {
    /* audio unavailable */
  }
}
export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}
export async function copyText(t: string) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
}
/** Feedback after a scan / action, honoring the device prefs (beep off = muted): success = one short buzz + rising
 *  tone; error = double buzz + low tone. navigator.vibrate is feature-detected (iPhone Safari has none). */
export function feedback(p: Prefs, ok = true) {
  if (p.vibrate) vibrate(ok ? 60 : [90, 70, 90]);
  if (p.beep) beep(ok);
}

/* ---------- this device («آخر العمليات» are scoped to it) ---------- */
const K_DEVICE = "silah.scanner.device";
let deviceMem = "";
/** Random id kept in localStorage; prefixes every requestId so the server can list this device's operations. */
export function deviceId() {
  if (deviceMem) return deviceMem;
  try {
    const v = window.localStorage.getItem(K_DEVICE);
    if (v && /^[a-z0-9]{12}$/.test(v)) return (deviceMem = v);
  } catch {
    /* storage blocked */
  }
  const a = new Uint8Array(12);
  try {
    crypto.getRandomValues(a);
  } catch {
    for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  }
  deviceMem = Array.from(a, (x) => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36]).join("");
  try {
    window.localStorage.setItem(K_DEVICE, deviceMem);
  } catch {
    /* session-only id */
  }
  return deviceMem;
}

export const fmtDate = (d: string | null | undefined) => {
  if (!d) return "—";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "—";
  // the Riyadh calendar day whatever the device or server clock says
  const r = new Date(x.getTime() + 3 * 36e5);
  const p = (v: number) => String(v).padStart(2, "0");
  return `${p(r.getUTCDate())}/${p(r.getUTCMonth() + 1)}/${r.getUTCFullYear()}`;
};

/** Arabic relative time ("منذ 3 أيام"), never "undefined". */
export function relTime(d: string | null | undefined, now = Date.now()) {
  if (!d) return "";
  const t = new Date(d).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.round((now - t) / 1000);
  const fut = s < 0;
  const a = Math.abs(s);
  const plural = (n: number, one: string, two: string, few: string, many: string) =>
    n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
  let txt: string;
  if (a < 60) return fut ? "بعد لحظات" : "الآن";
  if (a < 3600) txt = plural(Math.round(a / 60), "دقيقة", "دقيقتين", "دقائق", "دقيقة");
  else if (a < 86400) txt = plural(Math.round(a / 3600), "ساعة", "ساعتين", "ساعات", "ساعة");
  else if (a < 86400 * 30) txt = plural(Math.round(a / 86400), "يوم", "يومين", "أيام", "يومًا");
  else if (a < 86400 * 365) txt = plural(Math.round(a / (86400 * 30)), "شهر", "شهرين", "أشهر", "شهرًا");
  else txt = plural(Math.round(a / (86400 * 365)), "سنة", "سنتين", "سنوات", "سنة");
  return fut ? `بعد ${txt}` : `منذ ${txt}`;
}

export type PostResult<T> = {
  ok: boolean;
  /** the request may not have reached the server or its answer was lost (offline, timeout, 5xx): safe to retry with the same requestId */
  network?: boolean;
  status?: number;
  data: T & { ok?: boolean; error?: string; field?: string };
};

/** One generated id per scanner action ("<deviceId>_<random>"); the server stores it so a retry, a double tap or a
 *  queued offline resend never applies twice. */
export function newRequestId() {
  let r: string;
  try {
    r = crypto.randomUUID().replace(/-/g, "");
  } catch {
    r = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
  return `${deviceId()}_${r}`;
}

export async function post<T>(url: string, body: object, timeoutMs = 15000): Promise<PostResult<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    const data = await r.json().catch(() => ({}));
    if (r.status >= 500)
      return { ok: false, network: true, status: r.status, data: { ...data, error: "حدث خطأ في الخادم أثناء التنفيذ. أعد المحاولة — لن تتكرر العملية." } };
    return { ok: r.ok && data.ok !== false, status: r.status, data };
  } catch (e) {
    const timeout = (e as Error)?.name === "AbortError";
    return {
      ok: false,
      network: true,
      data: {
        error: timeout
          ? "انتهت مهلة الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة."
          : "تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.",
      } as T & { error: string },
    };
  } finally {
    clearTimeout(timer);
  }
}
