/** Finds what touches what. */
import { closestOnRounded } from '../geometry';
import { GRAVITY, type Ball, type Scene, type Settings, type Surface } from '../model';
import { flatOf, soleOf, SUPPORTING_NORMAL } from './shape';
import { findSnowPoints } from './snow-contacts';
import { separatingSpeed, type Contact } from './solver';

export const MARGIN = 8; // px; more than a ball can travel in one substep (3000 px/s / 480), so nothing tunnels

const BALL_FRICTION = 0.5;
const SNOW_FRICTION = 0.6;
const ELEMENT_FRICTION = 0.4;
const RESTING_SPEED = 8; // px/s under which a contact counts as resting and holds harder
// Lever arm as a share of the radius; holds 8° slopes. Moving, it is small: on snow a rolling ball also has to set in
// motion all it picks up, which is most of what slows it.
const SNOW_ROLL = { moving: 0.028, resting: 0.15 };
const BALL_ROLL = 0.04; // the same between two moving balls, share of the smaller radius
const ELEMENT_ROLL = { moving: 0.02, resting: 0.03 }; // bare elements are slick, so a gale clears ledges
const CLING = 0.65; // snow on snow: a ball set gently on another stays up to 32° off the top, long enough to freeze
const CLING_SPEED = 40; // px/s between two balls under which they cling
// Gravity adds speed between substeps; under heavy gravity a bouncy ball would live off it and hop for ever.
const QUIET_FALL = 0.025; // s of free fall whose speed is too little to bounce from
const LOADED_FLAT = 0.09; // only a ball with others on top is flattened more than this

interface Material {
  friction: number;
  roll: { moving: number; resting: number };
  soft: boolean;
}

/** Writes contacts into `pool`, growing it if needed. Returns how many are in use. */
export function findContacts(balls: readonly Ball[], scene: Scene, settings: Settings, pool: Contact[]): number {
  const list = new ContactList(pool, settings);
  // The world first, then ball on ball: solved in that order, weight reaches the bottom of a heap sooner.
  for (const ball of balls) {
    if (!ball.asleep) findWorldContacts(ball, scene, list);
  }
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) findPairContact(balls[i]!, balls[j]!, list);
  }
  return list.count;
}

const SNOW: Material = { friction: SNOW_FRICTION, roll: SNOW_ROLL, soft: true };
const ELEMENT: Material = { friction: ELEMENT_FRICTION, roll: ELEMENT_ROLL, soft: false };
const BALL: Material = { friction: BALL_FRICTION, roll: SNOW_ROLL, soft: false };

class ContactList {
  count = 0;

  constructor(
    private readonly pool: Contact[],
    private readonly settings: Settings,
  ) {}

  add(a: Ball, b: Ball | null, material: Material, normalX: number, normalY: number, gap: number, surfaceId: number) {
    const contact = (this.pool[this.count] ??= { a } as Contact);
    this.count++;
    contact.a = a;
    contact.b = b;
    contact.normalX = normalX;
    contact.normalY = normalY;
    contact.gap = gap;
    contact.friction = material.friction * this.settings.friction;
    contact.rollArm = b ? ballArm(a, b, this.settings) : groundArm(a, material) * this.settings.rollingDrag;
    contact.surfaceId = surfaceId;
    contact.soft = material.soft;
    contact.closing = Math.max(0, -separatingSpeed(contact));
    const quiet = contact.closing <= GRAVITY * this.settings.gravity * QUIET_FALL;
    contact.bounce = quiet ? 0 : this.settings.bounce;
    contact.normalImpulse = 0;
    contact.tangentImpulse = 0;
    contact.rollImpulse = 0;
  }
}

function groundArm(ball: Ball, material: Material): number {
  // A loaded base has frozen into what it stands on, so a snowman stands through a gusty gale.
  if (flatOf(ball) > LOADED_FLAT) return ball.radius;
  return (isResting(ball) ? material.roll.resting : material.roll.moving) * ball.radius;
}

function ballArm(a: Ball, b: Ball, settings: Settings): number {
  const radius = Math.min(a.radius, b.radius);
  const gentle = Math.hypot(a.vx - b.vx, a.vy - b.vy) < CLING_SPEED;
  if (gentle && settings.stickiness > 0) return CLING * radius;
  return BALL_ROLL * radius * settings.rollingDrag;
}

function isResting(ball: Ball): boolean {
  return Math.hypot(ball.vx, ball.vy) < RESTING_SPEED && Math.abs(ball.spin) * ball.radius < RESTING_SPEED;
}

function findWorldContacts(ball: Ball, scene: Scene, list: ContactList): void {
  for (const surface of scene.surfaces) {
    if (!surface.active || !isNear(ball, surface)) continue;
    // A held ball takes the snow inside it instead, so nothing soft fights the hand.
    if (!ball.held) {
      findSnowPoints(ball, surface, MARGIN, ({ normalX, normalY, gap }) => {
        list.add(ball, null, SNOW, normalX, normalY, gap, surface.id);
      });
    }
    findElementContact(ball, surface, list);
  }
  const leftGap = ball.x - ball.radius;
  if (leftGap < MARGIN) list.add(ball, null, ELEMENT, 1, 0, leftGap, -1);
  const rightGap = scene.width - ball.x - ball.radius;
  if (rightGap < MARGIN) list.add(ball, null, ELEMENT, -1, 0, rightGap, -1);
}

/** A quick test by boxes; snow can stand far above its surface, so there is no limit upwards. */
function isNear(ball: Ball, surface: Surface): boolean {
  const reach = ball.radius + MARGIN;
  if (ball.x < surface.x - reach || ball.x > surface.x + surface.width + reach) return false;
  return ball.y < surface.y + surface.height + reach;
}

function findElementContact(ball: Ball, surface: Surface, list: ContactList): void {
  if (ball.y + ball.radius + MARGIN < surface.y) return;
  const { normalX, normalY, distance } = closestOnRounded(surface, surface.radius, ball.x, ball.y);
  const gap = distance - (normalY < SUPPORTING_NORMAL ? soleOf(ball) : ball.radius);
  if (gap < MARGIN) list.add(ball, null, ELEMENT, normalX, normalY, gap, surface.id);
}

function findPairContact(a: Ball, b: Ball, list: ContactList): void {
  if (a.asleep && b.asleep) return;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const reach = a.radius + b.radius + MARGIN;
  if (dx * dx + dy * dy >= reach * reach) return;
  const distance = Math.hypot(dx, dy);
  // Two balls in one place are parted upwards, which is always free.
  const normalX = distance > 0 ? dx / distance : 0;
  const normalY = distance > 0 ? dy / distance : -1;
  list.add(a, b, BALL, normalX, normalY, distance - a.radius - b.radius, -1);
}
