import { useEffect, useRef, useState } from "react";
import type { EffectAction, FarmerMotion } from "../art/Island";
import type { FarmerPose } from "../art/Farmer";
import { HOME, pointAlong, routeBetween, samePoint, standAt, WALK_SPEED, walkSeconds, type GridPt } from "../art/scene/layout";
import { devNow } from "../data/useSky";
import type { PlotState } from "../game/engine";

const STROLL_SPEED = 0.9;

const between = (min: number, max: number) => min + Math.random() * (max - min);
const isNight = (hour: number) => hour >= 21 || hour < 6;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The farmer's day. They do the jobs you send them on; in between they stroll around the
 * plots, sit down for a rest, and sleep at home overnight.
 */
export function useFarmer(plotIndexes: number[]) {
  const [farmer, setFarmer] = useState<FarmerMotion>({ pose: "idle", path: [HOME], key: 0 });
  const [effect, setEffect] = useState<{ index: number; action: EffectAction; key: number } | null>(null);
  // While the farmer walks over, the plot keeps its old look; it changes when the job is done.
  const [frozen, setFrozen] = useState<Map<number, PlotState>>(new Map());
  const timers = useRef<number[]>([]);
  const motion = useRef({ path: [HOME] as GridPt[], speed: WALK_SPEED, start: 0 });
  const visits = useRef(plotIndexes);
  useEffect(() => {
    visits.current = plotIndexes;
  });

  const later = (ms: number, f: () => void) => void timers.current.push(window.setTimeout(f, ms));
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  function go(pose: FarmerPose, path: GridPt[], speed = WALK_SPEED) {
    motion.current = { path, speed, start: performance.now() };
    setFarmer((f) => ({ pose, path, speed, key: f.key + 1 }));
  }

  /** Where the farmer is right now, even mid-walk. */
  function here(): GridPt {
    const { path, speed, start } = motion.current;
    return pointAlong(path, reducedMotion() ? Infinity : ((performance.now() - start) / 1000) * speed).at;
  }

  /** Walk somewhere, then do something there. */
  function walk(to: GridPt, speed: number, then: () => void) {
    const path = routeBetween(here(), to);
    go("walk", path, speed);
    later(walkSeconds(path, speed) * 1000, then);
  }

  /** Pick the next thing to do with some free time. */
  function live() {
    timers.current = []; // the timer that got us here has fired
    const hour = devNow().getHours();
    const at = here();

    if (isNight(hour) || reducedMotion()) {
      const settle = () => {
        go(isNight(hour) ? "sleep" : "idle", [HOME]);
        later(60_000, live);
      };
      if (samePoint(at, HOME) || reducedMotion()) settle();
      else walk(HOME, STROLL_SPEED, settle);
      return;
    }

    const lazy = hour === 12 || hour === 13 || hour >= 18;
    if (Math.random() < (lazy ? 0.6 : 0.3)) {
      go("rest", [at]);
      later(between(20_000, 45_000), live);
      return;
    }
    const spots = [HOME, ...visits.current.map(standAt)].filter((p) => !samePoint(p, at));
    const to = spots[Math.floor(Math.random() * spots.length)] ?? standAt(4);
    walk(to, STROLL_SPEED, () => {
      go("idle", [to]);
      later(between(6_000, 14_000), live);
    });
  }

  useEffect(() => {
    later(isNight(devNow().getHours()) ? 0 : 4_000, live);
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Walk to the plot, do the job (with its effect on the soil), wave, and get back to the day. */
  function sendFarmer(index: number, job: EffectAction, before: PlotState) {
    stop();
    setEffect(null);
    setFrozen(new Map([[index, before]]));
    const stand = standAt(index);
    walk(stand, WALK_SPEED, () => {
      go(job === "replant" ? "plow" : job, [stand]);
      setEffect({ index, action: job, key: Date.now() });
      setFrozen(new Map());
      later(2400, () => go("wave", [stand]));
      later(3200, () => {
        setEffect(null);
        go("idle", [stand]);
      });
      later(6000, live);
    });
  }

  return { farmer, effect, frozen, sendFarmer };
}
