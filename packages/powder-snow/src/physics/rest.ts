/** Which balls are held up by what, how a settled ball flattens, and sleeping (architecture, sections 4.6, 4.7). */
import { GRAVITY, type Air, type Ball, type Bond, type Scene, type Settings, type Surface } from '../model';
import { supportAt } from '../snow/around-balls';
import { columnAt } from '../snow/field';
import { footingOf, isFooted, isSwaying } from './foot';
import { windPush } from './forces';
import type { SettledBall } from './ball';
import { FLATTEN_RATE, sinkOf, SUPPORTING_NORMAL, TOUCHING } from './shape';
import type { Contact } from './solver';
import { surfaceById } from './under-ball';

const FLAT_ALONE = 0.08; // share of the radius a calm ball settles
const FLAT_LOADED = 0.14; // the same with others on top: weight shows
const ROUNDING_RATE = 1.4; // share per second; a ball set rolling is round again at once
const CALM_SPEED = 5; // px/s of travel and of rim speed under which a ball settles flat
// Sleep is judged by how far a ball has got, not by its speed: one leaning on another on soft snow trembles for ever
// at several px/s without going anywhere.
const CALM_REACH = 2; // px of travel, or of turning at the rim, that still counts as staying put
const SLEEP_AFTER = 0.5; // s of calm
const SPINS_FOR = 4; // s that a ball may turn in one place: in a heap of loose balls some would turn each other for ever
const WEDGED_AFTER = 2; // s of calm after which a ball that touches only a steep side of snow is held by it
const STEEP_ENOUGH = 0.5; // cosine of 60° from upright: a ball further to the side leans on, not stands on
// A ball held further to its sides than its flat would reach has nothing under it to flatten it.
const UPRIGHT = -0.95;
const SNOW_DROP = 0.5; // px the snow under a sleeping ball may sink before it wakes
const SNOW_HOLD = 0.15; // rolling resistance of a ball asleep on snow, as a share of gravity
const ELEMENT_HOLD = 0.03; // the same on a bare element

/** One ball resting on another. */
export interface Link {
  upper: Ball;
  lower: Ball;
}

export function findLinks(contacts: readonly Contact[], count: number, bonds: readonly Bond[]): Link[] {
  const links: Link[] = [];
  for (let i = 0; i < count; i++) {
    const { a, b, gap } = contacts[i]!;
    if (b && gap <= TOUCHING) links.push(a.y < b.y ? { upper: a, lower: b } : { upper: b, lower: a });
  }
  for (const { a, b } of bonds) links.push({ upper: a, lower: b });
  return links;
}

/** Works out each awake ball's surface and its height in a stack. `balls` must be ordered lowest first. */
export function findSupport(balls: readonly Ball[], contacts: readonly Contact[], count: number, links: Link[]): void {
  for (const ball of balls) {
    if (ball.asleep) continue;
    ball.support = -1;
    ball.level = 1;
    (ball as SettledBall).hangs = false;
  }
  for (let i = 0; i < count; i++) {
    const { a, b, gap, normalY, surfaceId } = contacts[i]!;
    if (b || a.held || surfaceId < 0 || gap > TOUCHING || normalY >= SUPPORTING_NORMAL) continue;
    const ball = a as SettledBall;
    if (!ball.asleep) ball.hangs = (ball.support < 0 || ball.hangs) && normalY > UPRIGHT;
    ball.support = surfaceId;
  }
  findCradled(contacts, count);
  for (const ball of balls) {
    if (!ball.asleep && !ball.held) ball.support = footingOf(ball) ?? ball.support;
  }
  for (const ball of balls) {
    if (ball.asleep || ball.held || ball.support >= 0) continue;
    for (const { upper, lower } of links) {
      // The ball below has been done already, because it is lower.
      if (upper !== ball || lower.support < 0 || lower.level < ball.level || !isOnTop(upper, lower)) continue;
      ball.support = lower.support;
      ball.level = lower.level + 1;
    }
  }
}

/**
 * A ball in a groove touches only its two steep sides, and rests on them all the same. So does one stuck between an
 * element and the side of the page, or between two elements. One in a narrow hole in the snow may touch a single side:
 * only the time that it stays there shows that it is held.
 */
function findCradled(contacts: readonly Contact[], count: number): void {
  // Which way the first side pushes, and what it is.
  const sides = new Map<Ball, { push: number; surfaceId: number; soft: boolean }>();
  for (let i = 0; i < count; i++) {
    const { a, b, gap, normalX, normalY, surfaceId, soft } = contacts[i]!;
    if (b || a.held || a.asleep || a.support >= 0 || gap > TOUCHING) continue;
    if (normalY >= 0 && !isStill(a)) continue; // it is falling past an upright side
    const side = sides.get(a);
    const isWedged = soft && normalY < 0 && (a as SettledBall).calmFor > WEDGED_AFTER;
    if (isWedged || (side && side.push * normalX < 0)) {
      a.support = Math.max(side?.surfaceId ?? -1, surfaceId); // the page's side is -1
      (a as SettledBall).hangs = !soft || side?.soft === false;
    } else sides.set(a, { push: normalX, surfaceId, soft });
  }
}

function isOnTop(upper: Ball, lower: Ball): boolean {
  return lower.y - upper.y >= STEEP_ENOUGH * Math.hypot(upper.x - lower.x, upper.y - lower.y);
}

