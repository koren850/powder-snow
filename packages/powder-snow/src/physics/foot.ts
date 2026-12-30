/**
 * What a stack stands on (architecture, section 4.6): the two ends of the flat under its lowest ball, each a stiff,
 * damped spring into the snow which only pushes, and grips sideways as far as friction allows. Sway, rocking and
 * toppling are not written anywhere: they follow from those two points. While both bear, they resist a tilt; past
 * that one lifts and the stack turns about the other; once the weight is outside it, gravity takes the stack over.
 */
import { roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY, HALF_WIDTH, type Ball, type Bond, type Scene, type Settings, type Surface } from '../model';
import { supportAt } from '../snow/around-balls';
import type { SettledBall } from './ball';
import { FLATTEN_RATE, sinkOf, soleOf } from './shape';
import { carriedBy, joinedWith, weigh } from './stack';
import { surfaceById } from './under-ball';

// How many times stiffer the two points are against tipping than the weight above them is in tipping. Snow holding a
// snowman is that much to spare, and it makes one of the default size rock a little over twice a second.
const STIFFNESS_MARGIN = 7;
const EASES_UP = 60; // px/s at which a stack that was pressed into the snow comes up again
const LEAST_SINK = 0.1; // px of give under the weight, for stacks so tall that the margin would ask for none
// Share of critical damping of each point moving up and down. Rocking comes out far less damped, about a seventh,
// because the points are close together compared with how high the weight sits: a few visible sways.
const DAMPING = 0.8;
const GRIP = 1; // friction of a foot pressed into snow, of the load on it
// Where along the flat an end may bear when the snow further out has been dug away: the edge of what is left of it.
const REACHES = [1, 0.6, 0.2];
const PLANT_SPEED = 20; // px/s; anything faster is still rolling
// The foot has packed what it stands on: what wind and slides take from beside one end is bridged, not followed.
const BRIDGED = 0.3; // of the radius: how much further one end's snow may sink than the other's before that end does
const ADRIFT = 4; // px both points are off the ground before the stack counts as airborne
const FALLEN = 1; // rad of turning from how it stood; further over, the flat is no longer underneath
const SWAYING = 4; // px/s at the height of the weight, above which the stack is not yet calm
const LEAN = 1; // share of the turning that would lift one end of the flat which a hand in the middle of a ball gives a stack
const NUDGE = 0.5; // of a lying stack's weight

interface FootPoint {
  side: -1 | 1;
  anchor: number; // x the point grips, from the surface's left edge
  level: number; // where it stood when planted, px below the surface's top edge
  reach: number; // share of the way out to the end of the flat that it bears at
  // What the solver knows of it in the current substep.
  bears: boolean;
  slides: boolean;
  armX: number; // from the ball's centre
  armY: number;
  biasX: number;
  biasY: number;
  load: number; // impulses, kept to start the next substep from
  drag: number;
}

export interface Foot {
  surfaceId: number; // what it stands on, contacts or no contacts: rocking lifts it clear of them
  angle: number; // the ball's angle when it was planted: the angle it stands at
  points: [FootPoint, FootPoint];
  mass: number; // of everything it carries, itself included
  height: number; // of the weight above the underside
  softness: number; // how far a point gives per unit of impulse
  stretching: number; // 1/s: the speed at which a point makes good each px it is pressed or stretched
}

/** True while this ball stands on its two points, so that no other contact with what is below may hold it. */
export function isFooted(ball: Ball): boolean {
  return (ball as SettledBall).foot !== null;
}

/** The surface a ball stands on by its own two points, if it does. */
export function footingOf(ball: Ball): number | undefined {
  return (ball as SettledBall).foot?.surfaceId;
}

export function isSwaying(ball: SettledBall): boolean {
  return ball.foot !== null && Math.abs(ball.spin) * ball.foot.height >= SWAYING;
}

/** Plants, weighs and lifts feet. Once a step, after the joints have been looked at. */
export function updateFeet(balls: readonly SettledBall[], bonds: readonly Bond[], scene: Scene, settings: Settings) {
  for (const ball of balls) if (!ball.asleep) ball.sheltered = false;
  for (const ball of balls) {
    if (ball.asleep) continue;
    // Most balls carry nothing, and that is cheap to tell before looking for what is under them.
    const surface = !ball.held && ball.carries && settings.gravity > 0 ? surfaceUnder(ball, scene) : undefined;
    if (!surface) {
      lift(ball);
      continue;
    }
    if (ball.foot && hasFallen(ball, ball.foot, surface)) ball.foot = null;
    const weight = weighStack(ball, bonds);
    if (ball.foot) {
      Object.assign(ball.foot, weight);
      for (const point of ball.foot.points) findEdge(ball, ball.foot, point, surface);
    } else if (ball.level === 1 && ball.balanced && isCalm(ball)) plant(ball, surface, weight);
    ball.flatTurn = ball.foot ? ball.angle - ball.foot.angle : 0;
  }
}

