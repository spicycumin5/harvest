import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent, type RefObject } from "react";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A position as a fraction of the element, measured from its centre (-0.5..0.5). */
interface Frac {
  x: number;
  y: number;
}

const MAX_K = 4;
const STEP_MS = 220;
const DRAG_PX = 6; // less than this is a tap, not a drag

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface View {
  k: number;
  /** The view's centre, as a fraction of the base view, so resizing keeps its place. */
  x: number;
  y: number;
}

const WHOLE: View = { k: 1, x: 0, y: 0 };

/**
 * Zooming and panning inside `base`, the view that shows the whole scene.
 *
 * Redrawing the scene is slow on phones, so a gesture only moves the picture that's already
 * there (a CSS transform). Once it settles the scene is redrawn, sharp, at its new size.
 * None of this re-renders the scene; parts that depend on the zoom use `useZoomLevel`.
 */
export function useZoom(ref: RefObject<SVGSVGElement | null>, base: Box, enabled: boolean) {
  const live = useRef(WHOLE); // where the gesture has got to
  const drawn = useRef(WHOLE); // what the SVG was last drawn at
  const baseRef = useRef(base);
  const timer = useRef(0);
  const listeners = useRef(new Set<() => void>());
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);

  function writeViewBox() {
    const b = baseRef.current;
    const { k, x, y } = drawn.current;
    const w = b.w / k;
    const h = b.h / k;
    ref.current?.setAttribute("viewBox", [b.x + b.w * (0.5 + x) - w / 2, b.y + b.h * (0.5 + y) - h / 2, w, h].map((v) => v.toFixed(1)).join(" "));
  }

  useLayoutEffect(() => {
    baseRef.current = base;
    writeViewBox();
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Redraw at the new view once the gesture has been still for a moment. */
  function settle(ms: number) {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      drawn.current = live.current;
      el.style.transform = el.style.transition = "";
      el.toggleAttribute("data-moving", false);
      el.toggleAttribute("data-zoomed", drawn.current.k > 1);
      writeViewBox();
      listeners.current.forEach((f) => f());
    }, ms);
  }

  function show(v: View, smoothMs = 0) {
    live.current = v;
    clearTimeout(timer.current);
    const el = ref.current;
    if (!el) return;
    const d = drawn.current;
    el.toggleAttribute("data-moving", true);
    el.style.transition = smoothMs ? `transform ${smoothMs}ms ease-out` : "";
    // percentages are of the element, which is exactly one base view across
    el.style.transform = `translate(${(d.x - v.x) * v.k * 100}%, ${(d.y - v.y) * v.k * 100}%) scale(${v.k / d.k})`;
  }

  /** Scale by `f`, keeping what's under `at` in place, then shift by `move`. */
  function by(f: number, at: Frac = { x: 0, y: 0 }, move: Frac = { x: 0, y: 0 }, smoothMs = 0) {
    const p = live.current;
    const k = clamp(p.k * f, 1, MAX_K);
    const room = (1 - 1 / k) / 2;
    const place = (c: number, a: number, m: number) => clamp(c + a * (1 / p.k - 1 / k) - m / k, -room, room);
    show({ k, x: place(p.x, at.x, move.x), y: place(p.y, at.y, move.y) }, smoothMs);
  }

  function frac(clientX: number, clientY: number): Frac {
    // the stage, not the SVG: the SVG itself moves during a gesture
    const r = ref.current!.parentElement!.getBoundingClientRect();
    return { x: (clientX - r.left) / r.width - 0.5, y: (clientY - r.top) / r.height - 0.5 };
  }

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    // React's wheel listeners are passive, so they can't stop the browser's own page zoom
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      by(Math.exp(-clamp(dy, -120, 120) * (e.ctrlKey ? 0.01 : 0.002)), frac(e.clientX, e.clientY));
      settle(180);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const release = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (dragged.current && pointers.current.size === 0) settle(120);
  };

  const handlers = {
    onPointerDown(e: PointerEvent) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.isPrimary) {
        pointers.current.clear();
        dragged.current = false;
      }
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    },
    onPointerMove(e: PointerEvent) {
      const all = pointers.current;
      const last = all.get(e.pointerId);
      if (!last) return;
      const now = { x: e.clientX, y: e.clientY };
      const other = [...all].find(([id]) => id !== e.pointerId)?.[1];
      // nothing to drag when the whole farm is showing, so a shaky tap still counts as a tap
      if (!other && live.current.k === 1) return void all.set(e.pointerId, now);
      if (!dragged.current) {
        if (!other && Math.hypot(now.x - last.x, now.y - last.y) < DRAG_PX) return;
        dragged.current = true;
      }
      ref.current?.setPointerCapture(e.pointerId);
      all.set(e.pointerId, now);
      const from = frac(last.x, last.y);
      const to = frac(now.x, now.y);
      const move = { x: to.x - from.x, y: to.y - from.y };
      if (!other) return by(1, undefined, move);
      const dist = (p: typeof now) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      by(dist(now) / dist(last), frac((last.x + other.x) / 2, (last.y + other.y) / 2), { x: move.x / 2, y: move.y / 2 });
    },
    onPointerUp: release,
    onPointerCancel: release,
    /** A drag that ends on a plot shouldn't also open it. */
    onClickCapture(e: MouseEvent) {
      if (dragged.current) e.stopPropagation();
    },
  };

  return {
    /** Zoom in one smooth step, for buttons. */
    step(f: number, at: Frac) {
      by(f, at, undefined, STEP_MS);
      settle(STEP_MS + 20);
    },
    reset() {
      show(WHOLE, STEP_MS);
      settle(STEP_MS + 20);
    },
    level: {
      subscribe(f: () => void) {
        listeners.current.add(f);
        return () => void listeners.current.delete(f);
      },
      get: () => drawn.current.k,
    },
    handlers: enabled ? handlers : undefined,
  };
}

export type ZoomLevel = ReturnType<typeof useZoom>["level"];

/** The current zoom (1 is the whole farm), updated when a gesture settles. */
export const useZoomLevel = (level: ZoomLevel) => useSyncExternalStore(level.subscribe, level.get);

export function ZoomControls({ level, onZoom, onReset, style }: { level: ZoomLevel; onZoom: (factor: number) => void; onReset: () => void; style?: CSSProperties }) {
  const k = useZoomLevel(level);
  const icon = (d: string) => (
    <svg width={18} height={18} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
  return (
    <div className="zoom-controls" style={style}>
      {k > 1 && (
        <button type="button" onClick={onReset} aria-label="Show the whole farm" title="Show the whole farm">
          {icon("M3 7 V3 H7 M11 3 H15 V7 M15 11 V15 H11 M7 15 H3 V11")}
        </button>
      )}
      <button type="button" onClick={() => onZoom(1.5)} disabled={k >= MAX_K} aria-label="Zoom in" title="Zoom in">
        {icon("M9 4 V14 M4 9 H14")}
      </button>
      <button type="button" onClick={() => onZoom(1 / 1.5)} disabled={k <= 1} aria-label="Zoom out" title="Zoom out">
        {icon("M4 9 H14")}
      </button>
    </div>
  );
}
