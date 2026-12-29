/** How deep the snow can get at each column (architecture, section 4.11). */
import { heightOf } from '../geometry';
import { noise, smoothstep } from '../math';
import { CELL, type Scene, type Settings, type SnowField, type Surface } from '../model';
import { columnX, firstColumn, lastColumn, LIP, markChanged } from './field';
import { FLANK, hangOf, STANDS } from './repose';

export const SURFACE_DEPTH = 85; // px; gives the measured 57 to 90 px on the message box
const SURFACE_SWELL = 0.14; // the two or three low swells seen along the box
const SURFACE_SWELL_LENGTH = 240; // px from one of those swells to the next
const SWELL_WANDERS = 0.2; // of that length, by which a crest lies off its even place
const LOWEST_SWELL = 0.6; // of the height of the highest swells, so that no two are alike
const END_TAPER = 40; // px from each end over which snow gathers later than in the middle
// px; how much later: snow D px deep in the open is D³ / (D² + LATE²) deep at the very end, where it slips off for as
// long as there is no pile beside it to hang on to. Gives the measured bare ends of the first minute and full ends later.
const LATE = 60;
const LEAST_HANG = 1; // px of lip under which a corner counts as too steep to hang on to
const HOLDS_ON = 18; // px down a rounded corner beyond which it is too steep for snow to gather
export const GROUND_DEPTH = 190; // px; gives the measured ground hills
const GROUND_SWELL = 0.3; // ground hills vary more than snow on a box
const GROUND_SWELL_LENGTH = 260; // px between ground hills
const GROUND_SHARE = 0.35; // of the page height, so the ground never swallows a short page
const MIN_ROOM = 4; // px under another element that snow needs before it gathers
// An element above keeps the snow under it down only where it comes near, and ever less to the sides: rise per px of
// that limit, 11 degrees, so that the edge of the element never shows as a step in the snow below.
const SHELTER = 0.2;
const SHELTER_SWELL = 0.2; // of the free height that the wind leaves open here and there, so that hills go on under it
const SHELTER_SWELL_LENGTH = 170; // px between those places
const MIDDLE_WANDERS = 0.12; // of the page's width, by which the lowest part of the ground can lie off the middle
// Frozen snow builds a loaf with a full shoulder. Measured board caps are 43 to 96 % as deep as the snow on flat
// ground for boards 1 to 16 cm wide (FFPRI), so a cap is about as deep as a narrow thing is wide.
const LOAF_FLANK = 4; // more rise per px at an edge at `cling` 1

/** Works out `cap` and `room` of a field, and which of its ends are walled in. */
export function setCapacity(
  surface: Surface,
  others: readonly Surface[],
  content: Pick<Scene, 'width' | 'height'>,
  seed: number,
  settings: Settings,
): void {
  const field = surface.field;
  if (!field) return;
  field.walled = [isWalled(surface, others, content.width, -1), isWalled(surface, others, content.width, 1)];
  const above = elementsAbove(surface, others, settings);
  const inputs = inputsOf(surface, above, content.height, seed, settings);
  if (field.capacityOf === inputs) return;
  field.capacityOf = inputs;
  const rooms = roomsAbove(surface, above);
  measureOpenDistance(surface, rooms);
  shelter(field, rooms);
  const swellSeed = seed + surface.id;
  const flank = FLANK * settings.steepness + LOAF_FLANK * settings.cling;

  for (let column = 0; column < field.columns; column++) {
    const distance = field.cap[column]!; // measureOpenDistance left it here
    const x = columnX(surface, column) - surface.x;
    let open: number; // the depth with nothing near
    if (surface.kind === 'ground') {
      const swell = 1 + GROUND_SWELL * noise(swellSeed, x / GROUND_SWELL_LENGTH);
      const hill = GROUND_DEPTH * settings.groundDepth * valley(x / surface.width, swellSeed) * swell;
      open = Math.min(hill, GROUND_SHARE * content.height);
    } else {
      const swell = 1 + SURFACE_SWELL * swellAt(swellSeed, x / SURFACE_SWELL_LENGTH);
      open = SURFACE_DEPTH * settings.surfaceDepth * swell;
      if (settings.cling > 0) open = shoulder(distance, surface.width / 2, open, flank);
    }
    const loaf = settings.cling > 0 && surface.kind !== 'ground';
    const free = field.room[column]! * (1 - SHELTER_SWELL * (0.5 + 0.5 * noise(swellSeed, x / SHELTER_SWELL_LENGTH)));
    field.room[column] = loaf ? free : Math.min(free, flank * distance + hangOf(field, settings.steepness));
    field.late[column] = surface.kind === 'ground' || loaf ? 0 : LATE * (1 - smoothstep(0, END_TAPER, distance));
    field.cap[column] = distance > 0 ? lying(field, column, open) : 0;
  }
}

