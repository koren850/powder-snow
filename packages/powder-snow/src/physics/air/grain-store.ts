/** Where grains are kept: a fixed number of places, so that nothing is allocated in flight. */
import { chanceOf } from '../../math';
import { GRAIN, STEP, type Grains } from '../../model';

/** Px² of snow in the largest crumb of spray that is drawn as large as it is. */
export const LARGEST_SPRAY = 20;
const LARGEST_PIECE = 260; // px²: about 13 px across, as the largest lumps of a broken ball
const FAR = 1e12; // px², beyond any page: only when every grain is full does its size decide

export function createGrains(capacity: number): Grains {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    previousX: new Float32Array(capacity),
    previousY: new Float32Array(capacity),
    area: new Float64Array(capacity),
    kind: new Uint8Array(capacity),
    age: new Float32Array(capacity),
    splashX: new Float32Array(capacity),
    splashY: new Float32Array(capacity),
    turn: new Float32Array(capacity),
  };
}

/** Puts a grain in the air. Returns its place, or -1 if another one took the snow. */
export function emitGrain(
  grains: Grains,
  x: number,
  y: number,
  vx: number,
  vy: number,
  area: number,
  kind: number = GRAIN.spray,
): number {
  if (area <= 0) return -1;
  if (grains.count === grains.x.length) {
    // No free place: the nearest crumb takes the snow along, so none is lost and it stays close by. It is then as
    // dense and as large to see as its snow, or a whole heap would vanish into a dot and land out of nowhere.
    const i = nearest(grains, x, y, area);
    grains.area[i] = grains.area[i]! + area;
    if (grains.kind[i] === GRAIN.spray && grains.area[i]! > LARGEST_SPRAY) grains.kind[i] = GRAIN.fine;
    return -1;
  }
  const i = grains.count++;
  grains.x[i] = x;
  grains.y[i] = y;
  grains.vx[i] = vx;
  grains.vy[i] = vy;
  grains.previousX[i] = x - vx * STEP;
  grains.previousY[i] = y - vy * STEP;
  grains.area[i] = area;
  grains.kind[i] = kind;
  grains.age[i] = 0;
  grains.turn[i] = 2 * Math.PI * chanceOf(area);
  return i;
}

/** Moves the last grain into place `i`. */
export function removeGrain(grains: Grains, i: number): void {
  const last = --grains.count;
  grains.x[i] = grains.x[last]!;
  grains.y[i] = grains.y[last]!;
  grains.vx[i] = grains.vx[last]!;
  grains.vy[i] = grains.vy[last]!;
  grains.previousX[i] = grains.previousX[last]!;
  grains.previousY[i] = grains.previousY[last]!;
  grains.area[i] = grains.area[last]!;
  grains.kind[i] = grains.kind[last]!;
  grains.age[i] = grains.age[last]!;
  grains.splashX[i] = grains.splashX[last]!;
  grains.splashY[i] = grains.splashY[last]!;
  grains.turn[i] = grains.turn[last]!;
}

/** The nearest grain that `area` more leaves small enough to be one piece, or else the smallest of all. */
function nearest(grains: Grains, x: number, y: number, area: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < grains.count; i++) {
    const size = grains.area[i]! + area;
    const distance = size > LARGEST_PIECE ? FAR + size : (grains.x[i]! - x) ** 2 + (grains.y[i]! - y) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}