function surfaceUnder(ball: SettledBall, scene: Scene): Surface | undefined {
  const surface = surfaceById(scene, ball.foot?.surfaceId ?? ball.support);
  return surface?.active ? surface : undefined;
}

function lift(ball: SettledBall): void {
  ball.foot = null;
  ball.flatTurn = 0;
  ball.balanced = true;
}

function isCalm(ball: Ball): boolean {
  return Math.hypot(ball.vx, ball.vy) < PLANT_SPEED && Math.abs(ball.spin) * ball.radius < PLANT_SPEED;
}

function plant(ball: SettledBall, surface: Surface, weight: { mass: number; height: number }): void {
  const at = (side: -1 | 1): FootPoint => {
    const anchor = ball.x + side * HALF_WIDTH * ball.radius - surface.x;
    const solving = { bears: false, slides: false, armX: 0, armY: 0, biasX: 0, biasY: 0, load: 0, drag: 0 };
    return { side, anchor, level: ball.y + soleOf(ball) - surface.y, reach: 1, ...solving };
  };
  const points: [FootPoint, FootPoint] = [at(-1), at(1)];
  ball.foot = { surfaceId: surface.id, angle: ball.angle, points, ...weight, softness: 0, stretching: 0 };
}

/** Draws an end in to the outermost place that still has its snow under it, or leaves it out over the hole. */
function findEdge(ball: Ball, foot: Foot, point: FootPoint, surface: Surface): void {
  const other = foot.points[point.side < 0 ? 1 : 0];
  const least = sunkUnder(ball, foot, other, surface);
  for (const reach of REACHES) {
    point.reach = reach;
    if (sunkUnder(ball, foot, point, surface) - Math.max(0, least) <= BRIDGED * ball.radius) return;
  }
  point.reach = 1;
}

/** How far the snow line under a point lies below where the point was planted. */
function sunkUnder(ball: Ball, foot: Foot, point: FootPoint, surface: Surface): number {
  const x = pointOf(ball, foot, point).x;
  return lineAt(surface, x, ball.radius) - surface.y - point.level;
}

/**
 * Weighs a ball with all that is frozen on it, and tells whether that weight lies over its flat. Only then can it
 * stand: a stack that has gone over has its weight beside its base.
 */
function weighStack(ball: SettledBall, bonds: readonly Bond[]): { mass: number; height: number } {
  const stack = carriedBy(ball, bonds);
  const { mass, x, y } = weigh(stack);
  ball.balanced = y < ball.y && Math.abs(x - ball.x) < HALF_WIDTH * ball.radius;
  if (ball.foot) for (const one of stack) (one as SettledBall).sheltered = true;
  return { mass, height: Math.max(ball.y + soleOf(ball) - y, 1) };
}

function hasFallen(ball: Ball, foot: Foot, surface: Surface): boolean {
  if (Math.abs(ball.angle - foot.angle) > FALLEN) return true;
  // Past the end of what it stood on there is no ground at all, which is infinitely far below.
  const ground = groundUnder(ball, foot, surface);
  return foot.points.every((point, end) => ground[end]! - pointOf(ball, foot, point).y > ADRIFT);
}

/** Where one end of the flat is now, from the ball's centre. */
function armOf(ball: Ball, foot: Foot, point: FootPoint): { x: number; y: number } {
  const turn = ball.angle - foot.angle;
  const across = point.side * point.reach * HALF_WIDTH * ball.radius;
  const down = soleOf(ball);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return { x: across * cos - down * sin, y: across * sin + down * cos };
}

function pointOf(ball: Ball, foot: Foot, point: FootPoint): { x: number; y: number } {
  const arm = armOf(ball, foot, point);
  return { x: ball.x + arm.x, y: ball.y + arm.y };
}

/**
 * Readies the two points for one substep. Each is an implicit spring and damper (as the neck of a joint is) solved
 * together with the joints above, so that a light ball carries a heavy one without being shaken by it.
 */
export function prepareFoot(ball: SettledBall, scene: Scene, settings: Settings, h: number): void {
  const foot = ball.foot;
  const surface = foot && surfaceById(scene, foot.surfaceId);
  if (!foot || !surface) return;

  // A little each substep: let down in whole steps, the stack would hop.
  ball.flat = Math.min(Math.max(ball.flat, ball.flatGoal), ball.flat + FLATTEN_RATE * h);
  const gravity = GRAVITY * settings.gravity;
  const half = HALF_WIDTH * ball.radius;
  const sink = Math.max(LEAST_SINK, (half * half) / (STIFFNESS_MARGIN * foot.height));
  const stiffness = (foot.mass * gravity) / (2 * sink); // each point: the two carry the weight `sink` deep
  const damping = DAMPING * Math.sqrt(2 * stiffness * foot.mass);
  const give = damping + h * stiffness;
  foot.softness = 1 / (h * give);
  foot.stretching = stiffness / give;
  const ground = groundUnder(ball, foot, surface);
  foot.points.forEach((point, end) => {
    const { x, y } = armOf(ball, foot, point);
    point.armX = x;
    point.armY = y;
    const pressed = ball.y + y - ground[end]! + sink;
    point.bears = pressed > 0;
    if (!point.bears) {
      point.anchor = ball.x + x - surface.x; // in the air it grips nothing
      point.load = point.drag = 0;
      return;
    }
    // What carries the weight, and from deeper down no more than eases it up again: pressed snow does not spring.
    point.biasY = Math.min(foot.stretching * pressed, foot.stretching * sink + EASES_UP);
    point.biasX = foot.stretching * (ball.x + x - surface.x - point.anchor);
    push(ball, point, point.drag, -point.load); // start from the last answer
  });
}

