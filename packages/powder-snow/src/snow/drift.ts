/**
 * Lying snow carried by the wind (architecture, section 4.9): the usual model for blowing sand and snow. Walking
 * downwind, the air carries a flux of snow that rises or falls towards what the wind can hold there.
 *
 * `field.flux` is the area (px²) lifted and not yet put down. On the ground it blows back in from upwind; on an
 * element it falls off the downwind end once there is enough for a crumb.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, type Air, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { columnTop, columnX, markChanged, trim } from './field';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

export const DRIFTING_WIND = 40; // px/s of average wind below which no lying snow moves
const THRESHOLD = 45; // px/s of wind below which lying snow of steepness 1 stays put
const CAPACITY = 240; // px²/s carried when the wind is REFERENCE above the threshold
const REFERENCE = 200; // px/s; capacity grows with the cube of the wind above the threshold
const MAX_CAPACITY = 900; // px²/s, so a storm cannot strip a surface at once
const LAG = 36; // px for the flux to catch up, which keeps ripples shorter than this from growing
const CREST_REACH = 8; // columns each side (24 px) that decide whether a column sticks out
const CREST_WIND = 0.6; // how much windier a crest is
const CREST_HEIGHT = 20; // px above its surroundings that counts as a full crest
const DRIFT_DEPTH = 1.4; // a drift stands this far above the natural depth, then the wind carries past it
const FIRM_SLOWNESS = 5; // pressed snow is lifted this many times slower
const MIN_CRUMB = 4; // px² collected before snow drops off an element
const PROBES = 8; // places where the wind direction is sampled
const VISIBLE = 0.001; // px; smaller changes need no repaint

export function drift(surface: Surface, dt: number, air: Air, settings: Settings, spill: Spill): void {
  const field = surface.field;
  // Bare and with nothing in the air there is nothing to lift or drop, and a page may have hundreds of such fields.
  if (!field || dt <= 0 || (field.flux === 0 && !field.depth.some((depth) => depth > 0))) return;
  const downwind = windDirection(surface, air);
  const ground = surface.kind === 'ground';
  const limit = THRESHOLD * Math.sqrt(settings.steepness);
  const catchUp = 1 - Math.exp(-CELL / LAG);
  let flux = ground ? field.flux / dt : 0;
  let largest = 0;

  for (let step = 0; step < field.columns; step++) {
    const column = downwind === 1 ? step : field.columns - 1 - step;
    const speed = Math.abs(air.speedAt(columnX(surface, column), columnTop(surface, column)));
    // Too calm to lift even off a crest, and nothing to put down: skip the look around.
    if (flux === 0 && speed * (1 + CREST_WIND) <= limit) continue;
    const wind = speed * crestAt(field, column);
    const capacity = Math.min(MAX_CAPACITY, CAPACITY * (Math.max(0, wind - limit) / REFERENCE) ** 3) * settings.drift;
    let change = (capacity - flux) * catchUp; // px²/s: positive lifts snow, negative drops it
    // A ball shelters what it stands on: nothing settles under it, and nothing is blown from under it.
    if (field.ceiling[column]! < Infinity) change = 0;
    else if (change > 0) change = liftable(field, column, change, dt);
    else change = Math.max(change, (-driftRoom(field, column) * CELL) / dt);

    const depthChange = (change * dt) / CELL;
    field.depth[column] = Math.max(0, field.depth[column]! - depthChange);
    trim(field, column);
    flux += change;
    largest = Math.max(largest, Math.abs(depthChange));
  }

  field.flux = ground ? flux * dt : field.flux + flux * dt;
  if (!ground && field.flux >= MIN_CRUMB) blowOff(surface, downwind, air, spill);
  if (largest > VISIBLE) markChanged(field);
}

/** How much stronger the wind is on what sticks out, and weaker in a hollow. */
function crestAt(field: SnowField, column: number): number {
  const first = Math.max(0, column - CREST_REACH);
  const last = Math.min(field.columns - 1, column + CREST_REACH);
  let sum = 0;
  for (let near = first; near <= last; near++) sum += height(field, near);
  const exposed = height(field, column) - sum / (last - first + 1);
  return 1 + CREST_WIND * clamp(exposed / CREST_HEIGHT, -0.5, 1);
}

/** Depth a wind-blown drift may still gain here. Without it a lee would build a tower for as long as the storm lasts. */
export function driftRoom(field: SnowField, column: number): number {
  return Math.max(0, field.cap[column]! * DRIFT_DEPTH - field.depth[column]!);
}

/** How much of the wanted flux the column can supply: at most half its snow in one call. */
function liftable(field: SnowField, column: number, wanted: number, dt: number): number {
  const perDepth = CELL / (2 * dt);
  const firm = field.firm[column]!;
  const fromLoose = Math.min(wanted, (field.depth[column]! - firm) * perDepth);
  const fromFirm = Math.min(wanted - fromLoose, firm * perDepth) / FIRM_SLOWNESS;
  return fromLoose + fromFirm;
}

function windDirection(surface: Surface, air: Air): -1 | 1 {
  const columns = surface.field!.columns;
  let sum = 0;
  for (let probe = 0; probe < PROBES; probe++) {
    const column = Math.floor(((probe + 0.5) * columns) / PROBES);
    sum += air.speedAt(columnX(surface, column), columnTop(surface, column));
  }
  return sum < 0 ? -1 : 1;
}

function blowOff(surface: Surface, downwind: -1 | 1, air: Air, spill: Spill): void {
  const field = surface.field!;
  const column = downwind === 1 ? field.columns - 1 : 0;
  const x = columnX(surface, column) + downwind * CELL;
  const y = columnTop(surface, column);
  spill(x, y, field.flux, air.speedAt(x, y));
  field.flux = 0;
}