/**
 * Low swells, -1..1, with one crest for about every 1 of `along`. Waves and not plain noise, which often runs level or
 * one way for the whole length of a box.
 */
function swellAt(seed: number, along: number): number {
  const shift = 0.5 * noise(seed, 0.5) + SWELL_WANDERS * noise(seed + 1, along);
  const size = LOWEST_SWELL + (1 - LOWEST_SWELL) * (0.5 + 0.5 * noise(seed + 2, along));
  return size * Math.sin(2 * Math.PI * (along + shift));
}

/** How deep the ground's snow is across the page, from 0.57 in the low part to 1.23 at the sides. */
function valley(across: number, seed: number): number {
  const lowest = 0.5 + MIDDLE_WANDERS * noise(seed, 0.5);
  const fromLowest = across < lowest ? 1 - across / lowest : (across - lowest) / (1 - lowest);
  return 0.57 + 0.66 * fromLowest * fromLowest;
}

/**
 * Whether snow that tips off this end has nowhere to fall: the side of the page or another element, no lower than this
 * one, is so near that it would land on the lip it came from.
 */
function isWalled(surface: Surface, others: readonly Surface[], contentWidth: number, side: -1 | 1): boolean {
  const end = side < 0 ? surface.x : surface.x + surface.width;
  const falls = end + side * (LIP + CELL); // where a crumb leaves
  if (falls <= 0 || falls >= contentWidth) return true;
  return others.some((other) => {
    if (other.id === surface.id || !other.active || other.kind === 'ground') return false;
    if (other.y > surface.y || other.y + other.height <= surface.y) return false;
    const lip = other.kind === 'surface' ? LIP : 0;
    const near = side < 0 ? other.x + other.width + lip : other.x - lip;
    // Only what lies on this side: the end may also be over or under the other's middle.
    const beyond = side < 0 ? other.x < end : other.x + other.width > end;
    return beyond && (near - falls) * side <= 0;
  });
}

/**
 * The round shoulder of a loaf of frozen snow: a parabola that leaves the edge `flank` px per px steep and is level
 * where the loaf is full. On a thing too narrow for that it is level over the middle, which makes a dome, not a point.
 */
function shoulder(distance: number, half: number, full: number, flank: number): number {
  if (full <= 0 || half <= 0) return 0; // a hidden element has no width
  const reach = Math.min(half, (2 * full) / flank);
  const along = Math.min(distance, reach);
  return flank * along * (1 - along / (2 * reach));
}

