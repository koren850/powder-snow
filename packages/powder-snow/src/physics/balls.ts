/** All balls and their joints, and one step of their lives (architecture, section 4.2, steps 3 to 5). */
import { GRAVITY } from '../model';
import type { Air, Ball, Bond, BreakReason, Grip, Ledger, Pusher, Scene, Settings, Spill, WorldEvent } from '../model';
import { bondLoad, prepareBond, solveBond } from './bonds';
import { checkImpact, crumble } from './breaking';
import { findContacts } from './collide';
import { rollUp, stampBalls } from './footprint';
import { applyGravityAndAir, limitSpeed } from './forces';
import { applyGrip, applyPusher } from './hand-forces';
import { Joints, pairKey } from './joints';
import { enforceLimits, SnowmanWatch } from './limits';
import { fallAsleep, findLinks, findSupport, settle, wake, wakeDisturbed, type Link } from './rest';
import { setBallArea, TOUCHING, type SettledBall } from './shape';
import { correctOverlap, solveContact, type Contact } from './solver';

export { setBallArea };

const SUBSTEPS = 8;
const ITERATIONS = 8; // passes of the solver per substep; enough for a stack of twelve to stand
const UNDISTURBING_SPEED = 5; // px/s; anything faster wakes a sleeping ball it touches

export class BallSet {
  readonly list: Ball[] = [];
  readonly bonds: Bond[] = [];
  grip: Grip | null = null;
  pusher: Pusher | null = null;

  private readonly random: () => number;
  private readonly joints = new Joints();
  private readonly contacts: Contact[] = [];
  private contactCount = 0;
  private readonly lowestFirst: SettledBall[] = [];
  private readonly broken = new Map<Ball, number>(); // with the sideways speed each had before the hit
  private readonly markBroken = (ball: Ball): void => void this.broken.set(ball, ball.vx);
  private readonly awakeBonds: Bond[] = [];
  private readonly snowmen = new SnowmanWatch();
  private nextId = 1;

  constructor(random: () => number) {
    this.random = random;
  }

  /** Does not touch the ledger. */
  add(x: number, y: number, area: number, vx = 0, vy = 0): Ball {
    const ball: SettledBall = {
      id: this.nextId++,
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
      seed: this.random(),
      flat: 0,
      group: 0,
      restLine: 0,
    };
    setBallArea(ball, area);
    this.list.push(ball);
    return ball;
  }

  remove(ball: Ball): void {
    const index = this.list.indexOf(ball);
    if (index < 0) return;
    wake(ball, this.settled());
    for (let i = this.bonds.length - 1; i >= 0; i--) {
      const { a, b } = this.bonds[i]!;
      if (a !== ball && b !== ball) continue;
      wake(a === ball ? b : a, this.settled());
      this.bonds.splice(i, 1);
    }
    if (this.grip?.ball === ball) this.grip = null;
    this.snowmen.forget(ball);
    this.list.splice(index, 1);
  }

  /** The ball at this point, allowing `slack` px around it; the nearest if several. */
  under(x: number, y: number, slack: number): Ball | null {
    let found: Ball | null = null;
    let nearest = slack;
    for (const ball of this.list) {
      const outside = Math.hypot(ball.x - x, ball.y - y) - ball.radius;
      if (outside > nearest) continue;
      found = ball;
      nearest = outside;
    }
    return found;
  }

  grab(ball: Ball, x: number, y: number): void {
    this.release();
    wake(ball, this.settled());
    ball.held = true;
    ball.support = -1;
    ball.level = 1;
    this.grip = { ball, goalX: ball.x, goalY: ball.y, offsetX: x - ball.x, offsetY: y - ball.y };
  }

  release(): void {
    if (!this.grip) return;
    this.grip.ball.held = false;
    this.grip.ball.calmFor = 0;
    this.grip = null;
  }

  breakApart(ball: Ball, reason: BreakReason, spill: Spill, events: WorldEvent[]): void {
    this.crumbleAway(ball, ball.vx, reason, spill, events);
  }

  /** Moves everything resting on a surface along with it, without giving it any speed. */
  carry(surfaceId: number, dx: number, dy: number): void {
    const carried = new Set(this.list.filter((ball) => ball.support === surfaceId));
    for (let size = 0; size !== carried.size;) {
      size = carried.size;
      for (const { a, b } of this.bonds) {
        if (carried.has(b)) carried.add(a);
        if (carried.has(a)) carried.add(b);
      }
    }
    for (const ball of carried) {
      ball.x += dx;
      ball.y += dy;
      ball.previousX += dx;
      ball.previousY += dy;
      (ball as SettledBall).restLine += dy;
    }
  }

  wakeAll(): void {
    for (const ball of this.list) {
      if (!ball.asleep) continue;
      ball.asleep = false;
      ball.calmFor = 0;
    }
  }

  step(
    dt: number,
    scene: Scene,
    air: Air,
    settings: Settings,
    spill: Spill,
    events: WorldEvent[],
    ledger: Ledger,
  ): void {
    wakeDisturbed(this.settled(), scene, air, settings);
    for (const ball of this.list) {
      ball.previousX = ball.x;
      ball.previousY = ball.y;
      ball.previousAngle = ball.angle;
    }
    for (let substep = 0; substep < SUBSTEPS; substep++) {
      this.substep(dt / SUBSTEPS, scene, air, settings, spill, events);
    }
    rollUp(this.list, scene, settings);
    this.removeFallen(scene, ledger);

    const links = this.rest(dt);
    this.joints.form(this.contacts, this.contactCount, this.bonds, settings.stickiness, dt);
    this.joints.age(this.bonds, dt);
    enforceLimits(this, settings, spill, events);
    this.snowmen.announce(this.list, this.bonds, events);
    fallAsleep(this.settled(), links, scene);
  }

