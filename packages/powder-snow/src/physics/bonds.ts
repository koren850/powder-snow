/**
 * The frozen joint between stacked balls (architecture, section 4.6). It holds one spot of ball `a` on one spot of
 * ball `b`, and the angle between them. Position and angle are solved together, or long chains of joints would wobble.
 */
import type { Ball, Bond } from '../model';
import { NESTLE } from './shape';

const NECK = 0.55; // width of the frozen neck as a share of the smaller radius
const STRENGTH = 120000; // force per px² of neck; a hanging 9 px ball uses 40 % of its joint
const FRESH_STRENGTH = 0.35; // share of the full strength when new
const NESTLE_TIME = 0.4; // s for the upper ball to sink in, gently enough not to strain the fresh joint
const FREEZE_RATE = 0.65; // share gained per second: full strength after one second
const BENDING_REACH = 1.6; // how much better the neck takes bending than pulling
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
  };
  return joint;
}

export function prepareBond(bond: Bond, h: number): void {
  const joint = bond as Joint;
  const { a, b } = joint;
  const reach = a.radius * (1 - NESTLE * Math.min(1, joint.age / NESTLE_TIME));
  joint.anchorAX = Math.cos(joint.dirA + a.angle) * reach;
  joint.anchorAY = Math.sin(joint.dirA + a.angle) * reach;
  joint.anchorBX = Math.cos(joint.dirB + b.angle) * b.radius;
  joint.anchorBY = Math.sin(joint.dirB + b.angle) * b.radius;
  invertSystem(joint);

  const errorX = a.x + joint.anchorAX - b.x - joint.anchorBX;
  const errorY = a.y + joint.anchorAY - b.y - joint.anchorBY;
  const length = Math.hypot(errorX, errorY);
  const rate = length > 0 ? Math.min(CORRECTION / h, CORRECTION_SPEED / length) : 0;
  joint.biasX = errorX * rate;
  joint.biasY = errorY * rate;
  joint.biasTurn = ((a.angle - b.angle - joint.turn) * CORRECTION) / h;

  // Start from the last answer: a tall stack carries its weight at once instead of sagging.
  applyImpulse(joint, joint.impulseX, joint.impulseY, joint.impulseTurn);
}

function invertSystem(joint: Joint): void {
  const { a, b, anchorAX: ax, anchorAY: ay, anchorBX: bx, anchorBY: by } = joint;
  const mass = 1 / a.mass + 1 / b.mass;
  const turnA = turnGive(a);
  const turnB = turnGive(b);
  const xx = mass + ay * ay * turnA + by * by * turnB;
  const xy = -ax * ay * turnA - bx * by * turnB;
  const xt = -ay * turnA - by * turnB;
  const yy = mass + ax * ax * turnA + bx * bx * turnB;
  const yt = ax * turnA + bx * turnB;
  const tt = turnA + turnB;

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
  const turn = -(a.spin - b.spin + joint.biasTurn);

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
  a.vx += x / a.mass;
  a.vy += y / a.mass;
  a.spin += (joint.anchorAX * y - joint.anchorAY * x + turn) * turnGive(a);
  b.vx -= x / b.mass;
  b.vy -= y / b.mass;
  b.spin -= (joint.anchorBX * y - joint.anchorBY * x + turn) * turnGive(b);
}

/** A hand does not let the ball turn in its grip, so a snowman lifted by one ball stays upright. */
function turnGive(ball: Ball): number {
  return ball.held ? 0 : 1 / ball.inertia;
}

/** The smoothed load as a share of what the joint can take; above 1 it breaks. Pressing together never breaks it. */
export function bondLoad(bond: Bond, h: number, stickiness: number): number {
  const { a, b } = bond;
  const upX = Math.cos(bond.dirB + b.angle); // from b towards a
  const upY = Math.sin(bond.dirB + b.angle);
  const pull = Math.max(0, -(bond.impulseX * upX + bond.impulseY * upY)) / h;
  const shear = Math.abs(bond.impulseY * upX - bond.impulseX * upY) / h;
  const bending = Math.abs(bond.impulseTurn) / h;

  const neck = NECK * Math.min(a.radius, b.radius);
  const strength = STRENGTH * stickiness * Math.min(1, FRESH_STRENGTH + FREEZE_RATE * bond.age);
  const load = Math.max(pull, shear) / (neck ** 2 * strength) + bending / (BENDING_REACH * neck ** 3 * strength);
  bond.load += (load - bond.load) * Math.min(1, h / LOAD_SMOOTHING);
  return bond.load;
}
