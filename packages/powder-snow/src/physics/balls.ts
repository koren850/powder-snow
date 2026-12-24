/** All balls and their joints, and one step of their lives (architecture, section 4.2, steps 3 to 5). */
import type {
  Air,
  Ball,
  Bond,
  BreakReason,
  Grains,
  Grip,
  Ledger,
  Pusher,
  Scene,
  Settings,
  Spill,
  WorldEvent,
} from '../model';
import { GRAIN, GRAVITY } from '../model';
import { emitGrain } from './air/grains';
import { bondLoad, crackBond, neckRim, prepareBond, solveBond, yieldBond } from './bonds';
import { checkImpact, type Broken, type Hit } from './breaking';
import { crumble, type Debris } from './burst';
import { carryStack, solveWrist, takeUp, type Load } from './carry';
import { crushSnow, dentSnow } from './crush';
import { findContacts } from './collide';
import { dragFoot, isFooted, prepareFoot, pushOnStack, solveFoot, updateFeet } from './foot';
import { rollUp, stampBalls } from './footprint';
import { applyGravityAndAir, limitSpeed } from './forces';
import { applyGrip, applyPusher, type Point } from './hand-forces';
import { Joints, pairKey } from './joints';
import { enforceLimits, SnowmanWatch } from './limits';
import { fallAsleep, findLinks, findSupport, settle, wake, wakeDisturbed, type Link } from './rest';
import { byHeight, setBallArea, SUPPORTING_NORMAL, TOUCHING, type SettledBall } from './shape';
import { correctOverlap, liftOf, liftOutOfSnow, solveContact, type Contact } from './solver';
import { joinedWith } from './stack';

export { setBallArea };

const SUBSTEPS = 8;
// Times what a joint takes while its stack is carried, or a brisk hand would tear it apart. What hangs from the hand
// swings, which pulls and bends the necks far more than standing on it does.
const HELD_STRENGTH = { standing: 10, hanging: 25 };
const STEADYING = 20; // 1/s of a footed stack's speed taken away for less motion: close to critical for its rock
const SWIPE_STEPS = 6; // 0.1 s; a pointer that takes longer to cross a ball is pushing it, not swiping
const ITERATIONS = 8; // passes of the solver per substep; enough for a stack of twelve to stand
const STACK_PASSES = 2; // of joints and feet in each of those: a light ball under a heavy one takes more to agree
const UNDISTURBING_SPEED = 5; // px/s; anything faster wakes a sleeping ball it touches
const STOPPED = 20; // px/s down under which a landing is over; into its hollow a ball goes at 40 or more
const SET_DOWN_SPEED = 120; // px/s; a stack let go slower than this is put down, faster it is thrown
const CHIPPED = 0.03; // share of the smaller ball's snow that a crack or a break sheds
const CHIPS = 8;
const CHIP_SPEED = 90; // px/s

export class BallSet {
  readonly list: Ball[] = [];
  readonly bonds: Bond[] = [];
  readonly waiting = new Map<number, { balls: Ball[]; bonds: Bond[] }>(); // by the hidden surface they rest on
  grip: Grip | null = null;
  pusher: Pusher | null = null;
  steady = false; // for a visitor who asks for less motion: a stack comes back without swaying to and fro

  private load: Load | null = null; // the stack in the hand
  private readonly random: () => number;
  private readonly joints = new Joints();
  private readonly pusherTrail: Point[] = []; // where the pushing pointer was in the last steps, oldest first
  private readonly contacts: Contact[] = [];
  private contactCount = 0;
  private readonly lifts = new Map<Ball, number>(); // px, of this substep
  private readonly lowestFirst: SettledBall[] = []; // the same balls as `list`, as they were last sorted
  private readonly broken = new Map<Ball, Hit>(); // with the hardest hit on each
  private readonly markBroken: Broken = (ball, hit) => {
    if (hit.speed > (this.broken.get(ball)?.speed ?? 0)) this.broken.set(ball, hit);
  };
  private readonly awakeBonds: Bond[] = [];
  private readonly snowmen = new SnowmanWatch();
  private nextId = 1;
  private around!: { scene: Scene; settings: Settings }; // of the step in hand, for the balls that break in it

