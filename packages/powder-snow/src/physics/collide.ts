/** Finds what touches what. */
import { closestOnRounded } from '../geometry';
import { GRAVITY, type Ball, type Scene, type Settings, type Surface } from '../model';
import type { SettledBall } from './ball';
import { isTopHeavy, soleOf, SUPPORTING_NORMAL, TOUCHING } from './shape';
import { isBehind } from './shove';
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
// The same for a ball fresh from the hand that stops on snow, to which its new surface freezes at once: it stays on up
// to 45°. Chosen, so that it does not roll back down the track it has just made.
const FRESH_HOLD = 1;
// Rolling on, it still packs the snow it meets, with no heap before it to stop it: chosen, so that one let go at a calm
// 300 px/s goes on for about 250 px.
const FRESH_ROLL = 0.12;
const BALL_ROLL = 0.04; // the same between two moving balls, share of the smaller radius
const ELEMENT_ROLL = { moving: 0.02, resting: 0.03 }; // bare elements are slick, so a gale clears ledges
const CLING = 0.65; // snow on snow: a ball set gently on another stays up to 32° off the top, long enough to freeze
const CLING_SPEED = 40; // px/s between two balls under which they cling
// Gravity adds speed between substeps; under heavy gravity a bouncy ball would live off it and hop for ever.
const QUIET_FALL = 0.025; // s of free fall whose speed is too little to bounce from
// An impact crushes the snow where the two meet, and the broken grains lock together, as sticky snow does: what lands
// neither skids nor rolls far. The speeds, angles and levers are chosen by eye and by where piles come to rest.
const CRUSH_SPEED = 90; // px/s of closing; resting contacts and the bumps under a rolling ball stay below this
const STEEP_ENOUGH_TO_CRUSH = 0.75; // closing over sliding: flatter than about 37° it skims and rolls on
const STEEP_ON_SNOW = 1.25; // snow gives way, so there a ball ploughs on unless it came down steeply
const CRUSH_FRICTION = 1;
const CRUSH_ARM = 0.3; // lever of the crushed patch while the blow lasts, as a share of the radius
// Such a blow also knocks a flat onto a ball, which holds it back until it has turned far enough to wear it off.
const DENT_ARM = 0.1; // half-width of that flat as a share of the radius
const DENT_TURN = 4; // radians
// A snowball is not quite round, so one that cannot freeze to the ball under it never balances there.
const LUMPY = 0.06; // rad the outline is out of true: a little more than friction between two balls holds
const FOOT_SPEED = 20; // px/s above which a stack is under way and rolls
const LOADED_FLAT = 0.09; // only a ball with others on top is flattened more than this

interface Material {
  friction: number;
  roll: { moving: number; resting: number };
  soft: boolean;
}

/** Writes contacts into `pool`, growing it if needed. Returns how many are in use. `balls` are ordered lowest first. */
export function findContacts(balls: readonly Ball[], scene: Scene, settings: Settings, pool: Contact[]): number {
  const list = new ContactList(pool, settings);
  // The world first, then ball on ball: solved in that order, weight reaches the bottom of a heap sooner.
  const awake = balls.filter((ball) => !ball.asleep);
  for (const ball of awake) findWorldContacts(ball, scene, list);
  let widest = 0;
  for (const { radius } of balls) widest = Math.max(widest, radius);
  let seen = 0; // of those awake
  for (const [index, ball] of balls.entries()) {
    if (!ball.asleep) seen++;
    // Two sleepers have nothing to do with each other.
    const others = ball.asleep ? awake : balls;
    const highest = ball.y - ball.radius - widest - MARGIN; // from here on up, all others are out of reach
    for (let next = ball.asleep ? seen : index + 1; next < others.length; next++) {
      if (others[next]!.y < highest) break;
      findPairContact(ball, others[next]!, list);
    }
  }
  return list.count;
}

const SNOW: Material = { friction: SNOW_FRICTION, roll: SNOW_ROLL, soft: true };
// Past the end of an element nothing is under the ball for it to freeze to: there it rolls off.
const LAST_SNOW: Material = { ...SNOW };
const ELEMENT: Material = { friction: ELEMENT_FRICTION, roll: ELEMENT_ROLL, soft: false };
const BALL: Material = { friction: BALL_FRICTION, roll: SNOW_ROLL, soft: false };

class ContactList {
  count = 0;

  constructor(
    private readonly pool: Contact[],
    private readonly settings: Settings,
  ) {}

  canFreeze(a: Ball, b: Ball): boolean {
    return this.settings.stickiness > 0 && !mustRollOff(a, b, this.settings);
  }

