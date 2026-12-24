/**
 * What a stack stands on (architecture, section 4.6): the two ends of the flat under its lowest ball, each a stiff,
 * damped spring into the snow which only pushes, and grips sideways as far as friction allows. Sway, rocking and
 * toppling are not written anywhere: they follow from those two points. While both bear, they resist a tilt; past
 * that one lifts and the stack turns about the other; once the weight is outside it, gravity takes the stack over.
 */
import { roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY, type Ball, type Bond, type Scene, type Settings, type Surface } from '../model';
import { supportAt } from '../snow/field';
import { sinkOf, soleOf, type SettledBall } from './shape';

const HALF_WIDTH = 0.5; // of the radius: the flat that a loaded ball settles to (rest.ts) is this wide each way
// How many times stiffer the two points are against tipping than the weight above them is in tipping. Snow holding a
// snowman is that much to spare, and it makes one of the default size rock a little over twice a second.
const STIFFNESS_MARGIN = 7;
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

interface FootPoint {
  side: -1 | 1;
  anchor: number; // x the point grips, from the surface's left edge
  level: number; // where it stood when planted, px below the surface's top edge
  reach: number; // share of the way out to the end of the flat that it bears at
}

export interface Foot {
  surfaceId: number; // what it stands on, contacts or no contacts: rocking lifts it clear of them
  angle: number; // the ball's angle when it was planted: the angle it stands at
  points: [FootPoint, FootPoint];
  mass: number; // of everything it carries, itself included
  height: number; // of the weight above the underside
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
    if (ball.foot && hasFallen(ball, ball.foot, surface)) {
      ball.foot = null;
      ball.toppled = true;
    }
    if (ball.foot) {
      weigh(ball.foot, ball, bonds);
      for (const point of ball.foot.points) findEdge(ball, ball.foot, point, surface);
    } else if (ball.level === 1 && !ball.toppled && isCalm(ball)) plant(ball, surface, bonds);
    ball.flatTurn = ball.foot ? ball.angle - ball.foot.angle : 0;
  }
}

function surfaceUnder(ball: SettledBall, scene: Scene): Surface | undefined {
  const under = ball.foot?.surfaceId ?? ball.support;
  return under < 0 ? undefined : scene.surfaces.find((candidate) => candidate.id === under && candidate.active);
}

function lift(ball: SettledBall): void {
  ball.foot = null;
  ball.flatTurn = 0;
  if (ball.held || !ball.carries) ball.toppled = false;
}

function isCalm(ball: Ball): boolean {
  return Math.hypot(ball.vx, ball.vy) < PLANT_SPEED && Math.abs(ball.spin) * ball.radius < PLANT_SPEED;
}

