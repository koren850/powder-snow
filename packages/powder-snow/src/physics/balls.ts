/** All balls and their joints, and one step of their lives (architecture, section 4.2, steps 3 to 5). */
import {
  GRAVITY,
  type Air,
  type Ball,
  type Bond,
  type BreakReason,
  type Grip,
  type Ledger,
  type Pusher,
  type Scene,
  type Settings,
  type Spill,
  type Surface,
  type WorldEvent,
} from '../model';
import { heightUnder } from '../snow/around-balls';
import { columnAt } from '../snow/field';
import { createBall, type SettledBall } from './ball';
import { bondLoad, crackBond, prepareBond, solveBond, yieldBond } from './bonds';
import type { Broken, Hit } from './breaking';
import { chip, crumble, type Debris } from './burst';
import { carryStack, loadOf, solveWrist, type Load } from './carry';
import { crushSnow } from './crush';
import { dragFoot, prepareFoot, pushOnStack, solveFoot, updateFeet } from './foot';
import { stampBalls } from './footprint';
import { applyGravityAndAir, limitSpeed } from './forces';
import { applyGrip, applyPusher, strike, type Point } from './hand-forces';
import { Joints } from './joints';
import { keepInside } from './keep-inside';
import { enforceLimits, SnowmanWatch } from './limits';
import { fallAsleep, findLinks, findSupport, settle, wake, wakeDisturbed, type Link } from './rest';
import { byHeight } from './shape';
import { comeOut, slipUnder } from './shove';
import { findSqueezed } from './squeezed';
import { joinedWith } from './stack';
import { Touching } from './touching';
import { rollUp } from './track';

const SUBSTEPS = 8;
// Times what a joint takes while its stack is carried, or a brisk hand would tear it apart. What hangs from the hand
// swings, which pulls and bends the necks far more than standing on it does.
const HELD_STRENGTH = { standing: 10, hanging: 25 };
const STEADYING = 20; // 1/s of a footed stack's speed taken away for less motion: close to critical for its rock
const SWIPE_STEPS = 6; // 0.1 s; a pointer that takes longer to cross a ball is pushing it, not swiping
const ITERATIONS = 8; // passes of the solver per substep; enough for a stack of twelve to stand
const STACK_PASSES = 2; // of joints and feet in each of those: a light ball under a heavy one takes more to agree
const STOPPED = 20; // px/s down under which a landing is over; into its hollow a ball goes at 40 or more
const SET_DOWN_SPEED = 120; // px/s; a stack let go slower than this is put down, faster it is thrown

/** What the balls live among, and where what they do goes. */
export interface Surroundings {
  scene: Scene;
  air: Air;
  settings: Settings;
  spill: Spill;
  events: WorldEvent[];
  ledger: Ledger;
}

// Of its radius up or down from its middle, how far a pointer pushes a ball: higher up, a hand is reaching for it.
const SHOULDER = 0.8;

export class BallSet {
  readonly list: SettledBall[] = [];
  readonly bonds: Bond[] = [];
  readonly waiting = new Map<number, { balls: SettledBall[]; bonds: Bond[] }>(); // by the hidden surface they rest on
  grip: Grip | null = null;
  pusher: Pusher | null = null;
  // The page has got narrower, or balls have come back to one that had. Seen to in the next step, once the elements that
  // moved with the page have taken their balls along.
  mayBeOutside = false;
  steady = false; // for a visitor who asks for less motion: a stack comes back without swaying to and fro

  private load: Load | null = null; // the stack in the hand
  private readonly joints = new Joints();
  private readonly pusherTrail: Point[] = []; // where the pushing pointer was in the last steps, oldest first
  private readonly touching = new Touching();
  private readonly lowestFirst: SettledBall[] = []; // the same balls as `list`, as they were last sorted
  private readonly broken = new Map<Ball, Hit>(); // with the hardest hit on each
  private readonly markBroken: Broken = (ball, hit) => {
    if (hit.speed > (this.broken.get(ball)?.speed ?? 0)) this.broken.set(ball, hit);
  };
  private readonly awakeBonds: Bond[] = [];
  private readonly snowmen = new SnowmanWatch();
  private nextId = 1;
  private around!: Surroundings; // of the step in hand

