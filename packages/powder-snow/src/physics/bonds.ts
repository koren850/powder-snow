/**
 * The frozen joint between stacked balls (architecture, section 4.6). It holds one spot of ball `a` on one spot of
 * ball `b` firmly, and the angle between them as a stiff, damped spring: a neck of snow gives a little and springs
 * back, so a stack flexes as it sways. Bent further it yields and stays bent; loaded past its strength it cracks,
 * goes slack, and parts if the load does not let up. Position and angle are solved together, or long chains of joints
 * would wobble.
 */
import { clamp, wrapAngle } from '../math';
import type { Ball, Bond } from '../model';
import type { SettledBall } from './ball';
import { NESTLE } from './shape';

const NECK = 0.55; // width of the frozen neck as a share of the smaller radius
const STRENGTH = 120000; // force per px² of neck; a hanging 9 px ball uses 40 % of its joint
const FRESH_STRENGTH = 0.35; // share of the full strength when new
const NESTLE_TIME = 0.4; // s for the upper ball to sink in, gently enough not to strain the fresh joint
// As it sinks in, its weight and the hand that set it there press it a little further up as well. Only the hold moves,
// and the two balls follow it, each pushed by the other. The rest of a lean stays: a snowman may be crooked.
const SEAT = (4 * Math.PI) / 180;
const FREEZE_RATE = 0.65; // share gained per second: full strength after one second
const BENDING_REACH = 2.2; // how much better the neck takes bending than pulling
// Weight resting on a neck has to be overcome before bending can pull any of it apart (a column under an off-centre
// load stays in compression throughout until the load leaves its core). Share of weight times neck that it cancels.
const WEIGHT_RELIEF = 1;
// The turning spring of the neck, as moment per radian over strength times neck cubed (a beam's stiffness goes with
// the cube of its width, like its bending strength). With the reach above it has turned about 7 degrees when it breaks.
const NECK_STIFFNESS = 18;
const SEATED = 0.01; // rad of bend at which the weight on a neck rests on one edge of it
const NECK_DAMPING = 0.25; // share of critical: a head nods once or twice and is still
const YIELD = 0.6; // share of the breaking turn past which the neck gives for good
const CREEP = 12; // 1/s at which the turn beyond that becomes the new rest angle
const BREAK_TIME = 0.06; // s of load just past strength that a crack takes to run through
const HEAL_TIME = 0.6; // s of rest in which a crack that did not go through freezes again
const SHATTER_LOAD = 2.5; // times its strength: past this it goes at once
const SLACK = 0.1; // share of the turning spring a neck cracked almost through still has
const LOAD_SMOOTHING = 0.02; // s; a single hard substep is solver noise, not a jerk
const CORRECTION = 0.12; // share of the drift put right per substep
const CORRECTION_SPEED = 60; // px/s; so that mending a joint never flings anything

/** A bond with the numbers worked out for the current substep. */
interface Joint extends Bond {
  anchorAX: number; // from a's centre to the joint
  anchorAY: number;
  anchorBX: number;
  anchorBY: number;
  inverse: Float64Array; // of the symmetric 3 by 3 system: xx, xy, xt, yy, yt, tt
  biasX: number;
  biasY: number;
  biasTurn: number;
  softness: number; // how far the angle gives per unit of turning impulse
  sunk: number; // share of its nestling that the upper ball had done when they froze together
  crack: number; // 0 whole, 1 parted
  chipped: boolean; // it has shed its crumbs
}

/** `a` is the upper ball. */
export function createBond(a: Ball, b: Ball): Bond {
  const towardsB = Math.atan2(b.y - a.y, b.x - a.x);
  const joint: Joint = {
    a,
    b,
    age: 0,
    load: 0,
    dirA: towardsB - a.angle,
    dirB: towardsB + Math.PI - b.angle,
    turn: a.angle - b.angle,
    impulseX: 0,
    impulseY: 0,
    impulseTurn: 0,
    anchorAX: 0,
    anchorAY: 0,
    anchorBX: 0,
    anchorBY: 0,
    inverse: new Float64Array(6),
    biasX: 0,
    biasY: 0,
    biasTurn: 0,
    softness: 0,
    // A pair that froze together before still lies in its hollow, and must not be pushed out of it.
    sunk: clamp((a.radius + b.radius - Math.hypot(b.x - a.x, b.y - a.y)) / (NESTLE * a.radius), 0, 1),
    crack: 0,
    chipped: false,
  };
  return joint;
}

