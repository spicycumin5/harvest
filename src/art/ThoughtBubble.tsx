import { useLayoutEffect, useRef } from "react";

const HEAD = 46; // how far above their feet the wanderer's thoughts start, in scene units
const GAP = 24; // room for the trail of dots, in pixels
const EDGE = 12;

/**
 * A thought bubble that follows the wanderer. It's HTML rather than SVG, so the text wraps
 * and stays the same size however far the scene is zoomed.
 */
export function ThoughtBubble({ text, over, insetRight = 0 }: { text: string; over: () => SVGGElement | null | undefined; insetRight?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    let raf = 0;
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const el = ref.current;
      const m = over()?.getScreenCTM();
      const stage = el?.parentElement?.getBoundingClientRect();
      if (!el || !body.current || !m || !stage) return;
      const x = m.e - stage.left;
      const y = m.f - HEAD * m.d - stage.top;
      const width = stage.width - insetRight;
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.visibility = x < 0 || x > width || y < 0 || y > stage.height ? "hidden" : "visible";
      // slide the bubble, but not its dots, to keep it on screen
      const { offsetWidth: w, offsetHeight: h } = body.current;
      const left = Math.max(EDGE, Math.min(width - EDGE - w, x - w / 2));
      const top = Math.max(EDGE, y - GAP - h);
      body.current.style.transform = `translate(${left - x}px, ${top - y}px)`;
    };
    follow();
    return () => cancelAnimationFrame(raf);
  });

  return (
    <div ref={ref} className="thought">
      <i />
      <i />
      <p ref={body}>{text}</p>
    </div>
  );
}
