/** The snow over the foot of a ball at rest. */
import { heightOf } from '../geometry';
import { CELL, type Ball, type Surface } from '../model';
import type { Theme } from './theme';

const FOOTING_WIDTH = 0.85; // half the width of the snow over a resting ball's foot, in radii
const FOOTING_HEIGHT = 0.12; // how far up the ball it reaches, in radii
const FOOTING_EDGE = 0.3; // share of its width, at each side, over which its outline fades out towards the ball
const FOOTING_DEPTH = 2; // px of snow under which there is nothing to sit in
const LEAST_LEVEL = 0.12; // radii that the snow may lie below the ball, under it or at either side: more, and the mound would hang
const SETTLED_FLAT = 0.08; // the flatness of a ball that has fully settled

/**
 * Snow drawn over the foot of a ball at rest, so that it sits in the snow and does not look cut off on top of it.
 * The mound comes in as the ball settles, and is left out where the snow falls away from under it, as on a slope or over
 * a hole.
 */
export function drawFooting(context: CanvasRenderingContext2D, ball: Ball, surface: Surface, theme: Theme): void {
  const field = surface.field;
  if (!field || ball.flat <= 0 || ball.level !== 1) return;
  const half = FOOTING_WIDTH * ball.radius;
  const sole = ball.y + ball.radius * (1 - ball.flat);
  // A ball that has packed the snow under it sits in its own hollow, which holds it without a mound.
  if (field.yields > 0 && (field.firm[Math.floor((ball.x - surface.x - field.start) / CELL)] ?? 0) > 0) return;
  const topAt = (x: number) => {
    const column = Math.floor((x - surface.x - field.start) / CELL);
    const depth = column >= 0 && column < field.columns ? heightOf(field, column) : 0;
    return depth < FOOTING_DEPTH ? null : surface.y + field.base[column]! - depth;
  };
  const leftTop = topAt(ball.x - half);
  const rightTop = topAt(ball.x + half);
  const middleTop = topAt(ball.x);
  if (leftTop === null || rightTop === null || middleTop === null) return;
  const below = Math.max(leftTop, middleTop, rightTop) - sole;
  const settled = Math.min(1, ball.flat / SETTLED_FLAT, 1 - below / (LEAST_LEVEL * ball.radius));
  if (settled <= 0) return;
  // Snow standing higher beside the ball lies behind it: the mound ends at the ball's own outline.
  const outline = ball.y + Math.sqrt(1 - FOOTING_WIDTH ** 2) * ball.radius;
  const left = Math.max(leftTop, outline);
  const right = Math.max(rightTop, outline);
  const height = FOOTING_HEIGHT * ball.radius * settled;
  // The top of the mound, one low curve from the snow on the left to the snow on the right. The two handles make up
  // three quarters of a curve's middle and its ends the rest, so this lays the middle `height` above the sole.
  const crest = (sole - height - (left + right) / 8) / 0.75;
  const top = new Path2D();
  top.moveTo(ball.x - half, left + 1);
  top.bezierCurveTo(ball.x - 0.5 * half, crest, ball.x + 0.5 * half, crest, ball.x + half, right + 1);
  const mound = new Path2D(top);
  // Its underside passes just below the ball, however high the two ends are.
  mound.quadraticCurveTo(ball.x, 2 * (sole + height) - (left + right) / 2, ball.x - half, left + 1);
  context.fillStyle = theme.snow;
  context.fill(mound);
  if (theme.rim <= 0) return;
  // On a light page the mound runs out of the soft edge of the snow beside it. In front of the ball, where a line would
  // be read as part of the ball, there is none.
  const clear = `${theme.shade}00`; // the shade is always given as #rrggbb
  const edge = context.createLinearGradient(ball.x - half, 0, ball.x + half, 0);
  edge.addColorStop(0, theme.shade);
  edge.addColorStop(FOOTING_EDGE, clear);
  edge.addColorStop(1 - FOOTING_EDGE, clear);
  edge.addColorStop(1, theme.shade);
  context.save();
  context.globalAlpha = theme.rim;
  context.strokeStyle = edge;
  context.lineWidth = 1;
  context.stroke(top);
  context.restore();
}