export function prepareBond(bond: Bond, h: number, stickiness: number): void {
  const joint = bond as Joint;
  const { a, b } = joint;
  if (joint.age < NESTLE_TIME) seat(joint, h);
  joint.age += h;
  const time = Math.min(1, joint.age / NESTLE_TIME);
  const eased = time * time * (3 - 2 * time); // it sets off and stops gently
  const reach = a.radius * (1 - NESTLE * (joint.sunk + (1 - joint.sunk) * eased));
  joint.anchorAX = Math.cos(joint.dirA + a.angle) * reach;
  joint.anchorAY = Math.sin(joint.dirA + a.angle) * reach;
  joint.anchorBX = Math.cos(joint.dirB + b.angle) * b.radius;
  joint.anchorBY = Math.sin(joint.dirB + b.angle) * b.radius;
  const stiffness = turnStiffness(joint, stickiness) + seatStiffness(joint, h);
  // An implicit spring and damper (Catto's soft constraint): stable however stiff the neck and short the step.
  const damping = 2 * NECK_DAMPING * Math.sqrt(stiffness * turnInertia(a, b));
  const give = h * (damping + h * stiffness);
  joint.softness = 1 / give;
  invertSystem(joint);

  const errorX = a.x + joint.anchorAX - b.x - joint.anchorBX;
  const errorY = a.y + joint.anchorAY - b.y - joint.anchorBY;
  const length = Math.hypot(errorX, errorY);
  const rate = length > 0 ? Math.min(CORRECTION / h, CORRECTION_SPEED / length) : 0;
  joint.biasX = errorX * rate;
  joint.biasY = errorY * rate;
  joint.biasTurn = ((a.angle - b.angle - joint.turn) * h * stiffness) / give;

  // Start from the last answer: a tall stack carries its weight at once instead of sagging.
  applyImpulse(joint, joint.impulseX, joint.impulseY, joint.impulseTurn);
}

/** Moves the hold of a joint towards the top of the lower ball. */
function seat(joint: Joint, h: number): void {
  const off = wrapAngle(-Math.PI / 2 - joint.dirB - joint.b.angle);
  const most = (SEAT * h) / NESTLE_TIME;
  const turn = clamp(off, -most, most);
  joint.dirA += turn;
  joint.dirB += turn;
}

function invertSystem(joint: Joint): void {
  const { a, b, anchorAX: ax, anchorAY: ay, anchorBX: bx, anchorBY: by } = joint;
  const mass = moveGive(a) + moveGive(b);
  const turnA = turnGive(a);
  const turnB = turnGive(b);
  const xx = mass + ay * ay * turnA + by * by * turnB;
  const xy = -ax * ay * turnA - bx * by * turnB;
  const xt = -ay * turnA - by * turnB;
  const yy = mass + ax * ax * turnA + bx * bx * turnB;
  const yt = ax * turnA + bx * turnB;
  const tt = turnA + turnB + joint.softness;

  const cofactorXX = yy * tt - yt * yt;
  const cofactorXY = xt * yt - xy * tt;
  const cofactorXT = xy * yt - xt * yy;
  const determinant = xx * cofactorXX + xy * cofactorXY + xt * cofactorXT;
  const inverse = joint.inverse;
  inverse[0] = cofactorXX / determinant;
  inverse[1] = cofactorXY / determinant;
  inverse[2] = cofactorXT / determinant;
  inverse[3] = (xx * tt - xt * xt) / determinant;
  inverse[4] = (xy * xt - xx * yt) / determinant;
  inverse[5] = (xx * yy - xy * xy) / determinant;
}

export function solveBond(bond: Bond): void {
  const joint = bond as Joint;
  const { a, b, inverse } = joint;
  const x = -(a.vx - a.spin * joint.anchorAY - b.vx + b.spin * joint.anchorBY + joint.biasX);
  const y = -(a.vy + a.spin * joint.anchorAX - b.vy - b.spin * joint.anchorBX + joint.biasY);
  const turn = -(a.spin - b.spin + joint.biasTurn + joint.softness * joint.impulseTurn);

  const impulseX = inverse[0]! * x + inverse[1]! * y + inverse[2]! * turn;
  const impulseY = inverse[1]! * x + inverse[3]! * y + inverse[4]! * turn;
  const impulseTurn = inverse[2]! * x + inverse[4]! * y + inverse[5]! * turn;
  joint.impulseX += impulseX;
  joint.impulseY += impulseY;
  joint.impulseTurn += impulseTurn;
  applyImpulse(joint, impulseX, impulseY, impulseTurn);
}

/** Pushes `a` with the impulse and `b` against it. */
function applyImpulse(joint: Joint, x: number, y: number, turn: number): void {
  const { a, b } = joint;
  a.vx += x * moveGive(a);
  a.vy += y * moveGive(a);
  a.spin += (joint.anchorAX * y - joint.anchorAY * x + turn) * turnGive(a);
  b.vx -= x * moveGive(b);
  b.vy -= y * moveGive(b);
  b.spin -= (joint.anchorBX * y - joint.anchorBY * x + turn) * turnGive(b);
}

/** A held ball goes where the hand goes, whatever is frozen to it. */
function moveGive(ball: Ball): number {
  return ball.held ? 0 : 1 / ball.mass;
}

