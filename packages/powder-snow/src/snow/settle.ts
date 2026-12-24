/** Sharp crests crumble, snow drops off ends, and the top slowly smooths itself (architecture, section 4.10). */
import { CELL, STEP, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { columnTop, columnX, markChanged } from './field';
import { flow, speedAt } from './flow';

const LOOSE_SLOPE = 0.9; // rise per px that loose snow can stand at
const FIRM_SLOPE = 2.5; // pressed snow stands as walls, so ball tracks stay
const SLIDE_SHARE = 0.25; // of the excess moved per pass: fast, without sloshing back
const FIRM_WHEN_LOOSE_BELOW = 1; // px of loose snow under which a column counts as pressed
const CREST = 0.15; // px a column may stand above the line between its neighbours, so crests stay round
const WIDE_REACH = 4; // columns (12 px): spreads a crumbling crest faster than neighbour by neighbour
const SETTLED = 0.05; // px of excess too small to see; less than this is left alone
const MIN_CRUMB = 3; // px²; smaller amounts hang on, so the ends do not shed a stream of dust
const CREST_SPEED = 60; // px/s; how fast a crest crumbles under gravity 1, so that it never outruns a fall
const SPILL_SPEED = 15; // px/s outwards as snow tips off an end
const CREEP = 2; // px²/s of diffusion: small bumps go in seconds, broad hills stay

/**
 * One step of lying snow in motion: slides run, sharp crests crumble, and snow past an end falls off. `portion` is
 * how much of 1/30 s passes: the world takes half on every step, because a face that moved on every second one
 * flickered. Rests `field.awake` once nothing moves, the ends included.
 */
export function slide(surface: Surface, settings: Settings, spill: Spill, portion = 1, checkEnds = true): void {
  const field = surface.field;
  if (!field || !field.awake) return;
  const dt = portion * 2 * STEP;
  let moved = flow(field, settings, dt);
  const most = CREST_SPEED * Math.sqrt(settings.gravity) * dt;
  moved = roundAllCrests(field, settings.steepness, portion, most) || moved;
  // Crumbs fall from the ends less often than snow slides, or they would be smaller and more.
  if (checkEnds) moved = tipOffEnds(surface, settings, spill) || moved;
  if (moved) field.version++;
  else if (checkEnds) field.awake = false;
}

/**
 * The same settling with no time to watch it in, for snow that is piled ahead: two passes in opposite directions, so
 * that snow moves alike to both sides.
 */
export function relax(surface: Surface, settings: Settings, spill: Spill): void {
  const field = surface.field;
  if (!field || !field.awake) return;
  let moved = false;
  for (let column = 0; column < field.columns - 1; column++) {
    moved = level(field, column, settings.steepness) || moved;
    moved = roundCrests(field, column, settings.steepness, 1, Infinity) || moved;
  }
  for (let column = field.columns - 2; column >= 0; column--) {
    moved = level(field, column, settings.steepness) || moved;
    moved = roundCrests(field, column, settings.steepness, 1, Infinity) || moved;
  }
  moved = tipOffEnds(surface, settings, spill) || moved;
  if (moved) field.version++;
  else field.awake = false;
}

export function creep(surface: Surface, dt: number): void {
  const field = surface.field;
  if (!field) return;
  const { depth, firm, ceiling } = field;
  const share = Math.min(0.25, (CREEP * dt) / (CELL * CELL)); // above 0.25 diffusion overshoots
  let inflow = 0;
  let largest = 0;
  for (let column = 0; column < field.columns; column++) {
    let outflow = 0;
    if (column < field.columns - 1) {
      outflow = share * (depth[column]! - depth[column + 1]!);
      // Half the room, because a column can be fed from both sides at once.
      const receiver = outflow > 0 ? column + 1 : column;
      const room = Math.max(0, ceiling[receiver]! - depth[receiver]!) / 2;
      outflow = Math.sign(outflow) * Math.min(Math.abs(outflow), room);
    }
    depth[column]! += inflow - outflow;
    firm[column] = Math.min(firm[column]!, depth[column]!);
    largest = Math.max(largest, Math.abs(outflow));
    inflow = outflow;
  }
  if (largest > SETTLED / 10) field.version++;
}

/** Slides snow between a column and the next if the step between them is too steep. */
function level(field: SnowField, column: number, steepness: number): boolean {
  const { depth } = field;
  const difference = depth[column]! - depth[column + 1]!;
  const high = difference > 0 ? column : column + 1;
  const low = difference > 0 ? column + 1 : column;
  const excess = Math.abs(difference) - reposeStep(field, high, steepness);
  if (excess <= SETTLED) return false;
  return move(field, high, low, excess * SLIDE_SHARE) > 0;
}

function roundAllCrests(field: SnowField, steepness: number, portion: number, most: number): boolean {
  let moved = false;
  for (let column = 0; column < field.columns - 1; column++) {
    moved = roundCrests(field, column, steepness, portion, most) || moved;
  }
  for (let column = field.columns - 2; column >= 0; column--) {
    moved = roundCrests(field, column, steepness, portion, most) || moved;
  }
  return moved;
}

/** Rounds a crest at two widths: the wider one reshapes a big heap quickly, the narrow one removes its point. */
function roundCrests(field: SnowField, column: number, steepness: number, portion: number, most: number): boolean {
  const wide = roundCrest(field, column, WIDE_REACH, steepness, portion, most);
  return roundCrest(field, column, 1, steepness, portion, most) || wide;
}

/**
 * Loose snow bent more sharply than a soft mound, over `reach` columns each side, crumbles outwards, to the sides that
 * are lower, `most` px at a time. Never to a higher side: that lifted the top of a cliff above where it began.
 */
function roundCrest(
  field: SnowField,
  column: number,
  reach: number,
  steepness: number,
  portion: number,
  most: number,
): boolean {
  if (column < reach || column >= field.columns - reach) return false;
  const { depth, firm } = field;
  const here = depth[column]!;
  const loose = here - firm[column]!;
  if (loose < FIRM_WHEN_LOOSE_BELOW) return false;
  // A parabola bends with the square of the distance, so a wider look allows that much more.
  const allowed = CREST * steepness * reach * reach; // wet snow holds a sharper crest than powder
  const left = depth[column - reach]!;
  const right = depth[column + reach]!;
  const excess = here - (left + right) / 2 - allowed;
  if (excess <= SETTLED) return false;
  const half = Math.min((Math.min(excess, loose) / 4) * portion, most);
  let moved = 0;
  if (left < here - SETTLED) moved += move(field, column, column - reach, half);
  if (right < here - SETTLED) moved += move(field, column, column + reach, half);
  return moved > 0;
}

/** Moves depth from one column to another, as far as the ceiling there allows. Returns the depth moved. */
function move(field: SnowField, from: number, to: number, amount: number): number {
  const { depth, firm, ceiling } = field;
  const moved = Math.min(amount, depth[from]!, ceiling[to]! - depth[to]!);
  if (moved <= 0) return 0;
  depth[from]! -= moved;
  depth[to]! += moved;
  firm[from] = Math.min(firm[from]!, depth[from]!);
  return moved;
}

function tipOffEnds(surface: Surface, settings: Settings, spill: Spill): boolean {
  const field = surface.field!;
  if (surface.kind === 'ground') return false; // it has walls
  const { steepness } = settings;
  const last = field.columns - 1;
  const left = tipOff(surface, 0, -1, steepness, speedAt(field, settings, 0), spill);
  return tipOff(surface, last, 1, steepness, speedAt(field, settings, last - 1), spill) || left;
}

/** Snow standing too steeply over an end of an element falls off as a crumb, with the speed of a slide behind it. */
function tipOff(
  surface: Surface,
  column: number,
  outwards: -1 | 1,
  steepness: number,
  speed: number,
  spill: Spill,
): boolean {
  const field = surface.field!;
  const excess = field.depth[column]! - reposeStep(field, column, steepness);
  const area = excess * SLIDE_SHARE * CELL;
  if (area < MIN_CRUMB) return false;
  field.depth[column]! -= area / CELL;
  field.firm[column] = Math.min(field.firm[column]!, field.depth[column]!);
  const y = columnTop(surface, column);
  spill(columnX(surface, column) + outwards * CELL, y, area, outwards * Math.max(SPILL_SPEED, speed));
  markChanged(field);
  return true;
}

/** The largest step, px, that may stand between this column and a lower neighbour. */
function reposeStep(field: SnowField, column: number, steepness: number): number {
  const loose = field.depth[column]! - field.firm[column]!;
  const slope = loose < FIRM_WHEN_LOOSE_BELOW ? FIRM_SLOPE : LOOSE_SLOPE;
  return slope * steepness * CELL;
}