  constructor(
    private readonly random: () => number,
    private readonly debris: Debris, // where broken balls go
  ) {}

  /** Does not touch the ledger. */
  add(x: number, y: number, area: number, vx = 0, vy = 0): SettledBall {
    const ball = createBall(this.nextId++, x, y, area, vx, vy, this.random());
    this.list.push(ball);
    this.lowestFirst.push(ball);
    return ball;
  }

  remove(ball: Ball): void {
    const index = this.list.indexOf(ball as SettledBall);
    if (index < 0) return;
    wake(ball, this.list);
    for (let i = this.bonds.length - 1; i >= 0; i--) {
      const { a, b } = this.bonds[i]!;
      if (a !== ball && b !== ball) continue;
      wake(a === ball ? b : a, this.list);
      this.bonds.splice(i, 1);
    }
    if (this.grip?.ball === ball) this.grip = null;
    this.updateLoad();
    this.snowmen.forget(ball);
    this.joints.forgive(ball);
    this.touching.forget(ball);
    this.list.splice(index, 1);
    this.lowestFirst.splice(this.lowestFirst.indexOf(ball as SettledBall), 1);
  }

  /** The ball at this point, allowing `slack` px around it; the nearest if several. */
  under(x: number, y: number, slack: number): SettledBall | null {
    let found: SettledBall | null = null;
    let nearest = slack;
    for (const ball of this.list) {
      const outside = Math.hypot(ball.x - x, ball.y - y) - ball.radius;
      if (outside > nearest) continue;
      found = ball;
      nearest = outside;
    }
    return found;
  }

  /** The free ball that a pointer going to this side comes up against, and is not on already. */
  besideOf(x: number, y: number, side: number, reach: number): SettledBall | null {
    const ball = this.under(x, y, reach);
    if (!ball || this.isJoined(ball) || (ball.x - x) * side <= 0) return null;
    // From above its shoulder the hand is coming to take it.
    return Math.hypot(ball.x - x, ball.y - y) > ball.radius && Math.abs(y - ball.y) < SHOULDER * ball.radius
      ? ball
      : null;
  }

  grab(ball: Ball, x: number, y: number): void {
    this.release();
    wake(ball, this.list);
    this.joints.forgive(ball);
    // The hand packs it round again.
    Object.assign(ball as SettledBall, { held: true, foot: null, support: -1, level: 1, dent: 0, tumbled: false });
    this.grip = { ball, goalX: ball.x, goalY: ball.y, offsetX: x - ball.x, offsetY: y - ball.y };
    this.updateLoad();
  }

  release(): void {
    if (!this.grip) return;
    const { ball } = this.grip;
    ball.held = false;
    (ball as SettledBall).fresh = true;
    ball.calmFor = 0;
    this.grip = null;
    this.load = null;
    if (this.isJoined(ball) && Math.hypot(ball.vx, ball.vy) < SET_DOWN_SPEED) this.setDown(ball);
  }

  /** Stops a stack where it is: rolling on with the last of the hand's speed, its base would tip it over. */
  private setDown(ball: Ball): void {
    for (const one of joinedWith([ball], this.bonds)) one.vx = one.vy = one.spin = 0;
  }

  breakApart(ball: Ball, reason: BreakReason, events: WorldEvent[]): void {
    this.crumbleAway(ball, null, reason, events);
  }

  /** Moves everything resting on a surface along with it, without giving it any speed, and returns it. */
  carry(surfaceId: number, dx: number, dy: number): ReadonlySet<Ball> {
    const resting = this.restingOn(surfaceId);
    for (const ball of resting) {
      ball.x += dx;
      ball.y += dy;
      ball.previousX += dx;
      ball.previousY += dy;
      (ball as SettledBall).restLine += dy;
    }
    return resting;
  }