  constructor(
    random: () => number,
    private readonly debris: Debris, // where broken balls go
  ) {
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
      flatTurn: 0,
      flatGoal: 0,
      group: 0,
      restLine: 0,
      peeling: 0,
      peeledTo: NaN,
      carries: false,
      tumbled: false,
      landed: false,
      stillX: x,
      stillY: y,
      stillAngle: 0,
      dent: 0,
      foot: null,
      sheltered: false,
      balanced: true,
      fresh: false,
      swings: false,
    };
    setBallArea(ball, area);
    this.list.push(ball);
    this.lowestFirst.push(ball);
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
    this.takeUp();
    this.snowmen.forget(ball);
    this.joints.forgive(ball);
    this.list.splice(index, 1);
    this.lowestFirst.splice(this.lowestFirst.indexOf(ball as SettledBall), 1);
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
    this.joints.forgive(ball);
    ball.held = true;
    (ball as SettledBall).foot = null;
    ball.support = -1;
    ball.level = 1;
    (ball as SettledBall).dent = 0; // the hand packs it round again
    (ball as SettledBall).tumbled = false;
    this.grip = { ball, goalX: ball.x, goalY: ball.y, offsetX: x - ball.x, offsetY: y - ball.y };
    this.takeUp();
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

  /** Moves everything resting on a surface along with it, without giving it any speed. */
  carry(surfaceId: number, dx: number, dy: number): void {
    for (const ball of this.restingOn(surfaceId)) {
      ball.x += dx;
      ball.y += dy;
      ball.previousX += dx;
      ball.previousY += dy;
      (ball as SettledBall).restLine += dy;
    }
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
    if (this.grip) for (const ball of joinedWith([this.grip.ball], this.bonds)) resting.delete(ball);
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
    this.lowestFirst.push(...(back.balls as SettledBall[]));
    this.list.sort((a, b) => a.id - b.id); // oldest first, as the limit on balls expects
    this.bonds.push(...back.bonds);
    return back.balls;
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
    this.around = { scene, settings };
    if (settings.stickiness <= 0) this.letGo();
    wakeDisturbed(this.settled(), scene, air, settings);
    for (const ball of this.settled()) {
      if (ball.vy < STOPPED) ball.landed = false;
      ball.previousX = ball.x;
      ball.previousY = ball.y;
      ball.previousAngle = ball.angle;
    }
    // Where nothing moves one will do, for the snow that has fallen or drifted round the sleepers since.
    const substeps = this.isStill() ? 1 : SUBSTEPS;
    for (let substep = 0; substep < substeps; substep++) {
      this.substep(dt / SUBSTEPS, (substep + 1) / SUBSTEPS, scene, air, settings, spill, events);
    }
    this.rememberPusher();
    rollUp(this.list, scene, settings);
    this.removeFallen(scene, ledger);

    const links = this.rest(dt);
    const formed = this.joints.form(this.contacts, this.contactCount, this.bonds, settings, dt);
    const dropped = this.joints.drop(this.bonds, dt, settings.maxStack);
    if (formed || dropped) this.takeUp();
    this.markCarriers();
    updateFeet(this.settled(), this.bonds, scene, settings);
    enforceLimits(this, settings, events);
    this.snowmen.announce(this.list, this.bonds, events);
    fallAsleep(this.settled(), links, scene);
  }

  private isStill(): boolean {
    return !this.grip && !this.pusher && this.list.every((ball) => ball.asleep);
  }

  private markCarriers(): void {
    for (const ball of this.settled()) ball.carries = false;
    for (const { b } of this.bonds) (b as SettledBall).carries = true;
  }

