/** One contact solved with accumulated impulses (architecture, section 4.3). */
import { clamp } from '../math';
import type { Ball } from '../model';

export const BOUNCE_SPEED = 60; // px/s; slower hits do not bounce, so resting contacts stay quiet
export const MAX_LIFT = 120; // px/s at which overlap is eased out, without popping

const SLOP = 0.25; // px of overlap left alone, so that a resting contact is not switched on and off
// Bumps in snow crumble under a rolling ball instead of throwing it: up to this slope the speed into them is not
// stopped, and the ball is eased up over them. About 6°, well under the angle a ball starts to roll at speed.
const SNOW_GIVE = 0.1;
const CORRECTION = 0.2; // share of the remaining overlap removed per substep

export interface Contact {
  a: Ball;
  b: Ball | null; // null: the immovable world
  normalX: number; // unit vector from b towards a
  normalY: number;
  gap: number; // px between the two when found; negative when they overlap
  friction: number;
  rollArm: number; // px; the lever with which the contact resists rolling
  bounce: number; // share of the closing speed given back
  surfaceId: number; // -1 for a ball or a side wall
  soft: boolean; // snow, corrected straight up
  blow: boolean; // a landing that crushes the snow where the two meet
  spare: boolean; // found, but something else holds the ball: not solved
  closing: number; // px/s towards each other when found
  normalImpulse: number;
  tangentImpulse: number;
  rollImpulse: number;
}

/** How fast the two are moving apart along the normal, px/s. */
export function separatingSpeed(contact: Contact): number {
  const { a, b, normalX, normalY } = contact;
  return (a.vx - (b ? b.vx : 0)) * normalX + (a.vy - (b ? b.vy : 0)) * normalY;
}

export function solveContact(contact: Contact, h: number): void {
  const { a, b } = contact;
  // A sleeping ball does not give way; it is woken before anything moving can push it.
  const massA = a.asleep ? 0 : 1 / a.mass;
  const massB = b && !b.asleep ? 1 / b.mass : 0;
  if (massA + massB === 0) return;
  solveNormal(contact, h, massA, massB);
  solveFriction(contact, massA, massB);
  solveRolling(contact);
}

/** May close a gap but not cross it; an overlap gets no speed, only a change of position. */
function solveNormal(contact: Contact, h: number, massA: number, massB: number): void {
  const { gap, closing } = contact;
  let goal = gap > 0 ? -gap / h : 0;
  if (contact.soft) {
    const into = -contact.a.vx * contact.normalX;
    if (into > 0) goal -= Math.min(into, SNOW_GIVE * Math.abs(contact.a.vx));
  }
  // Stopped all at once, a hair early if need be: eased to a halt over two substeps, most blows would pass for two
  // light touches, and only the force of a blow is what its grip and its drag are measured against.
  if (contact.blow && gap <= closing * h) goal = Math.max(goal, 0);
  if (contact.bounce > 0 && closing > BOUNCE_SPEED && gap <= closing * h) goal = contact.bounce * closing;

  const wanted = contact.normalImpulse + (goal - separatingSpeed(contact)) / (massA + massB);
  const total = Math.max(0, wanted); // a contact only ever pushes
  const impulse = total - contact.normalImpulse;
  contact.normalImpulse = total;
  push(contact, impulse * contact.normalX, impulse * contact.normalY, massA, massB);
}

function solveFriction(contact: Contact, massA: number, massB: number): void {
  const { a, b, normalX, normalY } = contact;
  const tangentX = -normalY;
  const tangentY = normalX;
  const reachA = a.radius;
  const reachB = b ? b.radius : 0;
  const turnA = a.asleep ? 0 : 1 / a.inertia;
  const turnB = b && !b.asleep ? 1 / b.inertia : 0;

  const sliding =
    (a.vx - (b ? b.vx : 0)) * tangentX +
    (a.vy - (b ? b.vy : 0)) * tangentY -
    a.spin * reachA -
    (b ? b.spin * reachB : 0);
  const give = massA + massB + reachA * reachA * turnA + reachB * reachB * turnB;
  const limit = contact.friction * contact.normalImpulse;
  const total = Math.min(limit, Math.max(-limit, contact.tangentImpulse - sliding / give));
  const impulse = total - contact.tangentImpulse;
  contact.tangentImpulse = total;

  push(contact, impulse * tangentX, impulse * tangentY, massA, massB);
  a.spin -= impulse * reachA * turnA;
  if (b) b.spin -= impulse * reachB * turnB;
}

function solveRolling(contact: Contact): void {
  const { a, b } = contact;
  const turnA = a.asleep ? 0 : 1 / a.inertia;
  const turnB = b && !b.asleep ? 1 / b.inertia : 0;
  if (turnA + turnB === 0) return;
  const limit = contact.rollArm * contact.normalImpulse;
  const turning = a.spin - (b ? b.spin : 0);
  const total = Math.min(limit, Math.max(-limit, contact.rollImpulse - turning / (turnA + turnB)));
  const impulse = total - contact.rollImpulse;
  contact.rollImpulse = total;
  a.spin += impulse * turnA;
  if (b) b.spin -= impulse * turnB;
}

function push(contact: Contact, x: number, y: number, massA: number, massB: number): void {
  const { a, b } = contact;
  a.vx += x * massA;
  a.vy += y * massA;
  if (!b) return;
  b.vx -= x * massB;
  b.vy -= y * massB;
}

/** Px to move two overlapping things apart by in this substep. */
function correctionOf(contact: Contact, h: number): number {
  const gap = contact.gap + separatingSpeed(contact) * h; // both have moved since it was found
  return clamp((-gap - SLOP) * CORRECTION, 0, MAX_LIFT * h);
}

/** Moves overlapping things apart. It never adds speed. */
export function correctOverlap(contact: Contact, h: number): void {
  const { a, b, normalX, normalY } = contact;
  const massA = a.asleep ? 0 : 1 / a.mass;
  const massB = b && !b.asleep ? 1 / b.mass : 0;
  if (massA + massB === 0) return;
  const step = correctionOf(contact, h) / (massA + massB);
  a.x += normalX * step * massA;
  a.y += normalY * step * massA;
  if (!b) return;
  b.x -= normalX * step * massB;
  b.y -= normalY * step * massB;
}

/** How far this contact with snow asks its ball to be lifted in this substep, px. */
export function liftOf(contact: Contact, h: number): number {
  return Math.min(correctionOf(contact, h) / Math.max(0.5, -contact.normalY), MAX_LIFT * h);
}

/** Snow only ever lifts straight up, and the height gained is paid for out of the ball's speed. */
export function liftOutOfSnow(ball: Ball, lift: number, gravity: number): void {
  if (ball.asleep) return;
  ball.y -= lift;
  const speedSquared = ball.vx * ball.vx + ball.vy * ball.vy;
  if (speedSquared === 0) return;
  const kept = Math.sqrt(Math.max(0, speedSquared - 2 * gravity * lift) / speedSquared);
  ball.vx *= kept;
  ball.vy *= kept;
  ball.spin *= kept;
}
