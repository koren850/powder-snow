/**
 * The calmer air downwind of elements and resting balls (architecture, section 4.8).
 * It is computed at the exact point asked for: on a coarse grid a small ball would end up in its own lee.
 */
import type { Ball, Surface } from '../../model';

const SHELTER_STRENGTH = 0.75; // share of the wind stopped right behind an obstacle
const RECOVERY_HEIGHTS = 5; // obstacle heights over which the wind comes back, as behind a snow fence
const REACH_HEIGHTS = 15; // obstacle heights after which the lee no longer matters
const LEVEL_MARGIN = 2; // px; a ball and the snow it rests on count as level
const WAKE_SPEED = 60; // px/s; a ball moving faster leaves no lee, and so can never fly into its own
const ROW = 128; // px; elements are filed by height, so a point only asks those level with it

export class Shelter {
  private readonly rows = new Map<number, Surface[]>(); // the elements whose lee reaches into each row
  private readonly restingBalls: Ball[] = [];
  // The band of heights the balls' lees cover. Most of the sky is above it, and can skip them all.
  private highest = Infinity;
  private lowest = -Infinity;

  update(surfaces: readonly Surface[], balls: readonly Ball[]): void {
    this.fileByHeight(surfaces);
    this.restingBalls.length = 0;
    this.highest = Infinity;
    this.lowest = -Infinity;
    for (const ball of balls) {
      if (ball.vx * ball.vx + ball.vy * ball.vy >= WAKE_SPEED * WAKE_SPEED) continue;
      this.restingBalls.push(ball);
      this.highest = Math.min(this.highest, ball.y - ball.radius - LEVEL_MARGIN);
      this.lowest = Math.max(this.lowest, ball.y + ball.radius + LEVEL_MARGIN);
    }
  }

  /** The share of the wind that reaches (x, y), from 0.25 to 1. `direction` is 1 for wind to the right, else -1. */
  factorAt(x: number, y: number, direction: number): number {
    let factor = 1;
    for (const surface of this.rows.get(Math.floor(y / ROW)) ?? []) {
      // Starting below the rounded corners keeps an element from sheltering the snow lip hanging off its own end.
      if (y <= surface.y + surface.radius || y > surface.y + surface.height) continue;
      const leeEdge = direction > 0 ? surface.x + surface.width : surface.x;
      // Only the strongest lee counts, so a row of obstacles never stops the wind completely.
      factor = Math.min(factor, leeFactor((x - leeEdge) * direction, surface.height));
    }
    if (y < this.highest || y > this.lowest) return factor;
    for (const ball of this.restingBalls) {
      if (Math.abs(y - ball.y) > ball.radius + LEVEL_MARGIN) continue;
      factor = Math.min(factor, leeFactor((x - ball.x) * direction - ball.radius, 2 * ball.radius));
    }
    return factor;
  }

  private fileByHeight(surfaces: readonly Surface[]): void {
    for (const row of this.rows.values()) row.length = 0;
    for (const surface of surfaces) {
      if (!surface.active || surface.kind === 'ground') continue;
      const last = Math.floor((surface.y + surface.height) / ROW);
      for (let at = Math.floor((surface.y + surface.radius) / ROW); at <= last; at++) {
        const row = this.rows.get(at);
        if (row) row.push(surface);
        else this.rows.set(at, [surface]);
      }
    }
  }
}

function leeFactor(distance: number, height: number): number {
  if (distance <= 0 || distance > REACH_HEIGHTS * height) return 1;
  return 1 - SHELTER_STRENGTH * Math.exp(-distance / (RECOVERY_HEIGHTS * height));
}
