/** Where grains are kept: a fixed number of places, so that nothing is allocated in flight. */
import { GRAIN, type Grains } from '../../model';

export function createGrains(capacity: number): Grains {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    area: new Float32Array(capacity),
    kind: new Uint8Array(capacity),
    age: new Float32Array(capacity),
  };
}

export function emitGrain(
  grains: Grains,
  x: number,
  y: number,
  vx: number,
  vy: number,
  area: number,
  kind: number = GRAIN.spray,
): void {
  if (area <= 0) return;
  if (grains.count === grains.x.length) {
    // No free place: the nearest crumb takes the snow along, so none is lost and it stays close by.
    const i = nearest(grains, x, y);
    grains.area[i] = grains.area[i]! + area;
    return;
  }
  const i = grains.count++;
  grains.x[i] = x;
  grains.y[i] = y;
  grains.vx[i] = vx;
  grains.vy[i] = vy;
  grains.area[i] = area;
  grains.kind[i] = kind;
  grains.age[i] = 0;
}

/** Moves the last grain into place `i`. */
export function removeGrain(grains: Grains, i: number): void {
  const last = --grains.count;
  grains.x[i] = grains.x[last]!;
  grains.y[i] = grains.y[last]!;
  grains.vx[i] = grains.vx[last]!;
  grains.vy[i] = grains.vy[last]!;
  grains.area[i] = grains.area[last]!;
  grains.kind[i] = grains.kind[last]!;
  grains.age[i] = grains.age[last]!;
}

function nearest(grains: Grains, x: number, y: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < grains.count; i++) {
    const distance = (grains.x[i]! - x) ** 2 + (grains.y[i]! - y) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}