  /**
   * Moves what stands on a surface, each stack in one piece, when the snow under it is `times` as deep at once. What the
   * hand carries is not moved: the hand lifts it out of snow that has got deeper, at its own pace.
   */
  riseWith(surface: Surface, times: number): void {
    const field = surface.field!;
    const done = this.inHand();
    for (const ball of [...this.list].sort(byHeight)) {
      const column = columnAt(surface, ball.x);
      // At the new end the snow was stretched instead, and a ball past it falls.
      if (ball.support !== surface.id || done.has(ball) || !(field.ceiling[column]! < Infinity)) continue;
      // Of the snow and not of the ball, which may lie on others.
      const rise = heightUnder(field, column) * (1 - 1 / times);
      for (const one of joinedWith([ball], this.bonds) as Set<SettledBall>) {
        done.add(one);
        one.y -= rise;
        one.previousY -= rise;
        for (const point of one.foot?.points ?? []) point.level -= rise;
      }
    }
  }

  /** The held ball and all that is frozen to it. */
  private inHand(): Set<Ball> {
    return joinedWith(this.grip ? [this.grip.ball] : [], this.bonds);
  }

  /** Everything resting on a surface, and all that is frozen to it. */
  private restingOn(surfaceId: number): Set<Ball> {
    return joinedWith(
      this.list.filter((ball) => ball.support === surfaceId),
      this.bonds,
    );
  }

  /** Takes what rests on a surface out of the world, just as it is, until `show`. A stack in the hand stays there. */
  hide(surfaceId: number): void {
    const resting = this.restingOn(surfaceId);
    for (const ball of this.inHand()) resting.delete(ball);
    if (resting.size === 0) return;
    takeOut(this.lowestFirst, (ball) => resting.has(ball));
    this.waiting.set(surfaceId, {
      balls: takeOut(this.list, (ball) => resting.has(ball)),
      bonds: takeOut(this.bonds, (bond) => resting.has(bond.a)),
    });
  }

  /** Puts back what `hide` took from this surface, and returns those balls. */
  show(surfaceId: number): readonly Ball[] {
    const back = this.waiting.get(surfaceId);
    if (!back) return [];
    this.waiting.delete(surfaceId);
    this.list.push(...back.balls);
    this.lowestFirst.push(...back.balls);
    this.list.sort((a, b) => a.id - b.id); // oldest first, as the limit on balls expects
    this.bonds.push(...back.bonds);
    this.mayBeOutside = true;
    return back.balls;
  }

  wakeAll(): void {
    for (const ball of this.list) {
      if (!ball.asleep) continue;
      ball.asleep = false;
      ball.calmFor = 0;
    }
  }

  step(dt: number, around: Surroundings): void {
    this.around = around;
    const { scene, air, settings, events } = around;
    if (this.mayBeOutside) {
      keepInside(this.list, this.bonds, scene.width);
      slipUnder(scene.surfaces, this.list);
    }
    this.mayBeOutside = false;
    comeOut(this.list, this.bonds, scene.surfaces);
    if (settings.stickiness <= 0) this.letGo();
    wakeDisturbed(this.list, scene, air, settings);
    for (const ball of this.list) {
      if (ball.vy < STOPPED) ball.landed = false;
      ball.previousX = ball.x;
      ball.previousY = ball.y;
      ball.previousAngle = ball.angle;
    }
    // When nothing moves one substep will do: all it has to settle is the snow that has since come to lie round the balls.
    const substeps = this.isStill() ? 1 : SUBSTEPS;
    for (let substep = 0; substep < substeps; substep++) this.substep(dt / SUBSTEPS, (substep + 1) / SUBSTEPS);
    this.rememberPusher();
    rollUp(this.list, scene, settings);
    this.removeFallen();
    for (const ball of findSqueezed(this.list, scene, dt)) this.breakApart(ball, 'impact', events);

    const links = this.rest(dt);
    this.changeJoints(dt);
    updateFeet(this.list, this.bonds, scene, settings);
    enforceLimits(this, settings, events);
    this.snowmen.announce(this.list, this.bonds, events);
    fallAsleep(this.list, links, scene);
  }

  private isStill(): boolean {
    return !this.grip && !this.pusher && this.list.every((ball) => ball.asleep);
  }