/** Updates how long each ball has been still, and how far it has settled. */
export function settle(balls: readonly SettledBall[], links: readonly Link[], dt: number): void {
  for (const ball of balls) {
    if (ball.asleep) continue;
    if (!ball.held && !isSwaying(ball) && hasStayed(ball)) {
      ball.inPlaceFor += dt;
      if (ball.inPlaceFor < SPINS_FOR && hasTurned(ball)) {
        ball.calmFor = 0;
        ball.stillAngle = ball.angle;
      } else ball.calmFor += dt;
    } else startCalm(ball);

    ball.dent = Math.max(0, ball.dent - Math.abs(ball.spin) * dt);
    // Flattening keeps to the speed of the moment: a ball that flattens while it creeps tips itself down a slope.
    const still = !ball.held && isStill(ball);

    const resting = ball.support >= 0 && ball.level === 1 && !ball.hangs;
    const goal = resting ? (links.some((link) => link.lower === ball) ? FLAT_LOADED : FLAT_ALONE) : 0;
    // On its foot a ball is let down by the foot itself, and stays flat however it sways.
    if (isFooted(ball)) ball.flatGoal = still ? Math.max(goal, ball.flat) : ball.flat;
    else if (still) ball.flat = Math.min(goal, ball.flat + FLATTEN_RATE * dt);
    else ball.flat = Math.max(0, ball.flat - ROUNDING_RATE * dt);
  }
}

export function isStill(ball: Ball): boolean {
  return Math.hypot(ball.vx, ball.vy) < CALM_SPEED && Math.abs(ball.spin) * ball.radius < CALM_SPEED;
}

/** Counts the calm afresh from where the ball is now. */
export function startCalm(ball: SettledBall): void {
  ball.calmFor = ball.inPlaceFor = 0;
  ball.stillX = ball.x;
  ball.stillY = ball.y;
  ball.stillAngle = ball.angle;
}

function hasStayed(ball: SettledBall): boolean {
  return Math.hypot(ball.x - ball.stillX, ball.y - ball.stillY) < CALM_REACH;
}

function hasTurned(ball: SettledBall): boolean {
  return Math.abs(ball.angle - ball.stillAngle) * ball.radius >= CALM_REACH;
}

/** Puts to sleep every group of touching balls whose members have all been calm long enough. */
export function fallAsleep(balls: readonly SettledBall[], links: readonly Link[], scene: Scene): void {
  const groups = new Map<number, number>();
  for (const ball of balls) groups.set(ball.id, ball.id);
  // A ball may have broken since the links were found.
  const joined = links.filter(({ upper, lower }) => groups.has(upper.id) && groups.has(lower.id));
  // Spread the lowest id through each group until nothing changes.
  let changed = true;
  while (changed) {
    changed = false;
    for (const { upper, lower } of joined) {
      const low = Math.min(groups.get(upper.id)!, groups.get(lower.id)!);
      if (groups.get(upper.id) === low && groups.get(lower.id) === low) continue;
      groups.set(upper.id, low);
      groups.set(lower.id, low);
      changed = true;
    }
  }
  const restless = new Set<number>();
  for (const ball of balls) {
    if (!ball.asleep && ball.calmFor < SLEEP_AFTER) restless.add(groups.get(ball.id)!);
  }
  // A ball only leaning on others stands on nothing itself, but rests on whatever its group rests on.
  const grounds = new Map<number, number>();
  for (const ball of balls) {
    if (ball.support >= 0) grounds.set(groups.get(ball.id)!, ball.support);
  }
  for (const ball of balls) {
    if (ball.asleep || restless.has(groups.get(ball.id)!)) continue;
    // Something that hangs in the air (no gravity, say) has nothing to rest on and stays awake.
    const ground = ball.support >= 0 ? ball.support : grounds.get(groups.get(ball.id)!);
    if (ground === undefined) continue;
    ball.support = ground;
    ball.asleep = true;
    ball.tumbled = false;
    ball.group = groups.get(ball.id)!;
    ball.restLine = snowLine(ball, scene);
    ball.vx = ball.vy = ball.spin = 0;
    ball.previousX = ball.x;
    ball.previousY = ball.y;
    ball.previousAngle = ball.angle;
  }
}

/** Wakes this ball and everything that fell asleep with it. */
export function wake(ball: Ball, balls: readonly SettledBall[]): void {
  if (!ball.asleep) return;
  const { group } = ball as SettledBall;
  for (const other of balls) {
    if (!other.asleep || other.group !== group) continue;
    other.asleep = false;
    other.fresh = false; // what woke it moves it: it shall not stick
    other.calmFor = 0;
  }
}

/** Wakes the balls whose snow or surface has gone, and those the wind can now move. */
export function wakeDisturbed(balls: readonly SettledBall[], scene: Scene, air: Air, settings: Settings): void {
  for (const ball of balls) {
    if (!ball.asleep) continue;
    const surface = surfaceById(scene, ball.support);
    const gone = !surface?.active;
    const sunk = ball.level === 1 && snowLine(ball, scene) > ball.restLine + SNOW_DROP;
    if (gone || sunk || isBlown(ball, surface, air, settings)) wake(ball, balls);
  }
}

function isBlown(ball: Ball, surface: Surface, air: Air, settings: Settings): boolean {
  const onSnow = snowDepth(surface, ball.x) > 0;
  const hold = (onSnow ? SNOW_HOLD : ELEMENT_HOLD) * settings.rollingDrag * GRAVITY * settings.gravity;
  return windPush(ball, air, settings) > hold;
}

function snowDepth(surface: Surface, x: number): number {
  const column = columnAt(surface, x);
  return column < 0 ? 0 : surface.field!.depth[column]!;
}

/** World y of what holds the ball up in its own column. */
function snowLine(ball: Ball, scene: Scene): number {
  const surface = surfaceById(scene, ball.support);
  if (!surface?.field) return surface?.y ?? Infinity;
  const line = supportAt(surface, columnAt(surface, ball.x), sinkOf(ball.radius));
  return line === Infinity ? surface.y : line;
}
