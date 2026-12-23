/** When joints form, how a fresh one settles upright, and when a leaning one lets go (architecture, section 4.6). */
import type { Ball, Bond } from '../model';
import { createBond } from './bonds';
import { TOUCHING } from './shape';
import type { Contact } from './solver';

const FORM_ANGLE = (32 * Math.PI) / 180; // from straight up; further out a ball rolls off instead
const FORM_SPEED = 40; // px/s between the two; faster is still a collision
const FORM_TIME = 0.25; // s of touching before they freeze together
const FRESH_TIME = 0.8; // s during which the upper ball can still be pressed into place
const PRESS_RATE = 6; // 1/s towards the top
const CALM_LOWER = 20; // px/s; a rolling lower ball does not press anything into place
const LEAN_LIMIT = (40 * Math.PI) / 180;
const LEAN_TIME = 0.12; // s beyond the limit, so that a single jolt does not count

export function pairKey(a: Ball, b: Ball): number {
  return a.id < b.id ? a.id * 1e7 + b.id : b.id * 1e7 + a.id;
}

export class Joints {
  private touching = new Map<number, number>(); // seconds each pair has been ready to freeze
  private touchingBefore = new Map<number, number>();
  private readonly leaning = new WeakMap<Bond, number>();

  /** Freezes together the pairs that have lain one on the other long enough. */
  form(contacts: readonly Contact[], count: number, bonds: Bond[], stickiness: number, dt: number): void {
    [this.touching, this.touchingBefore] = [this.touchingBefore, this.touching];
    this.touching.clear();
    if (stickiness <= 0) return;

    for (let i = 0; i < count; i++) {
      const { a, b, gap } = contacts[i]!;
      if (!b || gap > TOUCHING || a.held || b.held) continue;
      const upper = a.y < b.y ? a : b;
      const lower = a.y < b.y ? b : a;
      if (angleFromUp(Math.atan2(upper.y - lower.y, upper.x - lower.x)) > FORM_ANGLE) continue;
      if (Math.hypot(a.vx - b.vx, a.vy - b.vy) >= FORM_SPEED) continue;

      const key = pairKey(a, b);
      const time = (this.touchingBefore.get(key) ?? 0) + dt;
      if (time < FORM_TIME || bonds.some((bond) => pairKey(bond.a, bond.b) === key)) this.touching.set(key, time);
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
    const standing = b.support >= 0 && !a.held && !b.held;
    const leans = standing && angleFromUp(bond.dirB + b.angle) > LEAN_LIMIT;
    const time = leans ? (this.leaning.get(bond) ?? 0) + dt : 0;
    this.leaning.set(bond, time);
    return time >= LEAN_TIME;
  }
}

function pressUpright(bond: Bond, dt: number): void {
  const { a, b } = bond;
  if (bond.age > FRESH_TIME || a.held || b.held || Math.hypot(b.vx, b.vy) > CALM_LOWER) return;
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
