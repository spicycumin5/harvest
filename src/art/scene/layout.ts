/** The plot grid, paths and walking routes. Every theme shares this layout. */

export type GridPt = [number, number];

export const M = 0.6; // margin around the plots
export const G = 0.36; // path between plots
export const STEP = 1 + G;
export const ISLAND = 2 * M + 3 + 2 * G; // edge length of the farm square
export const TILE_H = 0.14;

export function plotOrigin(index: number): GridPt {
  return [M + (index % 3) * STEP, M + Math.floor(index / 3) * STEP];
}

/** Centre line of the k-th path (0..3). */
export const lane = (k: number) => M + k * STEP - G / 2;

export const HOME: GridPt = [ISLAND - 0.36, ISLAND - 0.36];

/** Where the wanderer stands to tend a plot: on the path just in front of it. */
export function standAt(index: number): GridPt {
  return [M + (index % 3) * STEP + 0.62, lane(Math.floor(index / 3) + 1)];
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
export const samePoint = (a: GridPt, b: GridPt) => near(a[0], b[0]) && near(a[1], b[1]);

// Walks use the paths in front of each row and the two side paths. (Between columns the
// wanderer would have to be in front of one plot and behind its neighbour in the same row.)
const SIDES = [lane(0), lane(3)];
const FRONTS = [lane(1), lane(2), lane(3)];
const GATE: GridPt = [lane(3), HOME[1]];

const nearestVia = (lanes: number[], a: number, b: number) =>
  lanes.reduce((best, l) => (Math.abs(a - l) + Math.abs(l - b) < Math.abs(a - best) + Math.abs(best - b) ? l : best));

/** The way along the paths between any two points on them, even from the middle of a walk. */
export function routeBetween(a: GridPt, b: GridPt): GridPt[] {
  const spur = (p: GridPt) => near(p[1], HOME[1]) && p[0] > GATE[0] + 0.02;
  if (spur(a) && spur(b)) return tidy([a, b]);
  if (spur(a)) return tidy([a, ...routeBetween(GATE, b)]);
  if (spur(b)) return tidy([...routeBetween(a, GATE), b]);
  const onSide = (p: GridPt) => SIDES.some((x) => near(x, p[0]));
  if (onSide(a) && onSide(b)) {
    if (near(a[0], b[0])) return tidy([a, b]);
    const y = nearestVia(FRONTS, a[1], b[1]);
    return tidy([a, [a[0], y], [b[0], y], b]);
  }
  if (onSide(a)) return tidy([a, [a[0], b[1]], b]);
  if (onSide(b)) return tidy([a, [b[0], a[1]], b]);
  if (near(a[1], b[1])) return tidy([a, b]);
  const x = nearestVia(SIDES, a[0], b[0]);
  return tidy([a, [x, a[1]], [x, b[1]], b]);
}

/** Drop points that don't move. */
const tidy = (path: GridPt[]) => path.filter((p, i) => i === 0 || !samePoint(p, path[i - 1]));

/**
 * Which row of plots (0..2) the wanderer stands in front of. Rows after it are nearer
 * the camera, so they're drawn over the wanderer.
 */
export function rowBehind([x, y]: GridPt): number {
  if (x >= M + 2 * STEP + 1) return 2; // on the outer path, beside every plot
  const row = Math.ceil((y - M) / STEP) - 1;
  // on the far side path, the plots alongside are nearer the camera too
  return Math.min(2, Math.max(0, x <= M ? row - 1 : row));
}

export const WALK_SPEED = 2.6; // grid units per second

export function walkSeconds(path: GridPt[], speed = WALK_SPEED): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return total / speed;
}

/** The point `dist` along a path, which leg it's on, and whether that's the end. */
export function pointAlong(path: GridPt[], dist: number): { at: GridPt; leg: number; done: boolean } {
  let left = dist;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left < len) return { at: [a[0] + ((b[0] - a[0]) * left) / len, a[1] + ((b[1] - a[1]) * left) / len], leg: i - 1, done: false };
    left -= len;
  }
  return { at: path[path.length - 1], leg: Math.max(0, path.length - 2), done: true };
}
