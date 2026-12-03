import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { P } from "./iso";
import { Wanderer, type FarmerPose } from "./Farmer";
import type { CropType } from "../game/crops";
import type { PlotState } from "../game/engine";
import type { SkyState } from "../lib/sky";
import type { ThemeId } from "../data/types";
import { HOME, plotOrigin, pointAlong, rowBehind, WALK_SPEED, type GridPt } from "./scene/layout";
import { ThoughtBubble } from "./ThoughtBubble";
import { useZoom, useZoomLevel, ZoomControls, type ZoomLevel } from "./useZoom";
import { SkyLayer } from "./scene/SkyLayer";
import { EmptyTile, PlotLabel, Tile, type TileEffect } from "./scene/Tile";
import { HomeStone, Paths } from "./scene/parts";
import { themeFor, type Bounds } from "./scene/themes";

export { HOME, ISLAND, plotOrigin, type GridPt } from "./scene/layout";
export type { TileEffect, EffectAction } from "./scene/Tile";

export interface IslandPlot {
  index: number;
  name: string;
  crop: CropType;
  state: PlotState;
}

export interface FarmerMotion {
  pose: FarmerPose;
  /** Grid points to walk through; the last one is where the wanderer ends up. */
  path: GridPt[];
  /** Grid units per second. */
  speed?: number;
  /** Change to restart the walk. */
  key: number;
}

interface IslandProps {
  sky: SkyState;
  theme?: ThemeId;
  plots: IslandPlot[];
  farmer?: FarmerMotion;
  /** Shown in a bubble over the wanderer's head. */
  thought?: string | null;
  /** A job animation playing on one plot. */
  effect?: { index: number } & TileEffect;
  showEmpty?: boolean;
  /** Pin each habit's name below its plot. */
  showLabels?: boolean;
  onSelectPlot?: (index: number) => void;
  onSelectEmpty?: (index: number) => void;
  selected?: number | null;
  className?: string;
  /** Let people zoom (scroll, pinch, buttons) and drag around. */
  zoomable?: boolean;
  /** Screen pixels to keep clear on each side (for overlaid UI). */
  insetTop?: number;
  insetBottom?: number;
  insetRight?: number;
}

const MAX_SCALE = 1.15;

/** Fits the farm into a container of any shape, keeping the requested insets clear. */
function fitViewBox(w: number, h: number, insets: { top: number; bottom: number; right: number }, bounds: Bounds, portraitBounds: Bounds) {
  const freeW = Math.max(120, w - insets.right);
  const freeH = Math.max(120, h - insets.top - insets.bottom);
  const portrait = freeW < freeH;
  const b = portrait ? portraitBounds : bounds;
  const bw = b.right - b.left;
  const bh = b.bottom - b.top;
  const s = Math.min(MAX_SCALE, (freeW * (portrait ? 1 : 0.94)) / bw, freeH / bh);
  // centre the farm within the free area
  const x = (b.left + b.right) / 2 - freeW / s / 2;
  const y = b.top - insets.top / s - (freeH / s - bh) / 2;
  return { x, y, w: w / s, h: h / s, s };
}