  /** Joints form where balls have lain together, and drop where they lean too far. */
  private changeJoints(dt: number): void {
    const { settings } = this.around;
    const formed = this.joints.form(this.touching.list, this.touching.count, this.bonds, settings, dt);
    const dropped = this.joints.drop(this.bonds, dt, settings.maxStack);
    if (formed || dropped) this.updateLoad();
    for (const ball of this.list) ball.carries = false;
    for (const { b } of this.bonds) (b as SettledBall).carries = true;
  }

  private rememberPusher(): void {
    if (!this.pusher) {
      this.pusherTrail.length = 0;
      return;
    }
    this.pusherTrail.push({ x: this.pusher.x, y: this.pusher.y });
    if (this.pusherTrail.length > SWIPE_STEPS) this.pusherTrail.shift();
  }

  /** `along` is how much of the step has passed when this part of it ends. */
  private substep(h: number, along: number): void {
    const { scene, settings, spill, events } = this.around;
    this.applyForces(h, along);
    crushSnow(this.list, scene, settings, this.debris, this.random, h);
    this.meet(h);
    this.solve(h);
    this.move(h);
    this.touching.partOverlapping(h, GRAVITY * settings.gravity);
    for (const [ball, hit] of this.broken) this.crumbleAway(ball, hit, 'impact', events);
    // Every substep, so that a rolling ball ploughs into loose snow before it can run up it like a ramp.
    stampBalls(this.list, this.lowestFirst, scene, settings, spill, h, this.grip);
  }

  /** Gravity, air and the pointer. */
  private applyForces(h: number, along: number): void {
    const { scene, air, settings } = this.around;
    for (const ball of this.list) {
      if (!ball.asleep && !ball.held) applyGravityAndAir(ball, air, settings, h, ball.sheltered);
    }
    if (this.grip && this.load) carryStack(this.grip, this.load, scene, settings, h);
    else if (this.grip) applyGrip(this.grip, scene, settings, h);
    // The hand can be a page away at once. What it carries comes no faster than any ball, and must not hit as if it did.
    this.list.forEach(limitSpeed);
    if (this.steady) this.stopSwaying(h);
    if (!this.pusher) return;
    const stacked = this.list.filter((ball) => this.isJoined(ball));
    const mostOn = (ball: Ball, into: number) => into * pushOnStack(ball, this.bonds, settings);
    applyPusher(stacked, mostOn, this.pusher, this.pusherTrail, along, h);
    const alone = this.list.filter((ball) => !stacked.includes(ball));
    strike(alone, this.pusher, this.pusherTrail);
    this.wakePushed();
  }

  /** Finds what touches what, and before any of it is solved which balls break of it and where the snow gives way. */
  private meet(h: number): void {
    const { scene, settings } = this.around;
    this.sortLowestFirst();
    this.touching.find(this.lowestFirst, this.bonds, scene, settings, h);
    this.broken.clear();
    this.touching.findBroken(h, scene, settings, this.markBroken);
    const breaks = (ball: Ball) => this.broken.has(ball);
    this.touching.dentLandings(breaks, scene, settings, this.debris, this.random, h);
  }

  private move(h: number): void {
    for (const ball of this.list) {
      if (ball.asleep) continue;
      limitSpeed(ball);
      // Friction on what the stack is slid over would still turn a ball that the hand holds level.
      if (this.load && ball.held && !ball.swings) ball.spin = 0;
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;
      ball.angle += ball.spin * h;
    }
  }

  /** Takes the speed out of whatever stands on a foot, so that it comes back without swinging past. */
  private stopSwaying(h: number): void {
    const keep = 1 - STEADYING * h;
    for (const ball of this.list) {
      if (ball.asleep || !ball.sheltered) continue;
      ball.vx *= keep;
      ball.spin *= keep;
    }
  }

  private has(ball: Ball): boolean {
    return this.list.includes(ball as SettledBall);
  }

  private isJoined(ball: Ball): boolean {
    return this.bonds.some((bond) => bond.a === ball || bond.b === ball);
  }

