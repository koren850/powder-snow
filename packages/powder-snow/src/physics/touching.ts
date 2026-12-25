/**
 * Everything the balls touch in one substep, and what becomes of each contact before and after the solving. Contacts are
 * reused from one substep to the next, so only the first `count` in `list` are real.
 */
import type { Ball, Bond, Scene, Settings } from '../model';
import type { SettledBall } from './ball';
import { checkImpact, type Broken } from './breaking';
import type { Debris } from './burst';
import { findContacts } from './collide';
import { isFooted } from './foot';
import { dentSnow } from './hollow';
import { pairKey } from './joints';
import { wake } from './rest';
import { SUPPORTING_NORMAL, TOUCHING } from './shape';
import { correctOverlap, liftOf, liftOutOfSnow, solveContact, type Contact } from './solver';

const UNDISTURBING_SPEED = 5; // px/s; anything faster wakes a sleeping ball it touches

export class Touching {
  readonly list: Contact[] = [];
  count = 0;
  private readonly lifts = new Map<Ball, number>(); // px, of this substep

  /** Finds them afresh, waking the sleepers that a moving ball reaches. `balls` are ordered lowest first. */
  find(balls: readonly SettledBall[], bonds: readonly Bond[], scene: Scene, settings: Settings, h: number): void {
    this.count = findContacts(balls, scene, settings, this.list);
    this.wakeTouched(balls, h);
    if (bonds.length > 0) this.dropJoined(bonds);
    this.leaveToFeet();
  }

  /** Calls `broken` for each ball that these hits will break. To be asked before the hits are solved. */
  findBroken(h: number, scene: Scene, settings: Settings, broken: Broken): void {
    for (let i = 0; i < this.count; i++) checkImpact(this.list[i]!, h, scene, settings, broken);
  }

  /** Where the snow gives way under a landing ball that does not break, none of it stops that ball in this substep. */
  dentLandings(
    breaks: (ball: Ball) => boolean,
    scene: Scene,
    settings: Settings,
    debris: Debris,
    random: () => number,
    h: number,
  ): void {
    for (let i = 0; i < this.count; i++) {
      const contact = this.list[i]!;
      if (contact.spare || !contact.soft || breaks(contact.a)) continue;
      if (!dentSnow(contact, scene, settings, debris, random, h)) continue;
      for (let j = 0; j < this.count; j++) {
        const other = this.list[j]!;
        if (other.a === contact.a && other.soft) other.spare = true;
      }
    }
  }

  /** One pass of the solver over all of them. */
  solve(h: number): void {
    for (let i = 0; i < this.count; i++) {
      if (!this.list[i]!.spare) solveContact(this.list[i]!, h);
    }
  }

  /** Snow lifts a ball by the most that any one of its contacts asks for: added up, they would raise it like a lift. */
  partOverlapping(h: number, gravity: number): void {
    const lifts = this.lifts;
    lifts.clear();
    for (let i = 0; i < this.count; i++) {
      const contact = this.list[i]!;
      if (contact.spare) continue;
      if (!contact.soft) {
        correctOverlap(contact, h);
        continue;
      }
      const lift = liftOf(contact, h);
      if (lift > (lifts.get(contact.a) ?? 0)) lifts.set(contact.a, lift);
    }
    for (const [ball, lift] of lifts) liftOutOfSnow(ball, lift, gravity);
  }

  /** A moving ball wakes the sleeping one it reaches, or will reach in this substep. */
  private wakeTouched(balls: readonly SettledBall[], h: number): void {
    for (let i = 0; i < this.count; i++) {
      const { a, b, gap, closing } = this.list[i]!;
      // A fast ball would otherwise stop, and shatter, against a sleeper that never gives way.
      if (!b || a.asleep === b.asleep || gap > Math.max(TOUCHING, closing * h)) continue;
      const [sleeper, awake] = a.asleep ? [a, b] : [b, a];
      if (awake.held || Math.hypot(awake.vx, awake.vy) > UNDISTURBING_SPEED) wake(sleeper, balls);
    }
  }

  /** A ball that is gone touches nothing: left here, it would freeze to the ball it lay on, unseen. */
  forget(ball: Ball): void {
    this.keep(({ a, b }) => a !== ball && b !== ball);
  }

  /** Two joined balls are held by their joint alone; friction between them would fight it. */
  private dropJoined(bonds: readonly Bond[]): void {
    const joined = new Set(bonds.map((bond) => pairKey(bond.a, bond.b)));
    this.keep(({ a, b }) => !b || !joined.has(pairKey(a, b)));
  }

  private keep(wanted: (contact: Contact) => boolean): void {
    let kept = 0;
    for (let i = 0; i < this.count; i++) {
      const contact = this.list[i]!;
      if (!wanted(contact)) continue;
      this.list[i] = this.list[kept]!;
      this.list[kept++] = contact;
    }
    this.count = kept;
  }

  /**
   * A ball on its feet is held up by them alone. The contacts under it say what holds it and how hard it was hit, and
   * take no part in the solving.
   */
  private leaveToFeet(): void {
    for (let i = 0; i < this.count; i++) {
      const contact = this.list[i]!;
      contact.spare = !contact.b && contact.normalY < SUPPORTING_NORMAL && isFooted(contact.a);
    }
  }
}
