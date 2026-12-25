/** Shapes: how big a ball some snow makes, where a rounded rectangle is, and how high lying snow stands. */
import { clamp } from './math';
import type { Rect, SnowField, Surface } from './model';

export const PACKING = 3; // packed ball snow is this much denser than lying snow (gives the measured ball sizes)
// Share of its height that snow loses by being handled. Ploughed and shovelled fresh snow is 2 to 4 times as dense as
// it lay: its crystals break and pack closer. At twice, a broken ball leaves 1.5 times what was seen of it.
export const HANDLED_GIVE = 0.5;
const HOLLOW_FROM = 6; // px of air between two balls from which it shows; behind less than that their edges meet
const DUSTING = 0.2; // px of snow on a ball too thin to count; a ball settling moves the snow under it by less
export const MIN_BALL_RADIUS = 3; // px; anything smaller is a crumb

export function radiusForArea(area: number): number {
  return Math.max(MIN_BALL_RADIUS, Math.sqrt(Math.max(0, area) / (PACKING * Math.PI)));
}

/** The snow a ball of this radius holds, px². The inverse of radiusForArea above the smallest ball. */
export function areaForRadius(radius: number): number {
  return PACKING * Math.PI * radius * radius;
}

/** How far the top of a rounded rectangle is below its top edge at `localX`. Past an end it is the end's value. */
export function roundedTop(width: number, radius: number, localX: number): number {
  const corner = clamp(radius, 0, width / 2);
  const x = clamp(localX, 0, width);
  // Rounding can put `x - (width - corner)` a hair past the corner, and the square root below would give NaN.
  const intoCorner = Math.min(corner, Math.max(0, corner - x, x - (width - corner)));
  return corner - Math.sqrt(corner * corner - intoCorner * intoCorner);
}

/**
 * The nearest point of a rounded rectangle's outline, seen from (x, y). The unit normal points out of the shape, and
 * the distance is negative inside it, so `x - normalX * distance` is on the outline.
 */
export function closestOnRounded(
  rect: Rect,
  radius: number,
  x: number,
  y: number,
): { normalX: number; normalY: number; distance: number } {
  const halfWidth = rect.width / 2;
  const halfHeight = rect.height / 2;
  const corner = clamp(radius, 0, Math.min(halfWidth, halfHeight));
  const fromCentreX = x - rect.x - halfWidth;
  const fromCentreY = y - rect.y - halfHeight;
  const sideX = fromCentreX < 0 ? -1 : 1;
  // Dead centre counts as the upper half: up is the safe way out.
  const sideY = fromCentreY > 0 ? 1 : -1;
  // How far past the rectangle of corner centres the point is, on each axis.
  const pastX = Math.abs(fromCentreX) - (halfWidth - corner);
  const pastY = Math.abs(fromCentreY) - (halfHeight - corner);

  if (pastX > 0 && pastY > 0) {
    const length = Math.hypot(pastX, pastY);
    return { normalX: (sideX * pastX) / length, normalY: (sideY * pastY) / length, distance: length - corner };
  }
  if (pastX > pastY) return { normalX: sideX, normalY: 0, distance: pastX - corner };
  return { normalX: 0, normalY: sideY, distance: pastY - corner };
}

/** The radius a piece of a broken ball has, px: loosened by the break, it is as dense as it will lie. */
export function radiusOfPiece(area: number): number {
  return Math.sqrt((Math.max(0, area) * (1 - HANDLED_GIVE)) / Math.PI);
}

/** The snow in a piece of this radius, px². */
export function areaOfPiece(radius: number): number {
  return (Math.PI * radius * radius) / (1 - HANDLED_GIVE);
}

/** Px that the snow of a column takes up, leaving out any ball in it. The dense part takes less than its amount says. */
export function ownHeight(field: SnowField, column: number): number {
  return field.depth[column]! - field.packed[column]! * field.give;
}

/** Px of snow that lies on a ball in this column, and not under it. `ceiling` is the height of that ball's underside. */
export function lyingOn(field: SnowField, column: number, ceiling = field.ceiling[column]!): number {
  const over = ownHeight(field, column) - ceiling;
  return over > DUSTING ? over : 0;
}

/** How high the snow of a column stands, px. Snow that lies on a ball has the ball under it. */
export function heightOf(field: SnowField, column: number): number {
  const height = ownHeight(field, column);
  const ceiling = field.ceiling[column]!; // Infinity where no ball is, which is nearly everywhere
  return height - ceiling > DUSTING ? height + Math.max(0, field.roof[column]! - ceiling) : height;
}

/**
 * Whether open air shows between balls one above another in this column. The model lays the snow on the topmost of them
 * straight on top of the rest: drawn like that, a few crumbs up there would stand on a pillar of snow.
 */
export function isHollow(field: SnowField, column: number): boolean {
  return field.ceiling[column]! < Infinity && field.gap[column]! > HOLLOW_FROM;
}

/** `heightOf` every column. */
export function columnHeights(field: SnowField): Float64Array {
  const heights = new Float64Array(field.columns);
  for (let column = 0; column < field.columns; column++) heights[column] = heightOf(field, column);
  return heights;
}

/** The world y that nothing of a surface or of its snow is above. */
export function highestOf({ y, field }: Surface): number {
  if (!field) return y;
  let tallest = 0;
  for (let column = 0; column < field.columns; column++) tallest = Math.max(tallest, heightOf(field, column));
  return y - tallest;
}
