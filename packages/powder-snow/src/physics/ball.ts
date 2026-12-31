/** One ball: what the physics keeps of it, and how it grows. */
import { areaForRadius, radiusForArea } from '../geometry';
import { clamp } from '../math';
import type { Ball, Settings } from '../model';
import type { Foot } from './foot';

// Growth is at full rate up to 60 % of the largest ball's snow, then eases off to nothing at its full size.
const EASING = 2.5;

/** A ball with what the physics remembers about it between steps. */
export interface SettledBall extends Ball {
  group: number; // balls that fell asleep together share this and wake together
  restLine: number; // world y of the snow that held it when it fell asleep
  peeling: number; // share of a full layer that a rolling ball now picks up
  peeledTo: number; // world x up to which a rolling ball has picked up its track
  hangs: boolean; // held only by its sides, as between two elements: nothing is under it
  carries: boolean; // another ball is frozen on top of this one
  tumbled: boolean; // it has touched another ball since it last lay asleep or was in the hand
  inPlaceFor: number; // s that it has not got anywhere, turning or not
  stillX: number; // where it was when it was last seen to move, and its angle there
  stillY: number;
  stillAngle: number;
  flatGoal: number; // the flat its foot is letting it down to
  dent: number; // radians it has yet to turn to wear off a flat knocked onto it, which hampers its rolling
  landed: boolean; // it is still coming down into the hollow that its landing knocked
  fresh: boolean; // not disturbed since the hand let go: its newly rolled surface clings to the snow it stops on
  foot: Foot | null; // the two points it stands on, while it carries others
  sheltered: boolean; // held by a foot, directly or through others, so the wind has less hold on it
  balanced: boolean; // the weight frozen on it lies over its flat, so it can stand
  squeezedFor: number; // s that it has been deep inside an element (squeezed.ts)
  behind: number; // id of an element of the window that has come over it, -1 for none (shove.ts)
  swings: boolean; // in the hand, with what is frozen to it hanging below: it turns in the grip
}

/** A ball of `area` px² of snow. `seed`, 0 to 1, makes its outline its own. */
export function createBall(
  id: number,
  x: number,
  y: number,
  area: number,
  vx: number,
  vy: number,
  seed: number,
): SettledBall {
  const ball: SettledBall = {
    id,
    x,
    y,
    angle: 0,
    vx,
    vy,
    spin: 0,
    previousX: x,
    previousY: y,
    previousAngle: 0,
    radius: 0,
    area: 0,
    mass: Infinity, // so that the first sizing leaves the velocity alone
    inertia: Infinity,
    support: -1,
    level: 1,
    held: false,
    asleep: false,
    calmFor: 0,
    seed,
    flat: 0,
    flatTurn: 0,
    flatGoal: 0,
    group: 0,
    restLine: 0,
    peeling: 0,
    peeledTo: NaN,
    hangs: false,
    carries: false,
    tumbled: false,
    landed: false,
    inPlaceFor: 0,
    stillX: x,
    stillY: y,
    stillAngle: 0,
    dent: 0,
    foot: null,
    sheltered: false,
    balanced: true,
    fresh: false,
    squeezedFor: 0,
    behind: -1,
    swings: false,
  };
  setBallArea(ball, area);
  return ball;
}

/** How much of `area` px² of snow the ball takes on. What it does not take is pushed aside. */
export function growthOf(ball: Ball, area: number, settings: Settings): number {
  const room = areaForRadius(settings.maxRadius) - ball.area;
  if (room <= 0) return 0;
  return Math.min(room, area * appetiteOf(ball, settings));
}

/** The share of the snow it meets that a ball still has room for: 1 while it is small, 0 once it is full-grown. */
export function appetiteOf(ball: Ball, settings: Settings): number {
  const full = areaForRadius(settings.maxRadius);
  return clamp((EASING * (full - ball.area)) / full, 0, 1);
}

/**
 * Sets radius, mass and inertia from the area. Snow that joins a ball was at rest, so a growing ball slows down and
 * keeps its momentum and spin momentum.
 */
export function setBallArea(ball: Ball, area: number): void {
  const oldMass = ball.mass;
  const oldInertia = ball.inertia;
  ball.area = area;
  ball.radius = radiusForArea(area);
  ball.mass = ball.radius ** 3; // a ball, so weight grows with the cube
  ball.inertia = 0.4 * ball.mass * ball.radius ** 2; // a solid sphere
  if (ball.mass <= oldMass) return;
  ball.vx *= oldMass / ball.mass;
  ball.vy *= oldMass / ball.mass;
  ball.spin *= oldInertia / ball.inertia;
}

/**
 * A ball that stands on something grows round its underside, not into it. Left where it was, it would overlap the
 * snow by the growth, and the lift out would jolt a fast ball off the ground.
 */
export function growInPlace(ball: Ball, area: number): void {
  const before = ball.radius;
  setBallArea(ball, ball.area + area);
  if (ball.support >= 0 && ball.level === 1 && !ball.held) ball.y -= ball.radius - before;
}