/** Lays the snow that is there on arrival. Returns the area created. */
export function applyStartDepth(surface: Surface, settings: Settings): number {
  const field = surface.field;
  if (!field) return 0;
  const { startDepth } = settings;
  let created = 0;
  for (let column = 0; column < field.columns; column++) {
    const gathered = startDepth > 0 ? gatheredOf(startDepth, field.late[column]!) : 0;
    const goal = Math.min(gathered, field.cap[column]!, field.ceiling[column]!);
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
 * another element, too far down a round corner, or past an end of an element (the ground has walls there instead).
 */
function measureOpenDistance(surface: Surface, rooms: Float64Array): void {
  const field = surface.field!;
  const fromEnd = surface.kind === 'ground' ? Infinity : 0;
  // A small corner is no obstacle: snow hangs over it.
  const tooSteep = (column: number) => field.base[column]! > HOLDS_ON && hangOf(field, 1) < LEAST_HANG;
  const closed = (column: number) => tooSteep(column) || rooms[column]! < MIN_ROOM;

  let distance = fromEnd;
  for (let column = 0; column < field.columns; column++) {
    distance = closed(column) ? 0 : distance + CELL;
    field.cap[column] = Math.max(0, distance - CELL / 2);
  }
  distance = fromEnd;
  for (let column = field.columns - 1; column >= 0; column--) {
    distance = field.cap[column] === 0 ? 0 : distance + CELL;
    field.cap[column] = Math.min(field.cap[column]!, Math.max(0, distance - CELL / 2));
  }
}

/** Fills `room` with the free height under other elements, rising gently away from each so that no edge shows. */
function shelter({ room, columns }: SnowField, rooms: Float64Array): void {
  // Beside an element that stands on this surface the snow leans against it: see `measureOpenDistance`.
  for (let column = 0; column < columns; column++) {
    room[column] = rooms[column]! < MIN_ROOM ? Infinity : rooms[column]!;
  }
  for (let column = 1; column < columns; column++) {
    room[column] = Math.min(room[column]!, room[column - 1]! + SHELTER * CELL);
  }
  for (let column = columns - 2; column >= 0; column--) {
    room[column] = Math.min(room[column]!, room[column + 1]! + SHELTER * CELL);
  }
}

/** All that the capacity depends on: while an element moves, that of most others stays as it is. */
function inputsOf(
  { x, y, width, radius, kind }: Surface,
  above: readonly Surface[],
  contentHeight: number,
  seed: number,
  { steepness, cling, groundDepth, surfaceDepth }: Settings,
): string {
  const own = [x, y, width, radius, kind, contentHeight, seed, steepness, cling, groundDepth, surfaceDepth];
  return [...own, ...above.flatMap((other) => [other.x, other.y, other.width, other.height])].join('/');
}

/**
 * The elements above that can limit the snow of a surface: a page may have hundreds, and few do. Over an element, what
 * is so far up that the snow meets the slope from its ends first does not count.
 */
function elementsAbove(surface: Surface, others: readonly Surface[], { steepness, cling }: Settings): Surface[] {
  const { base, columns } = surface.field!;
  const left = columnX(surface, 0);
  const right = columnX(surface, columns - 1);
  const corner = Math.max(base[0]!, base[columns - 1]!); // rounded corners are lowest at the ends
  const peak = FLANK * steepness * columns * CELL + STANDS * corner;
  const slopes = surface.kind !== 'ground' && cling === 0;
  const reach = slopes ? Math.max(MIN_ROOM, peak / (1 - SHELTER_SWELL)) : Infinity;
  return others.filter(
    (other) =>
      other.id !== surface.id &&
      other.active &&
      other.kind !== 'ground' && // in a box that scrolls, elements wait below the ground
      right >= other.x &&
      left <= other.x + other.width &&
      other.y < surface.y + corner - 0.5 &&
      surface.y - other.y - other.height < reach,
  );
}

/** Free height over each column before one of the elements `above` is in the way; 0 where it is covered. */
function roomsAbove(surface: Surface, above: readonly Surface[]): Float64Array {
  const { base, columns } = surface.field!;
  const rooms = new Float64Array(columns).fill(Infinity);
  for (const other of above) {
    const right = other.x + other.width;
    const last = lastColumn(surface, right);
    for (let column = firstColumn(surface, other.x); column <= last; column++) {
      const x = columnX(surface, column);
      const y = surface.y + base[column]!;
      if (x < other.x || x > right || other.y >= y - 0.5) continue;
      rooms[column] = Math.min(rooms[column]!, Math.max(0, y - other.y - other.height));
    }
  }
  return rooms;
}

/** How much of `open` px of snow has gathered where it gathers `late`. */
function gatheredOf(open: number, late: number): number {
  return open ** 3 / (open ** 2 + late ** 2);
}

/** How deep snow lies in this column when it would be `open` px deep with nothing near and level ground under it. */
export function lying(field: SnowField, column: number, open: number): number {
  const room = field.room[column]!;
  if (open <= 0 || room <= 0) return 0;
  const gathered = gatheredOf(open, field.late[column]!);
  // The smaller of the two, without the sharp corner that Math.min leaves where they cross.
  return gathered / Math.cbrt(1 + (gathered / room) ** 3);
}

/** What gives `depth` with `lying`. */
export function openDepth(field: SnowField, column: number, depth: number): number {
  const share = (depth / field.room[column]!) ** 3;
  if (share >= 1) return Infinity;
  const gathered = depth / Math.cbrt(1 - share);
  const late = gathered * field.late[column]! ** 2;
  // Newton's method, from above, where it closes in from one side only.
  let open = gathered + Math.cbrt(late);
  for (let i = 0; i < 5 && late > 0; i++) {
    open -= (open ** 3 - gathered * open ** 2 - late) / (3 * open ** 2 - 2 * gathered * open);
  }
  return open;
}