  add(a: Ball, b: Ball | null, material: Material, normalX: number, normalY: number, gap: number, surfaceId: number) {
    const contact = (this.pool[this.count] ??= { a } as Contact);
    this.count++;
    contact.a = a;
    contact.b = b;
    contact.normalX = normalX;
    contact.normalY = normalY;
    contact.gap = gap;
    const cling = b ? 0 : clingOf(a, material, this.settings.stickiness);
    contact.friction = Math.max(cling, material.friction) * this.settings.friction;
    const { rollingDrag } = this.settings;
    const groundRoll = b ? 0 : Math.max(groundArm(a, material), cling * a.radius) * rollingDrag;
    contact.rollArm = b ? ballArm(a, b, this.settings) : groundRoll;
    contact.surfaceId = surfaceId;
    contact.soft = material.soft;
    contact.closing = Math.max(0, -separatingSpeed(contact));
    const quiet = contact.closing <= GRAVITY * this.settings.gravity * QUIET_FALL;
    contact.bounce = quiet ? 0 : this.settings.bounce;
    contact.blow = false;
    contact.spare = false;
    if (b && gap <= TOUCHING) (a as SettledBall).tumbled = (b as SettledBall).tumbled = true;
    if (mustRollOff(a, b, this.settings)) {
      // Nothing clings there, or it would stay only to break.
      contact.rollArm = 0;
      // Off a smaller ball it tumbles: with no friction it would shoot that one out from under itself.
      if (!isTopHeavy(a.y < b!.y ? a : b!, a.y < b!.y ? b! : a)) contact.friction = 0;
    } else if (this.settings.stickiness > 0 && isBlow(contact)) {
      contact.blow = true;
      (a as SettledBall).dent = DENT_TURN;
      if (b) (b as SettledBall).dent = DENT_TURN;
      contact.friction = Math.max(contact.friction, CRUSH_FRICTION * this.settings.friction);
      contact.rollArm = Math.max(contact.rollArm, CRUSH_ARM * Math.min(a.radius, b?.radius ?? a.radius));
    }
    // The hand bears a carried stack: what it brushes on the way down must not catch its lowest ball.
    if (a.held && (a as SettledBall).carries) contact.friction = contact.rollArm = 0;
    contact.normalImpulse = 0;
    contact.tangentImpulse = 0;
    contact.rollImpulse = 0;
  }
}

/** What lands on the highest ball a stack may have, or on one far smaller than itself, has to roll off it. */
function mustRollOff(a: Ball, b: Ball | null, settings: Settings): boolean {
  if (!b) return false;
  const [upper, lower] = a.y < b.y ? [a, b] : [b, a];
  return lower.level >= settings.maxStack || isTopHeavy(upper, lower);
}

/**
 * A landing on another ball, or that of a ball which has tumbled off one: those are what would scatter a heap, while a
 * ball tossed by itself keeps going. Not a ball running over a bump, and not one the hand presses against something.
 */
function isBlow(contact: Contact): boolean {
  const { a, b, normalX, normalY, closing } = contact;
  if (closing <= CRUSH_SPEED || a.held || b?.held) return false;
  if (!b && !(a as SettledBall).tumbled) return false;
  const along = (a.vx - (b ? b.vx : 0)) * normalY - (a.vy - (b ? b.vy : 0)) * normalX;
  return closing > (contact.soft ? STEEP_ON_SNOW : STEEP_ENOUGH_TO_CRUSH) * Math.abs(along);
}

/** How firmly a ball fresh from the hand holds on to the snow it has stopped on. */
function clingOf(ball: Ball, material: Material, stickiness: number): number {
  const clings = (ball as SettledBall).fresh && material === SNOW && isResting(ball);
  return clings ? FRESH_HOLD * Math.min(1, stickiness) : 0;
}

function groundArm(ball: Ball, material: Material): number {
  // A loaded base has frozen into what it stands on, so a snowman stands through a gusty gale.
  if (ball.flat > LOADED_FLAT || isLoadedFoot(ball as SettledBall)) return ball.radius;
  const fresh = (ball as SettledBall).fresh && material.soft;
  const moving = fresh ? FRESH_ROLL : material.roll.moving;
  const arm = isResting(ball) ? material.roll.resting : moving;
  return ((ball as SettledBall).dent > 0 ? Math.max(arm, DENT_ARM) : arm) * ball.radius;
}

function ballArm(a: Ball, b: Ball, settings: Settings): number {
  const radius = Math.min(a.radius, b.radius);
  const gentle = Math.hypot(a.vx - b.vx, a.vy - b.vy) < CLING_SPEED;
  if (gentle && settings.stickiness > 0) return CLING * radius;
  return BALL_ROLL * radius * settings.rollingDrag;
}

/** One that has another frozen on it stands firm from that moment, long before it has flattened. */
function isLoadedFoot(ball: SettledBall): boolean {
  return ball.carries && ball.balanced && Math.hypot(ball.vx, ball.vy) < FOOT_SPEED;
}

function isResting(ball: Ball): boolean {
  return Math.hypot(ball.vx, ball.vy) < RESTING_SPEED && Math.abs(ball.spin) * ball.radius < RESTING_SPEED;
}

function findWorldContacts(ball: Ball, scene: Scene, list: ContactList): void {
  for (const surface of scene.surfaces) {
    if (!surface.active || !isNear(ball, surface) || isBehind(ball as SettledBall, surface)) continue;
    // A held ball takes the snow inside it instead, so nothing soft fights the hand.
    const isPastEnd = ball.x < surface.x || ball.x > surface.x + surface.width;
    if (!ball.held) {
      findSnowPoints(ball, surface, MARGIN, ({ normalX, normalY, gap }) => {
        list.add(ball, null, isPastEnd ? LAST_SNOW : SNOW, normalX, normalY, gap, surface.id);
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
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const reach = a.radius + b.radius + MARGIN;
  if (dx * dx + dy * dy >= reach * reach) return;
  const distance = Math.hypot(dx, dy);
  // Two balls in one place are parted upwards, which is always free.
  let normalX = distance > 0 ? dx / distance : 0;
  let normalY = distance > 0 ? dy / distance : -1;
  if (Math.abs(normalX) < LUMPY && !list.canFreeze(a, b)) {
    const upper = a.y < b.y ? a : b;
    const side = normalX === 0 ? Math.sign(upper.seed - 0.5) : Math.sign(normalX);
    normalX = LUMPY * side;
    normalY = Math.sign(normalY) * Math.sqrt(1 - LUMPY * LUMPY);
  }
  list.add(a, b, BALL, normalX, normalY, distance - a.radius - b.radius, -1);
}
