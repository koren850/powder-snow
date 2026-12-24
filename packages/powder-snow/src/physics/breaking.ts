/** Which hits break a ball (architecture, sections 4.3 and 4.6). */
import type { Ball, Scene, Settings } from '../model';
import { columnAt } from '../snow/field';
import type { Contact } from './solver';
import { surfaceById } from './under-ball';

const BREAK_SPEED = 550; // px/s; a 14 px ball breaks after a fall of about 110 px, a 20 px one survives 40 px
const REFERENCE_RADIUS = 14; // px, the size BREAK_SPEED is given for; bigger balls are a little weaker
const CUSHION = 10000; // px²/s² of hit speed squared absorbed by each px of loose snow

/** How a ball was hit: what a broken one needs to know about where its snow goes. */
export interface Hit {
  normalX: number; // unit vector out of what was hit
  normalY: number;
  speed: number; // px/s of the ball's speed the hit takes away
  alongX: number; // the velocity of what was hit: none for the world, the shared one for two balls that both break
  alongY: number;
  vx: number; // the ball's velocity before the hit
  vy: number;
  strength: number; // px/s of speed change the ball could have stood
  world: boolean; // it hit something of the page, not another ball
}

export type Broken = (ball: Ball, hit: Hit) => void;

/** Calls `broken` for each ball that this contact is about to stop harder than it can stand. */
export function checkImpact(contact: Contact, h: number, scene: Scene, settings: Settings, broken: Broken): void {
  const { a, b, closing } = contact;
  if (contact.gap > closing * h) return; // not reached in this substep
  if (b) {
    checkCollision(contact, b, settings, broken);
    return;
  }
  const speed = contact.soft ? cushioned(closing, contact, h, scene) : closing;
  if (takesTooMuch(a, speed, settings)) {
    const { normalX, normalY } = contact;
    const strength = strengthOf(a, settings);
    broken(a, { normalX, normalY, speed: closing, alongX: 0, alongY: 0, vx: a.vx, vy: a.vy, strength, world: true });
  }
}

/**
 * The same for two balls. A function of its own, because the closures below would otherwise make `checkImpact`
 * allocate for every contact, and it runs for each one in every substep.
 */
function checkCollision(contact: Contact, b: Ball, settings: Settings, broken: Broken): void {
  const { a, closing, normalX, normalY } = contact;
  const total = a.mass + b.mass;
  const breaksA = takesTooMuch(a, (closing * b.mass) / total, settings);
  const breaksB = takesTooMuch(b, (closing * a.mass) / total, settings);
  if (!breaksA && !breaksB) return; // nearly every contact
  // Two that both break splash about their shared velocity. One that stands is what the other splashes on: it is
  // held by what it rests on and freezes to, far more firmly than its own weight suggests.
  const shared = (one: number, other: number) => (one * a.mass + other * b.mass) / total;
  const both = breaksA && breaksB;
  const hit = (ball: Ball, stood: Ball, side: number, speed: number) => {
    const alongX = both ? shared(a.vx, b.vx) : stood.vx;
    const alongY = both ? shared(a.vy, b.vy) : stood.vy;
    const { vx, vy } = ball;
    const strength = strengthOf(ball, settings);
    const normal = { normalX: side * normalX, normalY: side * normalY };
    broken(ball, { ...normal, speed, alongX, alongY, vx, vy, strength, world: false });
  };
  if (breaksA) hit(a, b, 1, both ? (closing * b.mass) / total : closing);
  if (breaksB) hit(b, a, -1, both ? (closing * a.mass) / total : closing);
}

function takesTooMuch(ball: Ball, speedChange: number, settings: Settings): boolean {
  if (ball.held) return false; // the hand's own pull never breaks it
  return speedChange > strengthOf(ball, settings);
}

function strengthOf(ball: Ball, settings: Settings): number {
  return BREAK_SPEED * settings.toughness * (REFERENCE_RADIUS / ball.radius) ** 0.25;
}

/** Loose snow softens a landing. */
function cushioned(closing: number, contact: Contact, h: number, scene: Scene): number {
  const surface = surfaceById(scene, contact.surfaceId);
  const column = surface ? columnAt(surface, contact.a.x) : -1;
  if (!surface?.field || column < 0) return closing;
  // Snow that gives way has been packed out of the ball's path (physics/crush.ts): it takes only the speed that the
  // gap left cannot, where hard snow stops all of it.
  const speed = surface.field.yields > 0 ? Math.max(0, closing - Math.max(0, contact.gap) / h) : closing;
  const loose = surface.field.depth[column]! - surface.field.firm[column]!;
  return Math.sqrt(Math.max(0, speed * speed - CUSHION * Math.min(loose, contact.a.radius / 2)));
}
