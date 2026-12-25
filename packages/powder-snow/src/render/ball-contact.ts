/**
 * The soft shadow where a ball comes close to what is under it. It only colours what is already drawn, snow or a lower
 * ball, so it seats a ball in the snow and parts it from the one it sits on, and never darkens the bare page.
 */
import { heightOf } from '../geometry';
import { CELL, type Ball, type Surface } from '../model';
import { createSoftDot } from './textures';
import type { Theme } from './theme';

const OPACITY = 0.16; // at the middle of the shadow, most of which the ball itself covers
const WIDTH = 2.7; // of the shadow, in radii
const HEIGHT = 1.2;
const AWAY_FROM_LIGHT = 0.16; // radii to the right of the ball's middle, as the light is on the upper left
const SPREAD = 0.5; // share by which the shadow of a ball one radius up is wider

/** Px of air under the ball, to the snow or the ball below it; Infinity when there is nothing there. */
export function gapBelow(ball: Ball, balls: readonly Ball[], surfaces: readonly Surface[]): number {
  const sole = ball.y + ball.radius * (1 - ball.flat);
  let gap = Infinity;
  for (const surface of surfaces) {
    const field = surface.field;
    if (!field || !surface.active) continue;
    const column = Math.floor((ball.x - surface.x - field.start) / CELL);
    if (column < 0 || column >= field.columns) continue;
    const top = surface.y + field.base[column]! - heightOf(field, column);
    // A surface well above the sole is not under the ball: the ball is in front of it or below it.
    if (top > sole - ball.radius) gap = Math.min(gap, top - sole);
  }
  for (const other of balls) {
    if (other === ball || other.y <= ball.y || Math.abs(other.x - ball.x) >= other.radius) continue;
    gap = Math.min(gap, Math.hypot(other.x - ball.x, other.y - ball.y) - ball.radius - other.radius);
  }
  return Math.max(0, gap);
}

/** A ball as it is drawn, and the air under it. */
export interface Contact {
  x: number;
  y: number;
  radius: number;
  gap: number;
}

export function createContactShadows(theme: Theme) {
  const dot = createSoftDot(theme.shade);

  // Many at once: changing how the canvas composites between one ball and the next costs far more than the shadows.
  return function drawShadows(context: CanvasRenderingContext2D, contacts: readonly Contact[], shading: number): void {
    if (shading <= 0) return;
    context.save();
    context.globalCompositeOperation = 'source-atop';
    for (const { x, y, radius, gap } of contacts) {
      const near = 1 - gap / radius;
      if (near <= 0) continue;
      const width = WIDTH * radius * (1 + (SPREAD * gap) / radius);
      const height = HEIGHT * radius;
      context.globalAlpha = Math.min(1, OPACITY * near * shading);
      context.drawImage(dot, x + AWAY_FROM_LIGHT * radius - width / 2, y + radius + gap - height / 2, width, height);
    }
    context.restore();
  };
}
