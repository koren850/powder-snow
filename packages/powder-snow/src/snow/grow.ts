/**
 * Snow piling up over time (architecture, section 4.11). In the open each column follows
 * d' = rate * (1 - d / cap) ^ slowing, which is solved exactly, so one long step (catching up after a hidden tab)
 * equals many short ones. An end or an element above limits that depth, but only as the snow comes near.
 */
import { heightOf } from '../geometry';
import { CELL, type Settings, type SnowField, type Surface } from '../model';
import { GROUND_DEPTH, lying, openDepth, SURFACE_DEPTH } from './capacity';
import { isCovered } from './around-balls';
import { markChanged } from './field';

const SURFACE_START = 14; // s before the first snow settles on an element, as measured
const SURFACE_RATE = 0.443 / 85; // share of the cap per second when bare; fitted to the measured depths
const SURFACE_SLOWING = 2.5; // quick at first, then ever slower
const GROUND_START = 420; // s; the ground starts between 5 and 10 minutes after opening
const GROUND_RAMP = 300; // s for ground snowfall to reach its full rate
const GROUND_RATE = 0.129 / 190; // share of the cap per second when bare
const GROUND_SLOWING = 0.25; // the ground keeps gaining almost steadily
const GROUND_COVER = 0.4; // of the depth on elements that `coverWith` lays on the ground: a first layer
const MOST_COVER = 0.95; // of what a pile can hold in the end
const BOWL = 1; // px that set snow may rise per px away from the top of a ball, so that it is not left in a shaft
const STORM_BOOST = 2; // a full storm snows three times as hard

/** `age` is the world's age at the end of this interval of `dt` seconds. Returns the area created. */
export function grow(surface: Surface, dt: number, age: number, settings: Settings): number {
  const field = surface.field;
  if (!field) return 0;
  const ground = surface.kind === 'ground';
  const seconds = ground
    ? rampedSeconds(age - GROUND_START) - rampedSeconds(age - dt - GROUND_START)
    : Math.max(0, age - Math.max(SURFACE_START, age - dt));
  const slowing = ground ? GROUND_SLOWING : SURFACE_SLOWING;
  const rate = ground ? GROUND_RATE : SURFACE_RATE;
  const progress = seconds * rate * settings.growth * (1 + STORM_BOOST * settings.storm);
  if (progress <= 0) return 0;

  const most = field.hold > 0 ? roundBalls(field) : null;
  let created = 0;
  for (let column = 0; column < field.columns; column++) {
    const cap = field.cap[column]!;
    // By height, so that a packed track fills in again like dug snow.
    const depth = heightOf(field, column);
    if (depth >= cap) continue;
    const open = openDepth(field, column, cap);
    const missing = 1 - openDepth(field, column, depth) / open;
    if (missing <= 0) continue;
    const power = Math.max(0, missing ** (1 - slowing) + (slowing - 1) * progress);
    const grown = lying(field, column, open * (1 - power ** (1 / (1 - slowing))));
    const goal = isCovered(field, column) ? grown : Math.min(grown, field.ceiling[column]!);
    const added = Math.min(goal, most?.[column] ?? Infinity) - depth;
    if (added <= 0) continue;
    field.depth[column]! += added;
    created += added * CELL;
  }
  if (created > 0) markChanged(field);
  return created;
}

/** How high set snow may grow in each column. Loose snow slides down to a ball by itself; this would stand round it. */
function roundBalls({ columns, ceiling, roof }: SnowField): Float64Array {
  const most = Float64Array.from(ceiling, (under, column) =>
    under === Infinity ? Infinity : Math.max(under, roof[column]!),
  );
  const step = BOWL * CELL;
  for (let column = 1; column < columns; column++) most[column] = Math.min(most[column]!, most[column - 1]! + step);
  for (let column = columns - 2; column >= 0; column--)
    most[column] = Math.min(most[column]!, most[column + 1]! + step);
  return most;
}

/**
 * Snow as deep as if it had fallen until it lay `depth` px deep on open elements, and a share of that on the ground,
 * where it starts later. Returns the area created.
 */
export function coverWith(surface: Surface, depth: number, settings: Settings): number {
  const field = surface.field;
  if (!field || depth <= 0) return 0;
  const deepest =
    surface.kind === 'ground' ? GROUND_DEPTH * settings.groundDepth : SURFACE_DEPTH * settings.surfaceDepth;
  const goal = surface.kind === 'ground' ? GROUND_COVER * depth : depth;
  // All columns gather at the same share of what each can hold in the open.
  const share = deepest > 0 ? Math.min(MOST_COVER, goal / deepest) : 0;
  let created = 0;
  for (let column = 0; column < field.columns; column++) {
    const cap = field.cap[column]!;
    const wanted = cap > 0 ? lying(field, column, share * openDepth(field, column, cap)) : 0;
    const added = Math.min(wanted, field.ceiling[column]!) - heightOf(field, column);
    if (added <= 0) continue;
    field.depth[column]! += added;
    field.bonded[column]! += added; // it has lain there for a while
    created += added * CELL;
  }
  if (created > 0) markChanged(field);
  return created;
}

/** Seconds of full-rate snowfall in the first `elapsed` seconds of a fall that starts gently. */
function rampedSeconds(elapsed: number): number {
  if (elapsed <= 0) return 0;
  if (elapsed < GROUND_RAMP) return (elapsed * elapsed) / (2 * GROUND_RAMP);
  return elapsed - GROUND_RAMP / 2;
}
