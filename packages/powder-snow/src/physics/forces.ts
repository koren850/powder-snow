/** What acts on every free ball: its weight and the air (architecture, section 4.8). */
import { clamp } from '../math';
import { GRAVITY } from '../model';
import type { Air, Ball, Settings } from '../model';

const AIR = 0.003; // drag per px of radius; a 14 px ball falls at 1200 px/s after 500 px, as measured
const WIND_GAIN = 3.5; // the scene's wind speeds are small compared with real ones
// Wind slows towards the ground, and a stack standing in the snow sits in the slowest of it. Chosen so that a full
// gale sways a snowman about 2 degrees.
const NEAR_GROUND = 0.7; // share of the wind's speed that a stack on its foot feels
const STRONGEST_WIND = 1100; // px/s after the gain; more than a 300 px/s gale, and a storm cannot topple a snowman
export const MAX_SPEED = 3000; // px/s; no tunnelling at 480 substeps a second

/** The sideways air speed a ball feels. */
function windOn(ball: Ball, air: Air): number {
  return clamp(WIND_GAIN * air.speedAt(ball.x, ball.y), -STRONGEST_WIND, STRONGEST_WIND);
}

/** How hard the air pushes a resting ball sideways, px/s². */
export function windPush(ball: Ball, air: Air, settings: Settings): number {
  const wind = windOn(ball, air);
  return (AIR * settings.airDrag * wind * wind) / ball.radius;
}

export function applyGravityAndAir(ball: Ball, air: Air, settings: Settings, h: number, sheltered = false): void {
  ball.vy += GRAVITY * settings.gravity * h;

  const relativeX = windOn(ball, air) * (sheltered ? NEAR_GROUND : 1) - ball.vx;
  const relativeY = -ball.vy;
  const rate = (AIR * settings.airDrag * Math.hypot(relativeX, relativeY) * h) / ball.radius;
  const share = rate / (1 + rate); // solved implicitly: a small ball in a gale never overshoots the wind
  ball.vx += relativeX * share;
  ball.vy += relativeY * share;
}

export function limitSpeed(ball: Ball): void {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed <= MAX_SPEED) return;
  ball.vx *= MAX_SPEED / speed;
  ball.vy *= MAX_SPEED / speed;
}