  private settled(): SettledBall[] {
    return this.list as SettledBall[];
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
  private substep(
    h: number,
    along: number,
    scene: Scene,
    air: Air,
    settings: Settings,
    spill: Spill,
    events: WorldEvent[],
  ): void {
    for (const ball of this.settled()) {
      if (!ball.asleep && !ball.held) applyGravityAndAir(ball, air, settings, h, ball.sheltered);
    }
    if (this.grip && this.load) carryStack(this.grip, this.load, scene, settings, h);
    else if (this.grip) applyGrip(this.grip, scene, settings, h);
    if (this.steady) this.stopSwaying(h);
    if (this.pusher) {
      const onStack = (ball: Ball, into: number) =>
        this.isJoined(ball) ? into * pushOnStack(ball, this.bonds, settings) : null;
      applyPusher(this.list, onStack, this.pusher, this.pusherTrail, along, h);
      this.wakePushed();
    }

    crushSnow(this.list, scene, settings, this.debris, this.random, h);
    this.findContacts(h, scene, settings);
    this.findBroken(h, scene, settings);
    this.leaveToFeet();
    this.dentLandings(h, scene, settings);
    this.solve(h, scene, settings);

    for (const ball of this.list) {
      if (ball.asleep) continue;
      limitSpeed(ball);
      // Friction on what the stack is slid over would still turn a ball that the hand holds level.
      if (this.load && ball.held && !(ball as SettledBall).swings) ball.spin = 0;
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;
      ball.angle += ball.spin * h;
    }
    this.partOverlapping(h, GRAVITY * settings.gravity);

    for (const [ball, hit] of this.broken) this.crumbleAway(ball, hit, 'impact', events);
    // Every substep, so that a rolling ball ploughs into loose snow before it can run up it like a ramp.
    stampBalls(this.list, this.lowestFirst, scene, settings, spill, h, this.grip);
  }

  /** Snow lifts a ball by the most that any one of its contacts asks for: added up, they would raise it like a lift. */
  private partOverlapping(h: number, gravity: number): void {
    const lifts = this.lifts;
    lifts.clear();
    for (let i = 0; i < this.contactCount; i++) {
      const contact = this.contacts[i]!;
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

  /** Takes the speed out of whatever stands on a foot, so that it comes back without swinging past. */
  private stopSwaying(h: number): void {
    const keep = 1 - STEADYING * h;
    for (const ball of this.settled()) {
      if (ball.asleep || !ball.sheltered) continue;
      ball.vx *= keep;
      ball.spin *= keep;
    }
  }

  private isJoined(ball: Ball): boolean {
    return this.bonds.some((bond) => bond.a === ball || bond.b === ball);
  }

  /** Nothing holds together that does not stick. */
  private letGo(): void {
    if (this.bonds.length === 0) return;
    this.bonds.length = 0;
    this.takeUp();
    this.wakeAll();
  }

  private wakePushed(): void {
    for (const ball of this.settled()) {
      if (ball.asleep && ball.calmFor === 0) wake(ball, this.settled());
    }
  }

  private sortLowestFirst(): void {
    // From one substep to the next hardly any ball passes another, and what is nearly in order is soon sorted.
    this.lowestFirst.sort(byHeight);
  }

  private findContacts(h: number, scene: Scene, settings: Settings): void {
    this.sortLowestFirst();
    let count = findContacts(this.lowestFirst, scene, settings, this.contacts);
    this.wakeTouched(count, h);
    if (this.bonds.length > 0) count = this.dropJoined(count);
    this.contactCount = count;
  }

  /** A moving ball wakes the sleeping one it reaches, or will reach in this substep. */
  private wakeTouched(count: number, h: number): void {
    for (let i = 0; i < count; i++) {
      const { a, b, gap, closing } = this.contacts[i]!;
      // A fast ball would otherwise stop, and shatter, against a sleeper that never gives way.
      if (!b || a.asleep === b.asleep || gap > Math.max(TOUCHING, closing * h)) continue;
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

  /**
   * A ball on its feet is held up by them alone. The contacts under it have done their other work, saying what holds
   * it and how hard it was hit, and take no part in the solving.
   */
  private leaveToFeet(): void {
    for (let i = 0; i < this.contactCount; i++) {
      const contact = this.contacts[i]!;
      contact.spare = !contact.b && contact.normalY < SUPPORTING_NORMAL && isFooted(contact.a);
    }
  }

  /** Notes the balls this substep's hits will break, before the hits are solved. */
  private findBroken(h: number, scene: Scene, settings: Settings): void {
    this.broken.clear();
    for (let i = 0; i < this.contactCount; i++) {
      checkImpact(this.contacts[i]!, h, scene, settings, this.markBroken);
    }
  }

  /** Where the snow gives way under a landing ball, none of it stops that ball in this substep. */
  private dentLandings(h: number, scene: Scene, settings: Settings): void {
    for (let i = 0; i < this.contactCount; i++) {
      const contact = this.contacts[i]!;
      if (contact.spare || !contact.soft || this.broken.has(contact.a)) continue;
      if (!dentSnow(contact, scene, settings, this.debris, this.random, h)) continue;
      for (let j = 0; j < this.contactCount; j++) {
        const other = this.contacts[j]!;
        if (other.a === contact.a && other.soft) other.spare = true;
      }
    }
  }

  private solve(h: number, scene: Scene, settings: Settings): void {
    const bonds = this.awakeBonds;
    bonds.length = 0;
    for (const bond of this.bonds) if (!bond.a.asleep || !bond.b.asleep) bonds.push(bond);
    const swings = this.grip && (this.grip.ball as SettledBall).swings;
    const held = swings ? HELD_STRENGTH.hanging : HELD_STRENGTH.standing;
    const strengthOf = (bond: Bond) => settings.stickiness * (this.isCarried(bond) ? held : 1);
    // A carried stack is held firm in its bending too, or it would sag as it is lifted.
    for (const bond of bonds) prepareBond(bond, h, strengthOf(bond));
    const footed = this.settled().filter((ball) => ball.foot && !ball.asleep);
    for (const ball of footed) prepareFoot(ball, scene, settings, h);
    const { grip, load } = this;
    for (let iteration = 0; iteration < ITERATIONS; iteration++) {
      if (grip && load) solveWrist(grip.ball, load);
      for (let pass = 0; pass < STACK_PASSES; pass++) {
        for (const bond of bonds) solveBond(bond);
        for (const ball of footed) solveFoot(ball, settings);
      }
      for (let i = 0; i < this.contactCount; i++) {
        if (!this.contacts[i]!.spare) solveContact(this.contacts[i]!, h);
      }
    }
    for (const ball of footed) dragFoot(ball);
    for (const bond of bonds) this.strain(bond, h, strengthOf(bond));
  }

  private isCarried(bond: Bond): boolean {
    return this.load !== null && this.load.balls.includes(bond.a);
  }

  private strain(bond: Bond, h: number, strength: number): void {
    if (!this.isCarried(bond)) yieldBond(bond, h); // what a swing bends in the hand springs back
    const { chips, parted } = crackBond(bond, bondLoad(bond, h, strength), h);
    // With no spray asked for, a neck cracks without throwing anything, and keeps its snow.
    if (chips && this.around.settings.spray > 0) chip(bond, this.debris.grains, this.random);
    if (!parted) return;
    this.joints.tear(bond);
    this.bonds.splice(this.bonds.indexOf(bond), 1);
    this.takeUp();
  }

  /** Works out afresh what the hand carries. */
  private takeUp(): void {
    this.load = this.grip && takeUp(this.grip, this.bonds);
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
      if (!(ball.y - ball.radius > scene.height)) continue; // a place that is no number is not a way out
      ledger.lost += ball.area;
      this.remove(ball);
    }
  }

  private crumbleAway(ball: Ball, hit: Hit | null, reason: BreakReason, events: WorldEvent[]): void {
    if (!this.list.includes(ball)) return;
    events.push({ type: 'break', x: ball.x, y: ball.y, radius: ball.radius, reason });
    crumble(ball, hit, this.debris, this.around.scene, this.around.settings, this.random);
    this.remove(ball);
  }
}

/** A cracking neck spits a few crumbs out of both sides, taken from the two balls it joined. */
function chip(bond: Bond, grains: Grains, random: () => number): void {
  const { a, b } = bond;
  const area = CHIPPED * Math.min(a.area, b.area);
  for (const ball of [a, b]) setBallArea(ball, ball.area - area / 2);
  for (let crumb = 0; crumb < CHIPS; crumb++) {
    const { x, y, outX, outY } = neckRim(bond, crumb % 2 === 0 ? -1 : 1);
    const speed = CHIP_SPEED * (0.3 + 0.7 * random());
    const vx = (a.vx + b.vx) / 2 + outX * speed;
    const vy = (a.vy + b.vy) / 2 + outY * speed - random() * CHIP_SPEED * 0.5;
    // Just clear of both outlines, so that they glance off the balls and do not fly through them.
    emitGrain(grains, x + outX, y + outY, vx, vy, area / CHIPS, GRAIN.fine);
  }
}

/** Removes and returns the items that match. */
function takeOut<Item>(items: Item[], matches: (item: Item) => boolean): Item[] {
  const taken = items.filter(matches);
  items.splice(0, items.length, ...items.filter((item) => !matches(item)));
  return taken;
}
