/**
 * The calmer air downwind of elements and resting balls (architecture, section 4.8).
 * It is computed at the exact point asked for: on a coarse grid a small ball would end up in its own lee.
 */
import type { Ball, Surface } from '../../model';
import { Bins, isInWind } from './bins';

const SHELTER_STRENGTH = 0.75; // share of the wind stopped right behind an obstacle
const RECOVERY_HEIGHTS = 5; // obstacle heights over which the wind comes back, as behind a snow fence
// Air closes in again round the sides of a ball: the still wake of a sphere is about one and a half diameters long.
const RECOVERY_DIAMETERS = 1.5;
const REACH_HEIGHTS = 15; // obstacle heights after which the lee no longer matters
const LEVEL_MARGIN = 2; // px; a ball and the snow it rests on count as level
const WAKE_SPEED = 60; // px/s; a ball moving faster leaves no lee, and so can never fly into its own

export class Shelter {
  private readonly rows = new Bins<Surface>(); // by height, the elements whose lee reaches there
  private readonly columns = new Bins<Ball>(); // from left to right, the balls whose lee does
  private direction = 1; // of the wind: 1 to the right, else -1

  update(surfaces: readonly Surface[], balls: readonly Ball[], direction: number): void {
    this.direction = direction;
    // An element's lee starts below its rounded corners.
    this.rows.file(surfaces, (surface) =>
      isInWind(surface) ? [surface.y + surface.radius, surface.y + surface.height] : null,
    );
    this.columns.file(balls, (ball) => {
      if (ball.vx * ball.vx + ball.vy * ball.vy >= WAKE_SPEED * WAKE_SPEED) return null;
      const end = ball.x + direction * (1 + 2 * REACH_HEIGHTS) * ball.radius;
      return [Math.min(ball.x, end), Math.max(ball.x, end)];
    });
  }

  /** The share of the wind that reaches (x, y), from 0.25 to 1. */
  factorAt(x: number, y: number): number {
    const { direction } = this;
    let nearest = Infinity; // distance into a lee, in lengths over which the wind comes back
    for (const surface of this.rows.at(y)) {
      // Starting below the rounded corners keeps an element from sheltering the snow lip hanging off its own end.
      if (y <= surface.y + surface.radius || y > surface.y + surface.height) continue;
      const leeEdge = direction > 0 ? surface.x + surface.width : surface.x;
      // Only the strongest lee counts, so a row of obstacles never stops the wind completely.
      nearest = Math.min(nearest, wayInto((x - leeEdge) * direction, surface.height, RECOVERY_HEIGHTS));
    }
    for (const ball of this.columns.at(x)) {
      if (Math.abs(y - ball.y) > ball.radius + LEVEL_MARGIN) continue;
      const behind = (x - ball.x) * direction - ball.radius;
      nearest = Math.min(nearest, wayInto(behind, 2 * ball.radius, RECOVERY_DIAMETERS));
    }
    return nearest === Infinity ? 1 : 1 - SHELTER_STRENGTH * Math.exp(-nearest);
  }
}

/** How far a point `distance` px behind an obstacle is on its way out of the lee; Infinity outside it. */
function wayInto(distance: number, height: number, recovery: number): number {
  return distance <= 0 || distance > REACH_HEIGHTS * height ? Infinity : distance / (recovery * height);
}