function useSize<T extends Element>(): [RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 1000, h: 700 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setSize({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** Jobs are done facing the plot, which is always up and to the right of where the wanderer stands. */
const WORKING = new Set<FarmerPose>(["plow", "plant", "replant", "water", "weed", "harvest"]);

/**
 * Moves the wanderer along its path one frame at a time, turning to face each leg
 * of the walk. A new `key` starts a new walk from the path's first point.
 *
 * There's one slot for the wanderer in front of each row of plots. All of them follow the
 * walk and `row` says which one is occupied, so plots never have to be reordered.
 */
function useWalk(farmer: FarmerMotion | undefined) {
  const refs = useRef<(SVGGElement | null)[]>([]);
  const [facing, setFacing] = useState<1 | -1>(1);
  const path = farmer?.path.length ? farmer.path : [HOME];
  const [row, setRow] = useState(() => rowBehind(path[path.length - 1]));
  const key = farmer?.key ?? 0;

  useEffect(() => {
    const pts = path.map(([gx, gy]) => P(gx, gy, 0));
    const place = (at: GridPt) => {
      const [x, y] = P(at[0], at[1], 0);
      refs.current.forEach((el) => el?.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`));
      setRow(rowBehind(at));
    };
    const face = (i: number) => {
      const dx = pts[i + 1][0] - pts[i][0];
      if (Math.abs(dx) > 0.5) setFacing(dx < 0 ? -1 : 1);
    };
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (path.length < 2 || reduce) {
      place(path[path.length - 1]);
      if (pts.length > 1) face(pts.length - 2);
      return;
    }
    place(path[0]);
    face(0);
    let leg = 0;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = pointAlong(path, (Math.max(0, now - start) / 1000) * (farmer?.speed ?? WALK_SPEED));
      if (p.leg !== leg) face((leg = p.leg));
      place(p.at);
      if (!p.done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { refs, facing, row };
}

export function IslandScene({
  sky,
  theme: themeId,
  plots,
  farmer,
  thought,
  effect,
  showEmpty,
  showLabels,
  onSelectPlot,
  onSelectEmpty,
  selected,
  className,
  zoomable = false,
  insetTop = 0,
  insetBottom = 0,
  insetRight = 0,
}: IslandProps) {
  const theme = themeFor(themeId);
  const dark = sky.dark;
  const id = useId().replace(/:/g, "");
  const [ref, size] = useSize<SVGSVGElement>();
  const vb = fitViewBox(size.w, size.h, { top: insetTop, bottom: insetBottom, right: insetRight }, theme.bounds, theme.portraitBounds);
  const zoom = useZoom(ref, vb, zoomable);
  const span = Math.min(380, vb.w * 0.42);
  const byIndex = new Map(plots.map((p) => [p.index, p]));
  const sceneProps = { sky, dark, span, id };
  const { Distant, Ground, Back, Front, Lights } = theme;
  const shade = dark > 0 ? { filter: `brightness(${1 - dark * 0.18}) saturate(${1 - dark * 0.15}) hue-rotate(${-dark * 6}deg)` } : undefined;

  const { refs: walkerRefs, facing, row } = useWalk(farmer);
  const pose = farmer?.pose ?? "idle";

  function keyHandler(fn?: () => void) {
    return (e: KeyboardEvent) => {
      if (fn && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        fn();
      }
    };
  }

  const scene = (
    <svg
      ref={ref}
      {...zoom.handlers}
      className={`island-scene theme-${theme.id}${zoomable ? " zoomable" : ""} ${className ?? ""}`}
      preserveAspectRatio="xMidYMid meet"
      role="group"
      aria-label={`Your farm: ${theme.name}`}
    >
      <SkyLayer sky={sky} id={id} span={span} horizonY={theme.horizonY} />
      <Distant {...sceneProps} />
      <g className={theme.floats ? "island-float" : undefined}>
        <g className="island-shade" style={shade}>
          <Ground {...sceneProps} />
          <Paths color={theme.pathColor} />
          <Back {...sceneProps} />
          <HomeStone />
        </g>
        {/* row by row, back to front, with the wanderer between the rows */}
        {[0, 1, 2].map((r) => (
          <Fragment key={r}>
            <g className="island-shade" style={shade}>
              {[0, 1, 2].map((col) => {
                const i = r * 3 + col;
                const [x, y] = plotOrigin(i);
                const p = byIndex.get(i);
                if (!p) {
                  if (!showEmpty) return null;
                  return (
                    <g
                      key={i}
                      className="tile tile-empty"
                      role="button"
                      tabIndex={onSelectEmpty ? 0 : -1}
                      aria-label="Empty plot, plant a new habit"
                      onClick={() => onSelectEmpty?.(i)}
                      onKeyDown={keyHandler(() => onSelectEmpty?.(i))}
                    >
                      <EmptyTile x={x} y={y} />
                    </g>
                  );
                }
                return (
                  <g
                    key={i}
                    className={`tile${selected === i ? " selected" : ""}${onSelectPlot ? " interactive" : ""}`}
                    role={onSelectPlot ? "button" : undefined}
                    tabIndex={onSelectPlot ? 0 : undefined}
                    aria-label={onSelectPlot ? `${p.name}: ${describePlot(p.state)}` : undefined}
                    onClick={() => onSelectPlot?.(i)}
                    onKeyDown={keyHandler(() => onSelectPlot?.(i))}
                  >
                    <Tile
                      x={x}
                      y={y}
                      crop={p.crop}
                      state={p.state}
                      bed={theme.bed}
                      effect={effect?.index === i ? effect : undefined}
                    />
                  </g>
                );
              })}
            </g>
            <g ref={(el) => void (walkerRefs.current[r] = el)} pointerEvents="none">
              {row === r && <Wanderer pose={pose} facing={WORKING.has(pose) ? 1 : facing} />}
            </g>
          </Fragment>
        ))}
        <Lights {...sceneProps} />
        <g className="island-shade" style={shade}>
          <Front {...sceneProps} />
        </g>
        <PlotLabels plots={plots} selected={selected} show={showLabels} scale={vb.s} level={zoom.level} />
      </g>
    </svg>
  );
  // the buttons zoom around the middle of the part that isn't covered by other UI
  const anchor = { x: -insetRight / 2 / size.w, y: (insetTop - insetBottom) / 2 / size.h };
  return (
    <>
      {scene}
      {thought && <ThoughtBubble key={thought} text={thought} over={() => walkerRefs.current[0]} insetTop={insetTop} insetRight={insetRight} insetBottom={insetBottom} />}
      {zoomable && <ZoomControls level={zoom.level} onZoom={(f) => zoom.step(f, anchor)} onReset={zoom.reset} style={{ bottom: insetBottom + 8, right: 16 + insetRight }} />}
    </>
  );
}

function PlotLabels({ plots, selected, show, scale, level }: { plots: IslandPlot[]; selected?: number | null; show?: boolean; scale: number; level: ZoomLevel }) {
  const s = scale * useZoomLevel(level);
  // Labels shrink with the scene; hide them when they'd be too small to read.
  const readable = show && s >= 0.72;
  return plots.map((p) => {
    if (!readable && selected !== p.index) return null;
    const [x, y] = plotOrigin(p.index);
    // zooming in doesn't blow them up past their normal size
    return <PlotLabel key={p.index} x={x} y={y} text={p.name} selected={selected === p.index} scale={Math.min(1, MAX_SCALE / s)} />;
  });
}

export function describePlot(s: PlotState): string {
  if (s.status === "dead") return "wilted";
  if (s.status === "fallow") return "resting soil";
  if (s.status === "ripe") return "ripe for harvest";
  return `${s.stage}, ${s.hearts} of 3 hearts${s.doneToday ? ", tended today" : ""}${s.restToday ? ", resting today" : ""}`;
}

/** Shared SVG filters. Render once near the root of the app. */
export function SvgDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id="glow-soft" x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation="1.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="cloud-blur" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>
    </svg>
  );
}
