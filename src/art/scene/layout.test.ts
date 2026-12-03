import { describe, expect, it } from "vitest";
import { HOME, plotOrigin, pointAlong, routeBetween, standAt, walkSeconds, type GridPt } from "./layout";

const stands = Array.from({ length: 9 }, (_, i) => standAt(i));
const places: GridPt[] = [HOME, ...stands];

/** Walks a route in small steps and checks it stays on the paths, without jumps. */
function check(a: GridPt, b: GridPt) {
  const path = routeBetween(a, b);
  expect(path[0]).toEqual(a);
  expect(pointAlong(path, Infinity).at[0]).toBeCloseTo(b[0], 1);
  expect(pointAlong(path, Infinity).at[1]).toBeCloseTo(b[1], 1);
  const total = walkSeconds(path, 1);
  for (let d = 0; d <= total; d += 0.05) {
    const [x, y] = pointAlong(path, d).at;
    for (let i = 0; i < 9; i++) {
      const [px, py] = plotOrigin(i);
      if (x > px && x < px + 1 && y > py && y < py + 1) throw new Error(`${a} -> ${b} crosses plot ${i}`);
    }
  }
  return path;
}

describe("walking routes", () => {
  it("never cross a plot", () => {
    for (const a of places) for (const b of places) check(a, b);
  });

  it("can be changed in the middle of a walk", () => {
    for (const a of places)
      for (const b of places) {
        const path = routeBetween(a, b);
        const total = walkSeconds(path, 1);
        for (const t of [0.1, 0.35, 0.6, 0.9]) for (const c of places) check(pointAlong(path, total * t).at, c);
      }
  });
});