  /** Nothing holds together that does not stick. */
  private letGo(): void {
    if (this.bonds.length === 0) return;
    this.bonds.length = 0;
    this.updateLoad();
    this.wakeAll();
  }

  private wakePushed(): void {
    for (const ball of this.list) {
      if (ball.asleep && ball.calmFor === 0) wake(ball, this.list);
    }
  }

  private sortLowestFirst(): void {
    // From one substep to the next hardly any ball passes another, and what is nearly in order is soon sorted.
    this.lowestFirst.sort(byHeight);
  }

  private solve(h: number): void {
    const { scene, settings } = this.around;
    const bonds = this.awakeBonds;
    bonds.length = 0;
    for (const bond of this.bonds) if (!bond.a.asleep || !bond.b.asleep) bonds.push(bond);
    const swings = this.grip && (this.grip.ball as SettledBall).swings;
    const inHand = swings ? HELD_STRENGTH.hanging : HELD_STRENGTH.standing;
    const strengthOf = (bond: Bond) => settings.stickiness * (this.isCarried(bond) ? inHand : 1);
    // A carried stack is held firm in its bending too, or it would sag as it is lifted.
    for (const bond of bonds) prepareBond(bond, h, strengthOf(bond));
    const footed = this.list.filter((ball) => ball.foot && !ball.asleep);
    for (const ball of footed) prepareFoot(ball, scene, settings, h);
    const { grip, load } = this;
    for (let iteration = 0; iteration < ITERATIONS; iteration++) {
      if (grip && load) solveWrist(grip.ball, load);
      for (let pass = 0; pass < STACK_PASSES; pass++) {
        for (const bond of bonds) solveBond(bond);
        for (const ball of footed) solveFoot(ball, settings);
      }
      this.touching.solve(h);
    }
    for (const ball of footed) dragFoot(ball);
    for (const bond of bonds) this.strain(bond, h, strengthOf(bond));
  }

  private isCarried(bond: Bond): boolean {
    return this.load !== null && this.load.balls.includes(bond.a);
  }

  /** Bends, cracks or parts a joint by the load that the solving has put on it. */
  private strain(bond: Bond, h: number, strength: number): void {
    if (!this.isCarried(bond)) yieldBond(bond, h); // what a swing bends in the hand springs back
    const { chips, parted } = crackBond(bond, bondLoad(bond, h, strength), h);
    // With no spray asked for, a neck cracks without throwing anything, and keeps its snow.
    if (chips && this.around.settings.spray > 0) chip(bond, this.debris.grains, this.random);
    if (!parted) return;
    this.joints.tear(bond);
    this.bonds.splice(this.bonds.indexOf(bond), 1);
    this.updateLoad();
  }

  /** Works out afresh what the hand carries. */
  private updateLoad(): void {
    this.load = this.grip && loadOf(this.grip, this.bonds);
  }

  /** Works out what each ball rests on, and lets it settle there. */
  private rest(dt: number): Link[] {
    const { list, count } = this.touching;
    this.sortLowestFirst();
    const links = findLinks(list, count, this.bonds);
    findSupport(this.lowestFirst, list, count, links);
    settle(this.list, links, dt);
    return links;
  }

  /** Without a ground, whatever leaves the bottom of the world is gone. */
  private removeFallen(): void {
    const { scene, ledger } = this.around;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const ball = this.list[i]!;
      if (!(ball.y - ball.radius > scene.height)) continue; // a place that is no number is not a way out
      ledger.lost += ball.area;
      this.remove(ball);
    }
  }

  private crumbleAway(ball: Ball, hit: Hit | null, reason: BreakReason, events: WorldEvent[]): void {
    if (!this.has(ball)) return;
    events.push({ type: 'break', x: ball.x, y: ball.y, radius: ball.radius, reason });
    crumble(ball, hit, this.debris, this.around.scene, this.around.settings, this.random);
    this.remove(ball);
  }
}

/** Removes and returns the items that match. */
function takeOut<Item>(items: Item[], matches: (item: Item) => boolean): Item[] {
  const taken = items.filter(matches);
  items.splice(0, items.length, ...items.filter((item) => !matches(item)));
  return taken;
}
