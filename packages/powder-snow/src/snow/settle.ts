/** Steep snow slides, sharp crests crumble, and the top slowly smooths itself (architecture, section 4.10). */
import { CELL, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { columnTop, columnX, markChanged } from './field';

const LOOSE_SLOPE = 0.9; // rise per px that loose snow can stand at
const FIRM_SLOPE = 2.5; // pressed snow stands as walls, so ball tracks stay
const SLIDE_SHARE = 0.25; // of the excess moved per pass: fast, without sloshing back
const FIRM_WHEN_LOOSE_BELOW = 1; // px of loose snow under which a column counts as pressed
const CREST = 0.15; // px a column may stand above the line between its neighbours, so crests stay round
const WIDE_REACH = 4; // columns (12 px): spreads a crumbling crest faster than neighbour by neighbour
const SETTLED = 0.05; // px of excess too small to see; less than this is left alone
const MIN_CRUMB = 3; // px²; smaller amounts hang on, so the ends do not shed a stream of dust
const SPILL_SPEED = 15; // px/s outwards as snow tips off an end
const CREEP = 2; // px²/s of diffusion: small bumps go in seconds, broad hills stay

/**
 * Two passes in opposite directions, so that snow slides alike to both sides. `portion` of the usual amount is moved:
 * the world moves half on every step, because all of it on every second step, or one pass a step, made a ploughed heap
 * change shape back and forth. Rests `field.awake` once nothing moves, the ends included.
 */
export function slide(surface: Surface, settings: Settings, spill: Spill, portion = 1, checkEnds = true): void {
  const field = surface.field;
  if (!field || !field.awake) return;
  let moved = false;
  for (let column = 0; column < field.columns - 1; column++) {
    moved = level(field, column, settings.steepness, portion) || moved;
    moved = roundCrests(field, column, settings.steepness, portion) || moved;
  }
  for (let column = field.columns - 2; column >= 0; column--) {
    moved = level(field, column, settings.steepness, portion) || moved;
    moved = roundCrests(field, column, settings.steepness, portion) || moved;
  }
  // Crumbs fall from the ends less often than snow slides, or they would be smaller and more.
  if (checkEnds && surface.kind !== 'ground') {
    moved = tipOff(surface, 0, -1, settings.steepness, spill) || moved;
    moved = tipOff(surface, field.columns - 1, 1, settings.steepness, spill) || moved;
  }
  if (moved) field.version++;
  else if (checkEnds) field.awake = false;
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
function level(field: SnowField, column: number, steepness: number, portion: number): boolean {
  const { depth } = field;
  const difference = depth[column]! - depth[column + 1]!;
  const high = difference > 0 ? column : column + 1;
  const low = difference > 0 ? column + 1 : column;
  const excess = Math.abs(difference) - reposeStep(field, high, steepness);
  if (excess <= SETTLED) return false;
  return move(field, high, low, excess * SLIDE_SHARE * portion) > 0;
}

/** Rounds a crest at two widths: the wider one reshapes a big heap quickly, the narrow one removes its point. */
function roundCrests(field: SnowField, column: number, steepness: number, portion: number): boolean {
  const wide = roundCrest(field, column, WIDE_REACH, steepness, portion);
  return roundCrest(field, column, 1, steepness, portion) || wide;
}

/** Loose snow bent more sharply than a soft mound, over `reach` columns each side, crumbles outwards. */
function roundCrest(field: SnowField, column: number, reach: number, steepness: number, portion: number): boolean {
  if (column < reach || column >= field.columns - reach) return false;
  const { depth, firm } = field;
  const loose = depth[column]! - firm[column]!;
  if (loose < FIRM_WHEN_LOOSE_BELOW) return false;
  // A parabola bends with the square of the distance, so a wider look allows that much more.
  const allowed = CREST * steepness * reach * reach; // wet snow holds a sharper crest than powder
  const excess = depth[column]! - (depth[column - reach]! + depth[column + reach]!) / 2 - allowed;
  if (excess <= SETTLED) return false;
  const half = (Math.min(excess, loose) / 4) * portion;
  return move(field, column, column - reach, half) + move(field, column, column + reach, half) > 0;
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

/** Snow standing too steeply over an end of an element falls off as a crumb. */
function tipOff(surface: Surface, column: number, outwards: -1 | 1, steepness: number, spill: Spill): boolean {
  const field = surface.field!;
  const excess = field.depth[column]! - reposeStep(field, column, steepness);
  const area = excess * SLIDE_SHARE * CELL;
  if (area < MIN_CRUMB) return false;
  field.depth[column]! -= area / CELL;
  field.firm[column] = Math.min(field.firm[column]!, field.depth[column]!);
  const y = columnTop(surface, column);
  spill(columnX(surface, column) + outwards * CELL, y, area, outwards * SPILL_SPEED);
  markChanged(field);
  return true;
}

/** The largest step, px, that may stand between this column and a lower neighbour. */
function reposeStep(field: SnowField, column: number, steepness: number): number {
  const loose = field.depth[column]! - field.firm[column]!;
  const slope = loose < FIRM_WHEN_LOOSE_BELOW ? FIRM_SLOPE : LOOSE_SLOPE;
  return slope * steepness * CELL;
}
