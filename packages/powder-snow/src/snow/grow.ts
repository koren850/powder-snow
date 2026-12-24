/**
 * Snow piling up over time (architecture, section 4.11). Each column follows d' = rate * (1 - d / cap) ^ slowing,
 * which is solved exactly, so one long step (catching up after a hidden tab) equals many short ones.
 */
import { heightOf } from '../geometry';
import { CELL, type Settings, type Surface } from '../model';
import { markChanged } from './field';

const SURFACE_START = 14; // s before the first snow settles on an element, as measured
const SURFACE_RATE = 0.443 / 85; // share of the cap per second when bare; fitted to the measured depths
const SURFACE_SLOWING = 2.5; // quick at first, then ever slower
const GROUND_START = 420; // s; the ground starts between 5 and 10 minutes after opening
const GROUND_RAMP = 300; // s for ground snowfall to reach its full rate
const GROUND_RATE = 0.129 / 190; // share of the cap per second when bare
const GROUND_SLOWING = 0.25; // the ground keeps gaining almost steadily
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

  let created = 0;
  for (let column = 0; column < field.columns; column++) {
    const cap = field.cap[column]!;
    // By height, so that a packed track fills in again like dug snow.
    const depth = heightOf(field, column);
    if (depth >= cap) continue;
    const missing = 1 - depth / cap;
    const power = Math.max(0, missing ** (1 - slowing) + (slowing - 1) * progress);
    const grown = cap * (1 - power ** (1 / (1 - slowing)));
    const added = Math.min(grown, field.ceiling[column]!) - depth;
    if (added <= 0) continue;
    field.depth[column]! += added;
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