/** The hand holds a ball level that carries others, and lets one turn from which they hang. */
function turnGive(ball: Ball): number {
  return ball.held && !(ball as SettledBall).swings ? 0 : 1 / ball.inertia;
}

function strengthOf(bond: Bond, stickiness: number): number {
  return STRENGTH * stickiness * Math.min(1, FRESH_STRENGTH + FREEZE_RATE * bond.age);
}

function neckOf(bond: Bond): number {
  return NECK * Math.min(bond.a.radius, bond.b.radius);
}

function turnStiffness(joint: Joint, stickiness: number): number {
  const whole = NECK_STIFFNESS * strengthOf(joint, stickiness) * neckOf(joint) ** 3;
  return whole * Math.max(SLACK, 1 - joint.crack);
}

/**
 * The weight on a neck holds it straight besides: resting on the whole of its width, the ball has to be tipped on an
 * edge first. Without this a tall stack would buckle under its own weight.
 */
function seatStiffness(joint: Joint, h: number): number {
  const bend = Math.abs(joint.a.angle - joint.b.angle - joint.turn);
  return (WEIGHT_RELIEF * pressOn(joint, h) * neckOf(joint)) / Math.max(SEATED, bend);
}

/** The force that presses the two together, as the last substep left it. */
function pressOn(bond: Bond, h: number): number {
  const direction = bond.dirB + bond.b.angle; // from b towards a
  return Math.max(0, bond.impulseX * Math.cos(direction) + bond.impulseY * Math.sin(direction)) / h;
}

/** What the neck has to set turning: the two balls, each about the joint rather than its own centre. */
function turnInertia(a: Ball, b: Ball): number {
  const aboutNeck = (ball: Ball) => ball.inertia + ball.mass * ball.radius ** 2;
  return 1 / (1 / aboutNeck(a) + 1 / aboutNeck(b));
}

/** Turned further than it can spring back from, the neck keeps part of the bend. */
export function yieldBond(bond: Bond, h: number): void {
  const { a, b } = bond;
  const bend = a.angle - b.angle - bond.turn;
  const elastic = (YIELD * BENDING_REACH) / NECK_STIFFNESS;
  if (Math.abs(bend) <= elastic) return;
  bond.turn += (bend - Math.sign(bend) * elastic) * Math.min(1, CREEP * h);
}

export interface Strain {
  chips: boolean; // it has cracked for the first time, or parted uncracked: snow comes off it
  parted: boolean;
}

const HOLDS: Strain = { chips: false, parted: false };

/** Runs a crack on, or lets it freeze again, by this substep's load. */
export function crackBond(bond: Bond, load: number, h: number): Strain {
  const joint = bond as Joint;
  if (load > 1) joint.crack += h / BREAK_TIME;
  else if (joint.crack === 0) return HOLDS;
  else joint.crack = Math.max(0, joint.crack - h / HEAL_TIME);
  const chips = !joint.chipped && joint.crack > 0;
  joint.chipped ||= chips;
  return { chips, parted: joint.crack >= 1 || load >= SHATTER_LOAD };
}

/** Where the two outlines meet on one side of the neck (-1 or 1), and the way out from there. */
export function neckRim(bond: Bond, side: number): { x: number; y: number; outX: number; outY: number } {
  const { a, b } = bond;
  const upX = Math.cos(bond.dirB + b.angle);
  const upY = Math.sin(bond.dirB + b.angle);
  const apart = b.radius + a.radius * (1 - NESTLE);
  const along = (apart ** 2 + b.radius ** 2 - a.radius ** 2) / (2 * apart);
  const across = Math.sqrt(Math.max(0, b.radius ** 2 - along ** 2));
  const outX = -upY * side;
  const outY = upX * side;
  return { x: b.x + upX * along + outX * across, y: b.y + upY * along + outY * across, outX, outY };
}

/** The smoothed load as a share of what the joint can take; above 1 it breaks. Pressing together never breaks it. */
export function bondLoad(bond: Bond, h: number, stickiness: number): number {
  const { b } = bond;
  const upX = Math.cos(bond.dirB + b.angle); // from b towards a
  const upY = Math.sin(bond.dirB + b.angle);
  const pull = Math.max(0, -(bond.impulseX * upX + bond.impulseY * upY)) / h;
  const shear = Math.abs(bond.impulseY * upX - bond.impulseX * upY) / h;
  const neck = neckOf(bond);
  const bending = Math.max(0, Math.abs(bond.impulseTurn) / h - WEIGHT_RELIEF * pressOn(bond, h) * neck);

  const strength = strengthOf(bond, stickiness);
  const load = Math.max(pull, shear) / (neck ** 2 * strength) + bending / (BENDING_REACH * neck ** 3 * strength);
  bond.load += (load - bond.load) * Math.min(1, h / LOAD_SMOOTHING);
  return bond.load;
}
