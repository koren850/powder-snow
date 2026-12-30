/**
 * Lying snow carried by the wind (architecture, section 4.9): the usual model for blowing sand and snow. Walking
 * downwind, the air carries a flux of snow that rises or falls towards what the wind can hold there.
 *
 * `field.flux` is the area (px²) lifted and not yet put down in a calm. It falls off an element's downwind end once
 * there is enough for a crumb.
 *
 * In a wind that blows, the air arrives already carrying all it can, from snow upwind of the page: what arrives is
 * booked as created, and what it carries off the downwind end leaves as lost. In a calm, when only a passing pointer stirs the
 * snow, the ground takes back upwind what it sent off downwind and nothing arrives.
 */
import { heightOf } from '../geometry';
import { clamp, smoothstep } from '../math';
import { CELL, type Air, type Ledger, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { columnTop, columnX, markChanged, ownHeights, trim } from './field';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

const DRIFTING_WIND = 40; // px/s of average wind below which no lying snow moves
const THRESHOLD = 45; // px/s of wind below which lying snow of steepness 1 stays put
const CAPACITY = 240; // px²/s carried when the wind is REFERENCE above the threshold
const REFERENCE = 200; // px/s; capacity grows with the cube of the wind above the threshold
const MAX_CAPACITY = 900; // px²/s in the open, so a storm cannot strip a surface at once,
const CREST_CAPACITY = 2.5; // and at most this many times as much over what sticks out
const LAG = 36; // px for the flux to catch up, which keeps ripples shorter than this from growing
const CREST_REACH = 8; // columns each side (24 px) that decide whether a column sticks out
const CREST_WIND = 0.6; // how much windier a crest is
const CREST_HEIGHT = 20; // px above its surroundings that counts as a full crest
// Wind also speeds up over a broad hill, by about twice its height over its half-length (Jackson and Hunt 1975). That is
// what keeps a drift behind a box from growing as long as the storm lasts.
const HILL_REACH = 50; // columns each side (150 px) that count as round the hill
const HILL_WIND = 2;
const FASTEST_ON_HILL = 1; // times the open wind that a hill adds at most
// Air cannot follow a surface that drops away more steeply than 10 to 12 degrees (Tabler 2003): it leaves the crest
// on about that line, and the snow it carried falls into the still air underneath.
const SEPARATION = 0.2; // drop per px of that line: tan 11 degrees
const SEPARATION_SLACK = 1; // px under the line that still counts as in the wind, so that ripples cast no lee
const SEPARATION_DEPTH = 5; // px under the line at which the air is still
// The share of its load that still air under that line lets fall. Some is flung clean over it; with all of it caught,
// the air came down empty and dug a trench behind every drift.
const TRAPPED = 0.5;
// Where the air comes down again it takes up snow gently: it needs some way to get going, 0.5 to 1 m in snow. At once,
// it dug a trench behind every drift.
const WAKE_LENGTH = 150; // px
const DRIFT_DEPTH = 1.4; // a drift stands this far above the natural depth, then the wind carries past it
// The wind goes round a ball or a snowman, not only over it, and so leaves a low tail of snow behind it that runs out
// along that same line, where a wall would have a drift nearly up to its top (Tabler 2003).
const LEE_HEIGHT = 0.25; // of the height of that line above the snow in the open, chosen by eye
const FIRM_SLOWNESS = 5; // pressed snow is lifted this many times slower
const MIN_CRUMB = 4; // px² collected before snow drops off an element
const PROBES = 8; // places where the wind direction is sampled
const VISIBLE = 0.001; // px; smaller changes need no repaint

/** Whether the average wind is strong enough to carry snow, and so to bring some with it. */
export function isBlowing(air: Air, settings: Settings): boolean {
  return settings.drift > 0 && Math.abs(air.average) > DRIFTING_WIND;
}

export function drift(surface: Surface, dt: number, air: Air, settings: Settings, spill: Spill, ledger: Ledger): void {
  const field = surface.field;
  // Bare or in still air, and with nothing in the air, there is nothing to lift or drop: a page may have hundreds of
  // such fields.
  if (!field || dt <= 0) return;
  if (field.flux === 0 && (air.still || !field.depth.some((depth) => depth > 0))) {
    field.passing.fill(0); // or spindrift would go on streaming off a surface that has been cleared
    return;
  }
  const downwind = windDirection(surface, air);
  const ground = surface.kind === 'ground';
  const blowing = isBlowing(air, settings);
  const limit = THRESHOLD * Math.sqrt(settings.steepness);
  const catchUp = 1 - Math.exp(-CELL / LAG);
  let inflow = 0; // px²/s
  if (blowing) {
    const upwind = downwind === 1 ? 0 : field.columns - 1;
    const speed = Math.abs(air.speedAt(columnX(surface, upwind), columnTop(surface, upwind)));
    inflow = capacityOf(speed, 1, limit, settings);
    ledger.created += inflow * dt;
    if (ground) {
      ledger.lost += field.flux; // left over from a calm
      field.flux = 0;
    }
  }
  // Worked out where the first snow moves: in still air none does.
  let near: Float64Array | null = null;
  let wide: Float64Array | null = null;
  let flux = blowing ? inflow : ground ? field.flux / dt : 0;
  let separation = -Infinity; // height of the line along which the air has left the surface
  let lee = -Infinity; // height of the same line behind balls
  let open = 0; // height of the last snow in the open
  let wake = 0; // share of its lifting that the air has yet to get back after that
  let largest = 0;
  const half = Math.max(surface.width / 2, HILL_REACH * CELL);

  for (let step = 0; step < field.columns; step++) {
    const column = downwind === 1 ? step : field.columns - 1 - step;
    const depth = height(field, column);
    const top = depth - field.base[column]!;
    separation = Math.max(separation - SEPARATION * CELL, top);
    lee -= SEPARATION * CELL;
    if (field.ceiling[column]! < Infinity) {
      lee = Math.max(lee, field.roof[column]! - field.base[column]!);
    } else if (lee <= open) [lee, open] = [-Infinity, top];
    const speed = Math.abs(air.speedAt(columnX(surface, column), columnTop(surface, column)));
    field.passing[column] = flux;
    // Too calm to lift even off a crest, and nothing to put down: skip the look around.
    if (flux === 0 && speed * (1 + CREST_WIND + FASTEST_ON_HILL) <= limit) continue;
    if (!near || !wide) {
      const heights = ownHeights(field);
      near = averagesWithin(heights, CREST_REACH);
      wide = averagesWithin(heights, HILL_REACH);
    }
    // The snow on an element is itself a hill that the air has to climb, fastest from the middle on.
    const raised = ground ? 0 : ((HILL_WIND * depth) / half) * Math.min(1, (step * CELL) / half);
    let capacity = capacityOf(speed, crestAt(depth, near[column]!, wide[column]!, raised), limit, settings);
    if (blowing) {
      const still = TRAPPED * smoothstep(SEPARATION_SLACK, SEPARATION_DEPTH, separation - top);
      wake = Math.max(still, wake - CELL / WAKE_LENGTH);
      capacity *= 1 - still;
    }
    let change = (capacity - flux) * catchUp; // px²/s: positive lifts snow, negative drops it
    // A ball shelters what it stands on: nothing settles under it, and nothing is blown from under it.
    if (field.ceiling[column]! < Infinity) change = 0;
    else if (change > 0) change = liftable(field, column, change * (1 - wake), dt);
    else {
      const inLee = lee > open ? open + LEE_HEIGHT * (lee - open) - top : Infinity; // px of room in the lee of a ball
      change = Math.max(change, (-Math.min(driftRoom(field, column), Math.max(0, inLee)) * CELL) / dt);
    }

    const depthChange = (change * dt) / CELL;
    field.depth[column] = Math.max(0, field.depth[column]! - depthChange);
    trim(field, column);
    flux += change;
    largest = Math.max(largest, Math.abs(depthChange));
  }

  // Snow this fine sinks so slowly that a wind carries it off the page before it comes down.
  if (blowing) ledger.lost += flux * dt;
  else field.flux = flux * dt + (ground ? 0 : field.flux);
  if (!ground && field.flux >= MIN_CRUMB) blowOff(surface, downwind, air, spill);
  if (largest > VISIBLE) markChanged(field);
}

/** The flux, px²/s, that wind of this speed holds where it blows `crest` times as fast. */
function capacityOf(wind: number, crest: number, limit: number, settings: Settings): number {
  const most = MAX_CAPACITY * clamp(crest ** 3, 1, CREST_CAPACITY);
  return Math.min(most, CAPACITY * (Math.max(0, wind * crest - limit) / REFERENCE) ** 3) * settings.drift;
}

/** How much stronger the wind is on what sticks out, and weaker in a hollow. `raised` is the share a whole pile adds. */
function crestAt(top: number, near: number, wide: number, raised: number): number {
  const crest = clamp((top - near) / CREST_HEIGHT, -0.5, 1);
  const hill = (HILL_WIND * (top - wide)) / (HILL_REACH * CELL);
  return 1 + CREST_WIND * crest + clamp(Math.max(hill, raised), 0, FASTEST_ON_HILL);
}

/** The average height of the snow within `reach` columns of each column. */
function averagesWithin(heights: Float64Array, reach: number): Float64Array {
  const averages = new Float64Array(heights.length);
  let sum = 0;
  let first = 0;
  let end = 0;
  for (let column = 0; column < heights.length; column++) {
    for (; end <= column + reach && end < heights.length; end++) sum += heights[end]!;
    for (; first < column - reach; first++) sum -= heights[first]!;
    averages[column] = sum / (end - first);
  }
  return averages;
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
