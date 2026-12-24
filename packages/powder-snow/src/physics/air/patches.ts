/** Snow stuck on an upright face: it holds, begins to slide, and drops. */
import { areaForRadius, radiusForArea } from '../../geometry';
import { GRAIN, type Grains, type Scene } from '../../model';
import { emitGrain } from './grain-store';

const HOLD = 1.5; // s before it starts to slide, and up to this much more again
const HOLD_SPREAD = 2;
const SLIDE_TIME = 3.5; // s of sliding before it lets go; with the longest hold well under 10 s in all
const SLIDE_ACCELERATION = 25; // px/s²
const FASTEST_SLIDE = 45; // px/s
const REACH = 4; // px from a face that still counts as on it
const DROPPED_LUMP = areaForRadius(4); // of each lump it drops as, at least

export function stepPatch(grains: Grains, i: number, dt: number, scene: Scene): void {
  const x = grains.x[i]!;
  const side = grains.vx[i]!;
  const age = (grains.age[i] = grains.age[i]! + dt);
  // From its place on the face, which does not change while it holds.
  const hold = HOLD + HOLD_SPREAD * ((x * 0.37 + grains.area[i]! * 0.11) % 1);
  const sliding = age - hold;
  if (sliding > 0) {
    grains.vy[i] = Math.min(FASTEST_SLIDE, grains.vy[i]! + SLIDE_ACCELERATION * dt);
    grains.y[i] = grains.y[i]! + grains.vy[i]! * dt;
  }
  if (sliding > SLIDE_TIME || faceNear(scene, x, grains.y[i]!, side) === null) drop(grains, i);
}

/** The x of the upright face at (x, y) that looks towards `side`, or null. Elements move and hide, and faces end. */
export function faceNear(scene: Scene, x: number, y: number, side: number): number | null {
  if (side > 0 ? x <= REACH : x >= scene.width - REACH) return y < scene.height ? (side > 0 ? 0 : scene.width) : null;
  for (const surface of scene.surfaces) {
    const face = side > 0 ? surface.x + surface.width : surface.x;
    const inset = surface.radius / 2; // nothing clings to the turn of a rounded corner
    const beside = surface.active && surface.kind !== 'ground' && Math.abs(x - face) < REACH;
    if (beside && y > surface.y + inset && y < surface.y + surface.height - inset) return face;
  }
  return null;
}

function drop(grains: Grains, i: number): void {
  const pieces = Math.min(3, Math.max(1, Math.floor(grains.area[i]! / DROPPED_LUMP)));
  const share = grains.area[i]! / pieces;
  const side = grains.vx[i]!;
  const speed = grains.vy[i]!;
  grains.kind[i] = GRAIN.lump;
  grains.area[i] = share;
  grains.vx[i] = side * 15;
  grains.age[i] = 0;
  for (let piece = 1; piece < pieces; piece++) {
    const y = grains.y[i]! - piece * radiusForArea(share);
    emitGrain(grains, grains.x[i]!, y, side * (15 + 12 * piece), speed, share, GRAIN.lump);
  }
}
