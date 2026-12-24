/** Lumps are large enough to be seen landing: one rolls on, lies where it stops, and slowly slumps into the snow. */
import { areaOfPiece, heightOf, radiusOfPiece } from '../../geometry';
import { chanceOf, clamp } from '../../math';
import { CELL, GRAIN, GRAVITY, type Grains, type Scene, type Surface } from '../../model';
import { addSnow, restingX } from '../../snow/add-and-take';
import { columnAt, columnTop, topAt } from '../../snow/field';

const SUNK = 0.4; // of its radius that a lump sinks into the snow, if that is deep enough
const ROLL_SPEED = 35; // px/s along the snow under which a lump stops
const ROLL_FRICTION = 320; // px/s²: a third of gravity, as a rough clod ploughs its own groove
const ROLL_PULL = 0.5; // of gravity down a slope that turns into speed; the rest goes into turning it
const FASTEST_TURN = 6; // rad/s; past it a clod skids, and a faster turn would only flicker
const ROLLS_FOR = 3; // s on the snow, after which it lies: between a ball and a step it would bounce for ever
const LIES_FOR = 2; // s that a lump lies as it fell, and up to this much more again, each its own time
const LIES_SPREAD = 2.5;
const SLUMPS_IN = 1.5; // s in which its radius falls to a third; the largest are gone in 4 s
const SMALLEST = 1.2; // px of radius; what is left then goes at once
const ROUNDING_REST = 1e-6; // px²; what addSnow can leave over from rounding, not from lack of room
const LONGEST = 10; // s after which it lands like a crumb: a ball stands in the way of its snow

/** How far above the snow this grain touches down: nothing for all but lumps, which lie less deep in thin snow. */
export function clearanceOf(grains: Grains, i: number, surface: Surface): number {
  if (grains.kind[i] !== GRAIN.lump && grains.kind[i] !== GRAIN.lying) return 0;
  const radius = radiusOfPiece(grains.area[i]!);
  const column = columnAt(surface, grains.x[i]!);
  return radius - Math.min(SUNK * radius, column < 0 ? 0 : heightOf(surface.field!, column));
}

/** Rolls a lump that has touched the snow, until it stops and lies. */
export function rollLump(grains: Grains, i: number, surface: Surface, dt: number): void {
  const x = grains.x[i]!;
  const speed = grains.vx[i]! + slopeAt(surface, x) * GRAVITY * ROLL_PULL * dt;
  grains.age[i] = grains.age[i]! + dt;
  const stopped = Math.abs(speed) < ROLL_SPEED || grains.age[i]! > ROLLS_FOR;
  grains.vx[i] = stopped ? 0 : speed - Math.sign(speed) * ROLL_FRICTION * dt;
  grains.vy[i] = 0;
  grains.y[i] = topAt(surface, x) - clearanceOf(grains, i, surface);
  grains.turn[i] = grains.turn[i]! + clamp(speed / radiusOfPiece(grains.area[i]!), -FASTEST_TURN, FASTEST_TURN) * dt;
  if (!stopped) return;
  grains.kind[i] = GRAIN.lying;
  grains.age[i] = 0;
}

/** How steeply the snow falls away to the right, px per px, read only where there is any: past an end is nothing. */
function slopeAt(surface: Surface, x: number): number {
  const column = columnAt(surface, x);
  const left = Math.max(0, column - 1);
  const right = Math.min(surface.field!.columns - 1, column + 1);
  return right > left ? (columnTop(surface, right) - columnTop(surface, left)) / ((right - left) * CELL) : 0;
}

/**
 * One step of a lump at rest. It never rises: snow that comes to lie on it buries it. After a while it slumps, each
 * lump in its own time, and its snow stays where it was. One that has no snow left has area 0.
 */
export function stepLying(grains: Grains, i: number, dt: number, scene: Scene, steepness: number): void {
  const surface = surfaceUnder(grains, i, scene);
  if (!surface) {
    grains.kind[i] = GRAIN.lump; // what it lay on has gone: it falls
    return;
  }
  const age = (grains.age[i] = grains.age[i]! + dt);
  if (age > LIES_FOR + LIES_SPREAD * chanceOf(grains.turn[i]!)) slump(grains, i, surface, dt, steepness);
  grains.y[i] = Math.max(grains.y[i]!, topAt(surface, grains.x[i]!) - clearanceOf(grains, i, surface));
  if (age > LONGEST) grains.kind[i] = GRAIN.fine;
}

/** The snow that a lump lies on or in, if it still touches any. */
function surfaceUnder(grains: Grains, i: number, scene: Scene): Surface | undefined {
  const x = grains.x[i]!;
  const y = grains.y[i]!;
  const foot = y + radiusOfPiece(grains.area[i]!) + 1; // a px of slack for snow that is still settling
  return scene.surfaces.find((surface) => {
    const column = surface.active ? columnAt(surface, x) : -1;
    return column >= 0 && columnTop(surface, column) <= foot && surface.y + surface.field!.base[column]! >= y;
  });
}

/** Lets some of a lump down into the snow round it, about its own width to each side. */
function slump(grains: Grains, i: number, surface: Surface, dt: number, steepness: number): void {
  const area = grains.area[i]!;
  const radius = radiusOfPiece(area);
  const given = radius < SMALLEST ? area : area - areaOfPiece(radius * Math.exp(-dt / SLUMPS_IN));
  const refused = addSnow(surface, restingX(surface, grains.x[i]!, steepness), given, 2 * radius, true);
  grains.area[i] = given === area && refused < ROUNDING_REST ? 0 : area - given + refused;
}
