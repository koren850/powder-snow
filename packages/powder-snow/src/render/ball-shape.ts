/** The outline of a ball: slightly irregular, and flattened underneath once it has settled. */
import { HALF_WIDTH, type Ball } from '../model';

const OUTLINE_POINTS = 40;

/** How far the outline is from the centre at this angle, as a share of the radius. Stays within 5 % of 1. */
export function outlineScale(seed: number, angle: number): number {
  const phase = seed * 12.9898;
  return (
    1 +
    0.022 * Math.sin(2 * angle + phase) +
    0.015 * Math.sin(3 * angle + phase * 2.3) +
    0.008 * Math.sin(5 * angle + phase * 3.7)
  );
}

export function traceBall(path: Path2D, seed: number, radius: number): void {
  for (let point = 0; point < OUTLINE_POINTS; point++) {
    const angle = (point / OUTLINE_POINTS) * 2 * Math.PI;
    const reach = radius * outlineScale(seed, angle);
    path[point === 0 ? 'moveTo' : 'lineTo'](Math.cos(angle) * reach, Math.sin(angle) * reach);
  }
  path.closePath();
}

/**
 * How far below its centre the ball is cut off, as a share of its radius; 2 means not at all. The physics keeps how
 * flat a ball has settled, so that the drawing ends exactly where the ball touches what holds it. A stack that tips
 * goes up on one end of its flat: the ball is then cut level with that end, so that it looks round above the ground.
 */
export function flatLine(ball: Ball): number {
  if (!(ball.flat > 0)) return 2;
  const tilt = Math.abs(ball.flatTurn);
  return (1 - ball.flat) * Math.cos(tilt) + HALF_WIDTH * Math.sin(tilt);
}
