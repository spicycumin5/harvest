import { useLayoutEffect, useRef } from "react";
import { gridAt } from "./iso";
import { ISLAND, M } from "./scene/layout";

const HEAD = 34; // how far above their feet the wanderer's head is, in scene units
const CROP = 34; // how tall a crop stands, in scene units
const EDGE = 12;
const GAP = 22; // pixels between the wanderer and the nearest a bubble can be
const BUTTONS = { w: 64, h: 156 }; // the corner the zoom buttons take up
const COVERED = 320; // covering nothing but plots is as bad as being this many pixels away

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const onPlots = ([gx, gy]: [number, number]) => Math.min(gx, gy) > M && Math.max(gx, gy) < ISLAND - M;

interface Props {
  text: string;
  /** The wanderer's group in the scene. */
  over: () => SVGGElement | null | undefined;
  /** Screen pixels covered by other UI. */
  insetTop?: number;
  insetRight?: number;
  insetBottom?: number;
}

/**
 * A thought bubble that follows the wanderer, off to whichever side hides least of the
 * plots. It's HTML rather than SVG, so the text wraps and stays the same size however far
 * the scene is zoomed.
 */
export function ThoughtBubble({ text, over, insetTop = 0, insetRight = 0, insetBottom = 0 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLParagraphElement>(null);
  const at = useRef<{ dx: number; dy: number } | null>(null);

  useLayoutEffect(() => {
    let raf = 0;
    let next = 0;
    const follow = (now: number) => {
      raf = requestAnimationFrame(follow);
      const el = ref.current;
      const p = body.current;
      const walker = over();
      const m = walker?.getScreenCTM();
      const stage = el?.parentElement?.getBoundingClientRect();
      if (!el || !p || !m || !stage) return;
      const x = m.e - stage.left;
      const y = m.f - HEAD * m.d - stage.top;
      const right = stage.width - insetRight;
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.visibility = x < 0 || x > right || y < 0 || y > stage.height ? "hidden" : "visible";
      if (now < next) return;
      next = now + 400;

      const scene = (walker!.parentNode as SVGGElement).getScreenCTM()!;
      const { offsetWidth: w, offsetHeight: h } = p;
      const cost = (left: number, top: number) => {
        // always beside the wanderer, and never under the zoom buttons
        if (left < x + 14 && left + w > x - 14) return Infinity;
        if (left + w > right - BUTTONS.w && top + h > stage.height - insetBottom - BUTTONS.h) return Infinity;
        let hits = 0;
        for (let i = 0; i <= 4; i++)
          for (let j = 0; j <= 2; j++) {
            const sx = (left + (w * i) / 4 + stage.left - scene.e) / scene.a;
            const sy = (top + (h * j) / 2 + stage.top - scene.f) / scene.d;
            if (onPlots(gridAt(sx, sy)) || onPlots(gridAt(sx, sy + CROP))) hits++;
          }
        return (hits / 15) * COVERED + Math.hypot(x - clamp(x, left, left + w), y - clamp(y, top, top + h));
      };
      const fit = (left: number, top: number) =>
        [clamp(left, EDGE, Math.max(EDGE, right - EDGE - w)), clamp(top, insetTop + EDGE, Math.max(insetTop + EDGE, stage.height - insetBottom - EDGE - h))] as const;

      // stay put unless somewhere else is clearly better
      let best = at.current ? fit(x + at.current.dx, y + at.current.dy) : fit(x - w / 2, y - h - GAP);
      let least = cost(...best) - 50;
      for (const side of [1, -1])
        for (let push = 0; push <= 240; push += 30)
          for (let dy = -210; dy <= 150; dy += 30) {
            const spot = fit(side > 0 ? x + GAP + push : x - GAP - push - w, y + dy - h / 2);
            const c = cost(...spot);
            if (c < least) [best, least] = [spot, c];
          }
      const [dx, dy] = [best[0] - x, best[1] - y];
      p.style.transform = `translate(${dx}px, ${dy}px)`;
      // a trail of dots from the head to the bubble
      const [tx, ty] = [clamp(0, dx + 14, dx + w - 14), clamp(0, dy + 14, dy + h - 14)];
      [0.2, 0.45, 0.72].forEach((t, i) => {
        (el.children[i] as HTMLElement).style.transform = `translate(${tx * t}px, ${ty * t}px)`;
      });
      // later moves glide; the first one doesn't
      if (at.current) el.classList.add("placed");
      at.current = { dx, dy };
    };
    follow(performance.now());
    return () => cancelAnimationFrame(raf);
  });

  return (
    <div ref={ref} className="thought">
      <i />
      <i />
      <i />
      <p ref={body}>{text}</p>
    </div>
  );
}
