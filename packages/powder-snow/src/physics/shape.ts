/** The size of a ball and of the dent it makes: facts that several parts of the physics must agree on. */
import { areaForRadius, radiusForArea } from '../geometry';
import { clamp } from '../math';
import type { Ball, Settings } from '../model';
import type { Foot } from './foot';

export const SUPPORTING_NORMAL = -0.5; // a contact normal pointing at least this far up carries weight
export const NESTLE = 0.18; // of its radius a ball sinks into the one it freezes to, so a snowman reads as one body
export const TOUCHING = 0.6; // px of gap still counted as touching: the 0.25 px allowed overlap and some slack

export const LANDING_SPEED = 100; // px/s down above which a ball knocks a hollow into loose snow
export const FLATTEN_RATE = 0.35; // share of the radius per second, so a ball is fully settled within half a second

const SINK_BASE = 1; // px that even the smallest ball presses into loose snow
const SINK_PER_RADIUS = 0.04; // bigger balls are heavier, so they press a little deeper

// Growth is at full rate up to 60 % of the largest ball's snow, then eases off to nothing at its full size.
const EASING = 2.5;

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

/** A ball with what the physics remembers about it between steps. */
export interface SettledBall extends Ball {
  group: number; // balls that fell asleep together share this and wake together
  restLine: number; // world y of the snow that held it when it fell asleep
  peeling: number; // share of a full layer that a rolling ball now picks up
  peeledTo: number; // world x up to which a rolling ball has picked up its track
  carries: boolean; // another ball is frozen on top of this one
  tumbled: boolean; // it has touched another ball since it last lay asleep or was in the hand
  stillX: number; // where it was when it was last seen to move, and its angle there
  stillY: number;
  stillAngle: number;
  flatGoal: number; // the flat its foot is letting it down to
  dent: number; // radians it has yet to turn to wear off a flat knocked onto it, which hampers its rolling
  landed: boolean; // it is still coming down into the hollow that its landing knocked
  fresh: boolean; // let go of a moment ago: its newly rolled surface still clings to snow it stops on
  foot: Foot | null; // the two points it stands on, while it carries others
  sheltered: boolean; // held by a foot, directly or through others, so the wind has less hold on it
  balanced: boolean; // the weight frozen on it lies over its flat, so it can stand
  swings: boolean; // in the hand, with what is frozen to it hanging below: it turns in the grip
}

/** Sorts balls lowest first; of two at one height, the older first. */
export function byHeight(one: Ball, other: Ball): number {
  return other.y - one.y || one.id - other.id;
}

/** How far a ball presses into loose snow before the snow holds it. */
export function sinkOf(radius: number): number {
  return SINK_BASE + SINK_PER_RADIUS * radius;
}

/** Distance from the centre to the underside, which is flattened on a ball that has settled. */
export function soleOf(ball: Ball): number {
  return ball.radius * (1 - ball.flat);
}

/** World y of the underside of the ball, `across` px from its middle; past its sides that of the middle. */
export function outlineY(ball: Ball, across: number): number {
  return ball.y + Math.min(Math.sqrt(Math.max(0, ball.radius ** 2 - across ** 2)), soleOf(ball));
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