/** One pass of the solver over the two points. */
export function solveFoot(ball: SettledBall, settings: Settings): void {
  const foot = ball.foot!;
  for (const point of foot.points) {
    if (!point.bears) continue;
    const { armX, armY } = point;
    const down = ball.vy + ball.spin * armX;
    const giveY = 1 / ball.mass + (armX * armX) / ball.inertia + foot.softness;
    const load = Math.max(0, point.load + (down + point.biasY - foot.softness * point.load) / giveY);
    push(ball, point, 0, point.load - load);
    point.load = load;

    const along = ball.vx - ball.spin * armY;
    const giveX = 1 / ball.mass + (armY * armY) / ball.inertia + foot.softness;
    const limit = GRIP * settings.friction * load;
    const wanted = point.drag - (along + point.biasX + foot.softness * point.drag) / giveX;
    const drag = clamp(wanted, -limit, limit);
    push(ball, point, drag - point.drag, 0);
    point.drag = drag;
    point.slides = drag !== wanted;
  }
}

/** A point that slid takes its grip along, so that the stack does not spring back to where it was. */
export function dragFoot(ball: SettledBall): void {
  const foot = ball.foot!;
  for (const point of foot.points) {
    if (!point.bears || !point.slides) continue;
    const heldBy = (-foot.softness * point.drag) / foot.stretching; // px of stretch that the friction can hold
    point.anchor += point.biasX / foot.stretching - heldBy;
  }
}

/**
 * How hard a passing hand may push a ball of a stack, px/s²: enough to make the stack lean on its foot, whichever
 * ball is touched, and too little for one end to leave the ground. A stack that lies about is only nudged along.
 */
export function pushOnStack(ball: Ball, bonds: readonly Bond[], settings: Settings): number {
  const gravity = GRAVITY * settings.gravity; // it is the weight that keeps the foot down
  const stack = joinedWith([ball], bonds);
  for (const base of stack as Set<SettledBall>) {
    if (!base.foot) continue;
    const lever = Math.max(base.y + soleOf(base) - ball.y, base.radius);
    return (LEAN * gravity * base.foot.mass * HALF_WIDTH * base.radius) / (lever * ball.mass);
  }
  return (NUDGE * gravity * weigh(stack).mass) / ball.mass;
}

function push(ball: Ball, point: FootPoint, x: number, y: number): void {
  ball.vx += x / ball.mass;
  ball.vy += y / ball.mass;
  ball.spin += (point.armX * y - point.armY * x) / ball.inertia;
}

/**
 * World y under each point: what it packed. Both go down with the snow as far as it has sunk under the two alike; one
 * alone only where it has been dug away from under that end.
 */
function groundUnder(ball: Ball, foot: Foot, surface: Surface): [number, number] {
  const [left, right] = foot.points.map((point) => sunkUnder(ball, foot, point, surface)) as [number, number];
  if (left === Infinity && right === Infinity) return [Infinity, Infinity];
  const both = Math.max(0, Math.min(left, right));
  const under = (point: FootPoint, sunk: number) => {
    const alone = Math.max(0, sunk - both - BRIDGED * ball.radius);
    return surface.y + point.level + both + alone;
  };
  return [under(foot.points[0], left), under(foot.points[1], right)];
}

/** World y of what holds a ball up at `x`: the snow, run straight between columns, or the bare element. */
function lineAt(surface: Surface, x: number, radius: number): number {
  const across = x - surface.x;
  const field = surface.field;
  if (!field) {
    // Past its ends there is nothing.
    if (across < 0 || across > surface.width) return Infinity;
    return surface.y + roundedTop(surface.width, surface.radius, across);
  }
  const place = (x - surface.x - field.start) / CELL - 0.5;
  const column = Math.floor(place);
  const sink = sinkOf(radius);
  const left = supportAt(surface, column, sink);
  const right = supportAt(surface, column + 1, sink);
  if (left === Infinity) return right === Infinity ? Infinity : right;
  if (right === Infinity) return left;
  return left + (right - left) * (place - column);
}
