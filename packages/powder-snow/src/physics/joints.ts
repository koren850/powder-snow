/** When joints form, how a fresh one settles upright, and when a leaning one lets go (architecture, section 4.6). */
import type { Ball, Bond, Settings } from '../model';
import { createBond } from './bonds';
import { TOUCHING, type SettledBall } from './shape';
import type { Contact } from './solver';

const FORM_ANGLE = (32 * Math.PI) / 180; // from straight up; further out a ball rolls off instead
const FORM_SPEED = 40; // px/s between the two; faster is still a collision
const FORM_TIME = 0.05; // s of touching before they freeze together: wet grains sinter at once
const REFORM_TIME = 0.25; // the same for a pair that has been torn apart, so that it settles first
const FRESH_TIME = 0.8; // s during which the upper ball can still be pressed into place
const PRESS_RATE = 6; // 1/s towards the top
const CALM_LOWER = 20; // px/s; a rolling lower ball does not press anything into place
// A whole stack going over keeps its joints until it is nearly down; only a head far round the side of what still
// stands lets go.
const LEAN_LIMIT = (70 * Math.PI) / 180;
const LEAN_TIME = 0.12; // s beyond the limit, so that a single jolt does not count
// Wedged in a heap, a pair can freeze, be torn apart by its neighbours and freeze again for minutes, never resting.
const PATIENCE = 4; // times longer a wedged pair must lie together for each joint between them that broke under load
const FROM_THE_SIDE = 0.5; // cosine of 60° from upright: a touch further round than that wedges a ball in

const PAIR_BASE = 1e7; // more balls than a page will ever make, so that two ids make one number

export function pairKey(a: Ball, b: Ball): number {
  return a.id < b.id ? a.id * PAIR_BASE + b.id : b.id * PAIR_BASE + a.id;
}

export class Joints {
  private touching = new Map<number, number>(); // seconds each pair has been ready to freeze
  private touchingBefore = new Map<number, number>();
  private readonly leaning = new WeakMap<Bond, number>();
  private readonly torn = new Map<number, number>(); // joints each pair has had broken under load

  /** Notes a joint that broke under load. */
  tear(bond: Bond): void {
    const key = pairKey(bond.a, bond.b);
    this.torn.set(key, (this.torn.get(key) ?? 0) + 1);
  }

  /** A ball taken in the hand, or gone, starts afresh. */
  forgive(ball: Ball): void {
    for (const key of this.torn.keys()) {
      if (Math.floor(key / PAIR_BASE) === ball.id || key % PAIR_BASE === ball.id) this.torn.delete(key);
    }
  }

  /** Freezes together the pairs that have lain one on the other long enough. */
  form(contacts: readonly Contact[], count: number, bonds: Bond[], settings: Settings, dt: number): void {
    const { stickiness, maxStack } = settings;
    [this.touching, this.touchingBefore] = [this.touchingBefore, this.touching];
    this.touching.clear();
    if (stickiness <= 0) return;
    const wedged = findWedged(contacts, count);

    for (let i = 0; i < count; i++) {
      const { a, b, gap } = contacts[i]!;
      if (!b || gap > TOUCHING || a.held || b.held) continue;
      const upper = a.y < b.y ? a : b;
      const lower = a.y < b.y ? b : a;
      if (lower.level >= maxStack) continue;
      if (angleFromUp(Math.atan2(upper.y - lower.y, upper.x - lower.x)) > FORM_ANGLE) continue;
      if (Math.hypot(a.vx - b.vx, a.vy - b.vy) >= FORM_SPEED) continue;

      const key = pairKey(a, b);
      const time = (this.touchingBefore.get(key) ?? 0) + dt;
      const tears = this.torn.get(key) ?? 0;
      // A plain stack has nothing pressing on it from the side, and waits no longer however often it has torn.
      const patience = wedged.has(a) || wedged.has(b) ? PATIENCE ** tears : 1;
      // One that tore in the middle of a tall stack settles first: caught mid-wobble, it would hold the stack askew.
      const loose = patience === 1 && !(upper as SettledBall).carries;
      const needed = tears === 0 || loose ? FORM_TIME : REFORM_TIME * patience;
      if (time < needed || bonds.some((bond) => pairKey(bond.a, bond.b) === key)) this.touching.set(key, time);
      else bonds.push(createBond(upper, lower));
    }
  }

  /** Ages every joint, presses fresh ones upright and drops those that lean too far. */
  age(bonds: Bond[], dt: number): void {
    for (let i = bonds.length - 1; i >= 0; i--) {
      const bond = bonds[i]!;
      if (bond.a.asleep && bond.b.asleep) continue;
      bond.age += dt;
      pressUpright(bond, dt);
      if (this.hasLeantTooLong(bond, dt)) bonds.splice(i, 1);
    }
  }

  private hasLeantTooLong(bond: Bond, dt: number): boolean {
    const { a, b } = bond;
    // Either end: a stack that has tipped right over may rest on what was its upper ball.
    const standing = (a.support >= 0 || b.support >= 0) && !a.held && !b.held;
    const leans = standing && angleFromUp(bond.dirB + b.angle) > LEAN_LIMIT;
    const time = leans ? (this.leaning.get(bond) ?? 0) + dt : 0;
    this.leaning.set(bond, time);
    return time >= LEAN_TIME;
  }
}

/** The balls that a wall or another ball presses on from the side. */
function findWedged(contacts: readonly Contact[], count: number): Set<Ball> {
  const wedged = new Set<Ball>();
  for (let i = 0; i < count; i++) {
    const { a, b, gap, normalY } = contacts[i]!;
    if (gap > TOUCHING || Math.abs(normalY) >= FROM_THE_SIDE) continue;
    wedged.add(a);
    if (b) wedged.add(b);
  }
  return wedged;
}

function pressUpright(bond: Bond, dt: number): void {
  const { a, b } = bond;
  if (bond.age > FRESH_TIME || a.held || b.held || Math.hypot(b.vx, b.vy) > CALM_LOWER) return;
  // One far round the side has tipped over, not just landed askew.
  if (angleFromUp(bond.dirB + b.angle) > LEAN_LIMIT) return;
  // The ball is moved as well as the joint, so that pressing never strains what it is pressing together.
  const turn = wrap(-Math.PI / 2 - (bond.dirB + b.angle)) * Math.min(1, PRESS_RATE * dt);
  bond.dirA += turn;
  bond.dirB += turn;
  const x = a.x - b.x;
  const y = a.y - b.y;
  a.x = b.x + x * Math.cos(turn) - y * Math.sin(turn);
  a.y = b.y + x * Math.sin(turn) + y * Math.cos(turn);
}

function angleFromUp(direction: number): number {
  return Math.abs(wrap(direction + Math.PI / 2));
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
