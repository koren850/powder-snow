/** Lumps are large enough to be seen landing: one rolls on, lies a moment and slumps into the snow. */
import { areaForRadius, radiusForArea } from '../../geometry';
import { GRAIN, GRAVITY, type Grains, type Surface } from '../../model';
import { addSnow, restingX, topAt } from '../../snow/field';

const SEATED = 0.6; // of its radius: how far above the snow the middle of a lying lump is
const ROLL_SPEED = 35; // px/s along the snow under which a lump stops
const ROLL_FRICTION = 320; // px/s²: a third of gravity, as a rough clod ploughs its own groove
const ROLL_PULL = 0.5; // of gravity down a slope that turns into speed; the rest goes into turning it
const LIES_FOR = 0.6; // s of age before a lump that has stopped begins to slump: long enough to be seen
const SLUMPS = 18; // px/s of radius lost: a chunk of 10 px is gone in a third of a second, a big one in a second
const SMALLEST = 3; // px of radius; what is left then lands whole
const LONGEST = 4; // s of age after which what is left lands like any crumb
const SLUMP_REACH = 90; // px to each side that a slumping lump's snow runs: any less and it rides up on its own pile

/** How far above the snow this grain touches down: nothing for all but lumps. */
export function liftOf(grains: Grains, i: number): number {
  return grains.kind[i] === GRAIN.lump ? SEATED * radiusForArea(grains.area[i]!) : 0;
}

/** Half the width a lump's snow covers when it lands, or it would stand up as a spike. */
export function spreadOf(grains: Grains, i: number): number {
  return grains.kind[i] === GRAIN.lump ? SLUMP_REACH : 0;
}

/** Returns true if the lump stays a grain for now, false if it is to land like a crumb. */
export function landLump(grains: Grains, i: number, surface: Surface, dt: number, steepness: number): boolean {
  const x = grains.x[i]!;
  const age = grains.age[i]!;
  if (age > LONGEST) return false;

  const slope = (topAt(surface, x + 3) - topAt(surface, x - 3)) / 6; // y grows downwards
  const speed = grains.vx[i]! + slope * GRAVITY * ROLL_PULL * dt;
  const stopped = Math.abs(speed) < ROLL_SPEED;
  grains.vx[i] = stopped ? 0 : speed - Math.sign(speed) * ROLL_FRICTION * dt;
  grains.vy[i] = 0;
  if (stopped && age > LIES_FOR && !slump(grains, i, surface, dt, steepness)) return false;
  grains.y[i] = topAt(surface, x) - liftOf(grains, i);
  return true;
}

/** Gives some of a lying lump to the snow under it. False once too little is left to be seen. */
function slump(grains: Grains, i: number, surface: Surface, dt: number, steepness: number): boolean {
  const area = grains.area[i]!;
  const radius = radiusForArea(area) - SLUMPS * dt;
  if (radius <= SMALLEST) return false;
  const given = area - areaForRadius(radius);
  const refused = addSnow(surface, restingX(surface, grains.x[i]!, steepness), given, spreadOf(grains, i));
  grains.area[i] = area - given + refused;
  return true;
}