function plant(ball: SettledBall, surface: Surface, bonds: readonly Bond[]): void {
  const at = (side: -1 | 1) => {
    const anchor = ball.x + side * HALF_WIDTH * ball.radius - surface.x;
    return { side, anchor, level: ball.y + soleOf(ball) - surface.y, reach: 1 };
  };
  const foot: Foot = { surfaceId: surface.id, angle: ball.angle, points: [at(-1), at(1)], mass: 0, height: 0 };
  weigh(foot, ball, bonds);
  ball.foot = foot;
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

/** The mass of the stack and how high its middle of mass is, from the balls joined on from below upwards. */
function weigh(foot: Foot, base: Ball, bonds: readonly Bond[]): void {
  const stack = new Set<Ball>([base]);
  for (let size = 0; size !== stack.size;) {
    size = stack.size;
    for (const { a, b } of bonds) if (stack.has(b)) stack.add(a);
  }
  let mass = 0;
  let moment = 0;
  const underside = base.y + soleOf(base);
  for (const ball of stack) {
    (ball as SettledBall).sheltered = true;
    mass += ball.mass;
    moment += ball.mass * (underside - ball.y);
  }
  foot.mass = mass;
  foot.height = Math.max(moment / mass, 1);
}

function hasFallen(ball: Ball, foot: Foot, surface: Surface): boolean {
  if (Math.abs(ball.angle - foot.angle) > FALLEN) return true;
  return foot.points.every((point) => {
    const at = pointOf(ball, foot, point);
    return groundUnder(ball, foot, surface)[point.side < 0 ? 0 : 1] - at.y > ADRIFT;
  });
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

/** Gives the lowest ball of a stack the push of its two points for one substep. */
export function standOn(ball: SettledBall, scene: Scene, settings: Settings, h: number): void {
  const foot = ball.foot;
  const surface = foot && scene.surfaces.find((candidate) => candidate.id === foot.surfaceId);
  if (!foot || !surface) return;

  const gravity = GRAVITY * settings.gravity;
  const half = HALF_WIDTH * ball.radius;
  const sink = Math.max(LEAST_SINK, (half * half) / (STIFFNESS_MARGIN * foot.height));
  const stiffness = (foot.mass * gravity) / (2 * sink); // each point: the two carry the weight `sink` deep
  const damping = DAMPING * Math.sqrt(2 * stiffness * foot.mass);
  // Both pushes are worked out before either acts, or one end would feel the other's and the stack would creep.
  const ground = groundUnder(ball, foot, surface);
  const pushes = foot.points.map((point, end) => {
    const pressed = pointOf(ball, foot, point).y - ground[end]! + sink;
    return push(ball, foot, point, surface, pressed, stiffness, damping, settings);
  });
  for (const { arm, x, y } of pushes) {
    ball.vx += (x * h) / ball.mass;
    ball.vy += (y * h) / ball.mass;
    ball.spin += ((arm.x * y - arm.y * x) * h) / ball.inertia;
  }
}

function push(
  ball: Ball,
  foot: Foot,
  point: FootPoint,
  surface: Surface,
  pressed: number,
  stiffness: number,
  damping: number,
  settings: Settings,
): { arm: { x: number; y: number }; x: number; y: number } {
  const arm = armOf(ball, foot, point);
  const x = ball.x + arm.x;
  if (pressed <= 0) {
    point.anchor = x - surface.x; // in the air it grips nothing
    return { arm, x: 0, y: 0 };
  }
  const load = Math.max(0, stiffness * pressed + damping * (ball.vy + ball.spin * arm.x));
  const stretch = x - surface.x - point.anchor;
  const wanted = -stiffness * stretch - damping * (ball.vx - ball.spin * arm.y);
  const limit = GRIP * settings.friction * load;
  const along = clamp(wanted, -limit, limit);
  // It slides: what it grips follows, so that the stack does not spring back to where it was.
  if (along !== wanted) point.anchor = x - surface.x + along / stiffness;
  return { arm, x: along, y: -load };
}

/**
 * World y under each point: what it packed. Both go down with the snow as far as it has sunk under the two alike; one
 * alone only where it has been dug away from under that end.
 */
function groundUnder(ball: Ball, foot: Foot, surface: Surface): [number, number] {
  const [left, right] = foot.points.map((point) => sunkUnder(ball, foot, point, surface)) as [number, number];
  const both = Math.max(0, Math.min(left, right));
  const under = (point: FootPoint, sunk: number) => {
    const alone = Math.max(0, sunk - both - BRIDGED * ball.radius);
    return surface.y + point.level + both + alone;
  };
  return [under(foot.points[0], left), under(foot.points[1], right)];
}

/** World y of what holds a ball up at `x`: the snow, run straight between columns, or the bare element. */
function lineAt(surface: Surface, x: number, radius: number): number {
  const face = surface.y + roundedTop(surface.width, surface.radius, clamp(x - surface.x, 0, surface.width));
  const field = surface.field;
  if (!field) return face;
  const place = (x - surface.x - field.start) / CELL - 0.5;
  const column = Math.floor(place);
  const sink = sinkOf(radius);
  const left = supportAt(surface, column, sink);
  const right = supportAt(surface, column + 1, sink);
  if (left === Infinity) return right === Infinity ? Infinity : right;
  if (right === Infinity) return left;
  return left + (right - left) * (place - column);
}
