/** How deep the snow can get at each column (architecture, section 4.11). */
import { heightOf } from '../geometry';
import { noise, smoothstep } from '../math';
import { CELL, type Settings, type Surface } from '../model';
import { columnX, markChanged } from './field';

const SURFACE_DEPTH = 85; // px; gives the measured 57 to 90 px on the message box
const SURFACE_SWELL = 0.18; // the two or three low swells seen along the box
const SURFACE_SWELL_LENGTH = 170; // px between those swells
const END_TAPER = 40; // px over which the pile rises from each end
const GROUND_DEPTH = 190; // px; gives the measured ground hills
const GROUND_SWELL = 0.3; // ground hills vary more than snow on a box
const GROUND_SWELL_LENGTH = 260; // px between ground hills
const GROUND_SHARE = 0.35; // of the page height, so the ground never swallows a short page
const MIN_ROOM = 4; // px under another element that snow needs before it gathers
const FLANK = 0.75; // rise per px from an edge: a little gentler than loose snow slides at (0.9)
// Frozen snow builds a loaf with a full shoulder. Measured board caps are 43 to 96 % as deep as the snow on flat
// ground for boards 1 to 16 cm wide (FFPRI), so a cap is about as deep as a narrow thing is wide.
const LOAF_FLANK = 4; // more rise per px at an edge at `cling` 1

export function setCapacity(
  surface: Surface,
  others: readonly Surface[],
  contentHeight: number,
  seed: number,
  settings: Settings,
): void {
  const field = surface.field;
  if (!field) return;
  measureOpenDistance(surface, others);
  const swellSeed = seed + surface.id;
  const flank = FLANK * settings.steepness + LOAF_FLANK * settings.cling;

  for (let column = 0; column < field.columns; column++) {
    const distance = field.cap[column]!; // measureOpenDistance left it here
    const x = columnX(surface, column) - surface.x;
    let cap: number;
    if (surface.kind === 'ground') {
      const towardsEdge = Math.min(1, Math.abs((2 * x) / surface.width - 1));
      const swell = 1 + GROUND_SWELL * noise(swellSeed, x / GROUND_SWELL_LENGTH);
      const hill = GROUND_DEPTH * settings.groundDepth * (0.6 + 0.6 * towardsEdge) * swell;
      cap = Math.min(hill, GROUND_SHARE * contentHeight);
    } else {
      const swell = 1 + SURFACE_SWELL * noise(swellSeed, x / SURFACE_SWELL_LENGTH);
      cap = SURFACE_DEPTH * settings.surfaceDepth * swell;
      if (settings.cling === 0) cap *= smoothstep(0, END_TAPER, distance);
    }
    const room = roomAbove(surface, others, column);
    const edge =
      settings.cling > 0 && surface.kind !== 'ground'
        ? Math.min(cap, shoulder(distance, surface.width / 2, cap, flank))
        : softMin(cap, flank * distance);
    field.cap[column] = distance > 0 ? Math.min(edge, room) : 0;
  }
}

/**
 * The round shoulder of a loaf of frozen snow: a parabola that leaves the edge `flank` px per px steep and is level
 * where the loaf is full. On a thing too narrow for that it is level over the middle, which makes a dome, not a point.
 */
function shoulder(distance: number, half: number, full: number, flank: number): number {
  const reach = Math.min(half, (2 * full) / flank);
  const along = Math.min(distance, reach);
  return flank * along * (1 - along / (2 * reach));
}

/** Lays the snow that is there on arrival. Returns the area created. */
export function applyStartDepth(surface: Surface, settings: Settings): number {
  const field = surface.field;
  if (!field) return 0;
  let created = 0;
  for (let column = 0; column < field.columns; column++) {
    const goal = Math.min(settings.startDepth, field.cap[column]!, field.ceiling[column]!);
    const added = goal - heightOf(field, column);
    if (added <= 0) continue;
    field.depth[column]! += added;
    field.bonded[column]! += added; // it has lain there since before the page opened
    created += added * CELL;
  }
  if (created > 0) markChanged(field);
  return created;
}

/**
 * Fills `cap` with the distance in px from each column to the nearest place where the pile must reach zero: under
 * another element, or past an end of an element (the ground has walls there instead).
 */
function measureOpenDistance(surface: Surface, others: readonly Surface[]): void {
  const field = surface.field!;
  const fromEnd = surface.kind === 'ground' ? Infinity : 0;

  let distance = fromEnd;
  for (let column = 0; column < field.columns; column++) {
    distance = roomAbove(surface, others, column) < MIN_ROOM ? 0 : distance + CELL;
    field.cap[column] = Math.max(0, distance - CELL / 2);
  }
  distance = fromEnd;
  for (let column = field.columns - 1; column >= 0; column--) {
    distance = field.cap[column] === 0 ? 0 : distance + CELL;
    field.cap[column] = Math.min(field.cap[column]!, Math.max(0, distance - CELL / 2));
  }
}

/** Free height over a column before another element is in the way; 0 when the column is covered. */
function roomAbove(surface: Surface, others: readonly Surface[], column: number): number {
  const x = columnX(surface, column);
  const y = surface.y + surface.field!.base[column]!;
  let room = Infinity;
  for (const other of others) {
    if (other.id === surface.id || !other.active) continue;
    if (x < other.x || x > other.x + other.width || other.y >= y - 0.5) continue;
    room = Math.min(room, Math.max(0, y - other.y - other.height));
  }
  return room;
}

/** The smaller of two limits, without the sharp corner that Math.min leaves where they cross. */
function softMin(limit: number, other: number): number {
  if (limit <= 0 || other <= 0) return 0;
  return limit / Math.cbrt(1 + (limit / other) ** 3);
}
