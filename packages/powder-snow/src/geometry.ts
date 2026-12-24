/** Shapes: how much snow makes how big a ball, and where rounded rectangles are. */
import { clamp } from './math';
import type { Rect, SnowField } from './model';

export const PACKING = 3; // packed ball snow is this much denser than lying snow (gives the measured ball sizes)
const MIN_BALL_RADIUS = 3; // px; anything smaller is a crumb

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

/** How high the snow of a column stands, px: the packed part takes less room than its amount says. */
export function heightOf(field: SnowField, column: number): number {
  return field.depth[column]! - field.packed[column]! * field.give;
}