  private settled(): SettledBall[] {
    return this.list as SettledBall[];
  }

  private substep(h: number, scene: Scene, air: Air, settings: Settings, spill: Spill, events: WorldEvent[]): void {
    for (const ball of this.list) {
      if (!ball.asleep && !ball.held) applyGravityAndAir(ball, air, settings, h);
    }
    if (this.grip) applyGrip(this.grip, scene, settings, h);
    if (this.pusher) {
      applyPusher(this.list, this.pusher, h);
      this.wakePushed();
    }

    this.findContacts(scene, settings);
    this.findBroken(h, scene, settings);
    this.solve(h, settings);

    for (const ball of this.list) {
      if (ball.asleep) continue;
      limitSpeed(ball);
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;
      ball.angle += ball.spin * h;
    }
    const gravity = GRAVITY * settings.gravity;
    for (let i = 0; i < this.contactCount; i++) correctOverlap(this.contacts[i]!, h, gravity);

    for (const [ball, vx] of this.broken) this.crumbleAway(ball, vx, 'impact', spill, events);
    // Every substep, so that a rolling ball ploughs into loose snow before it can run up it like a ramp.
    stampBalls(this.list, scene, settings, spill);
  }

  private wakePushed(): void {
    for (const ball of this.settled()) {
      if (ball.asleep && ball.calmFor === 0) wake(ball, this.settled());
    }
  }

  private sortLowestFirst(): void {
    const balls = this.settled();
    this.lowestFirst.length = balls.length;
    for (let i = 0; i < balls.length; i++) this.lowestFirst[i] = balls[i]!;
    this.lowestFirst.sort((first, second) => second.y - first.y);
  }

  private findContacts(scene: Scene, settings: Settings): void {
    this.sortLowestFirst();
    let count = findContacts(this.lowestFirst, scene, settings, this.contacts);
    this.wakeTouched(count);
    if (this.bonds.length > 0) count = this.dropJoined(count);
    this.contactCount = count;
  }

  /** A moving ball wakes the sleeping one it reaches. */
  private wakeTouched(count: number): void {
    for (let i = 0; i < count; i++) {
      const { a, b, gap } = this.contacts[i]!;
      if (!b || a.asleep === b.asleep || gap > TOUCHING) continue;
      const awake = a.asleep ? b : a;
      if (awake.held || Math.hypot(awake.vx, awake.vy) > UNDISTURBING_SPEED) {
        wake(a.asleep ? a : b, this.settled());
      }
    }
  }

  /** Two joined balls are held by their joint alone; friction between them would fight it. */
  private dropJoined(count: number): number {
    const joined = new Set(this.bonds.map((bond) => pairKey(bond.a, bond.b)));
    let kept = 0;
    for (let i = 0; i < count; i++) {
      const contact = this.contacts[i]!;
      if (contact.b && joined.has(pairKey(contact.a, contact.b))) continue;
      this.contacts[i] = this.contacts[kept]!;
      this.contacts[kept++] = contact;
    }
    return kept;
  }

  /** Notes the balls this substep's hits will break, before the hits are solved. */
  private findBroken(h: number, scene: Scene, settings: Settings): void {
    this.broken.clear();
    for (let i = 0; i < this.contactCount; i++) {
      checkImpact(this.contacts[i]!, h, scene, settings, this.markBroken);
    }
  }

  private solve(h: number, settings: Settings): void {
    const bonds = this.awakeBonds;
    bonds.length = 0;
    for (const bond of this.bonds) if (!bond.a.asleep || !bond.b.asleep) bonds.push(bond);
    for (const bond of bonds) prepareBond(bond, h);
    for (let iteration = 0; iteration < ITERATIONS; iteration++) {
      for (const bond of bonds) solveBond(bond);
      for (let i = 0; i < this.contactCount; i++) solveContact(this.contacts[i]!, h);
    }
    for (const bond of bonds) {
      if (bondLoad(bond, h, settings.stickiness) > 1) this.bonds.splice(this.bonds.indexOf(bond), 1);
    }
  }

  private rest(dt: number): Link[] {
    const balls = this.settled();
    this.sortLowestFirst();
    // Contacts may still name a ball that broke in the last substep.
    const links = findLinks(this.contacts, this.contactCount, this.bonds).filter(
      ({ upper, lower }) => this.list.includes(upper) && this.list.includes(lower),
    );
    findSupport(this.lowestFirst, this.contacts, this.contactCount, links);
    settle(balls, links, dt);
    return links;
  }

  /** Without a ground, whatever leaves the bottom of the world is gone. */
  private removeFallen(scene: Scene, ledger: Ledger): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const ball = this.list[i]!;
      if (ball.y - ball.radius <= scene.height) continue;
      ledger.lost += ball.area;
      this.remove(ball);
    }
  }

  private crumbleAway(ball: Ball, vx: number, reason: BreakReason, spill: Spill, events: WorldEvent[]): void {
    if (!this.list.includes(ball)) return;
    events.push({ type: 'break', x: ball.x, y: ball.y, radius: ball.radius, reason });
    crumble(ball, vx, spill, this.random);
    this.remove(ball);
  }
}
