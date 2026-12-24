/** Which hits break a ball, and the crumbs a broken one leaves (architecture, sections 4.3 and 4.6). */
import { clamp } from '../math';
import type { Ball, Grains, Scene, Settings } from '../model';
import { columnAt } from '../snow/field';
import { emitGrain } from './air/grains';
import type { Contact } from './solver';

const BREAK_SPEED = 550; // px/s; a 14 px ball breaks after a fall of about 110 px, a 20 px one survives 40 px
const REFERENCE_RADIUS = 14; // px, the size BREAK_SPEED is given for; bigger balls are a little weaker
const CUSHION = 10000; // px²/s² of hit speed squared absorbed by each px of loose snow
// A burst. Snow has almost no bounce: what was heading into the thing hit leaves along its surface.
const CRUMB_AREA = 10; // px² of snow per crumb on average
const FEWEST_CRUMBS = 12;
const MOST_CRUMBS = 180; // of the 600 the world can hold, so that other snow in flight has room
const KEPT_ALONG = 0.7; // share of the speed along the surface that the snow keeps: friction takes the rest
const SPLASH = [0.4, 0.75] as const; // shares of the impact speed that crumbs leave the hit at, lumps to fine bits
const ANGLE = [0.3, 1.25] as const; // rad off the surface, mostly low, so that the splash is a fan and not a bounce
const UPRIGHT_DAMPING = 0.2; // share of the speed back off an upright face that is taken away, so snow drops near it
const FULL_SPEED = 900; // px/s of impact above which more goes into crushing the snow than into throwing it
const BEYOND_FULL = 0.5; // share of the speed above that which still throws
const PRINT_WIDTH = 1; // radii to each side that the ball covers as it flattens
const PRINT_HEIGHT = 0.45; // radii off the surface
const UPPER_HALF = 0.5; // share of its height that the upper half of an upright print keeps
const COLLAPSE_SPEED = 45; // px/s outwards when a ball falls apart without being hit
const SMALLEST_BIT = 0.3; // of an even share
const BIT_SPREAD = 2.1; // so that bits average an even share: many fine ones and a few lumps

/** How a ball was hit: what a broken one needs to know about where its snow goes. */
export interface Hit {
  normalX: number; // unit vector out of what was hit
  normalY: number;
  speed: number; // px/s of the ball's speed the hit takes away
  alongX: number; // the velocity of what was hit: none for the world, the shared one for two balls that both break
  alongY: number;
  vx: number; // the ball's velocity before the hit
  vy: number;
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
  const speed = contact.soft ? cushioned(closing, contact, scene) : closing;
  if (takesTooMuch(a, speed, settings)) {
    const { normalX, normalY } = contact;
    broken(a, { normalX, normalY, speed: closing, alongX: 0, alongY: 0, vx: a.vx, vy: a.vy });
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
    broken(ball, { normalX: side * normalX, normalY: side * normalY, speed, alongX, alongY, vx, vy });
  };
  if (breaksA) hit(a, b, 1, both ? (closing * b.mass) / total : closing);
  if (breaksB) hit(b, a, -1, both ? (closing * a.mass) / total : closing);
}

function takesTooMuch(ball: Ball, speedChange: number, settings: Settings): boolean {
  if (ball.held) return false; // the hand's own pull never breaks it
  return speedChange > BREAK_SPEED * settings.toughness * (REFERENCE_RADIUS / ball.radius) ** 0.25;
}

/** Loose snow softens a landing. */
function cushioned(speed: number, contact: Contact, scene: Scene): number {
  const surface = scene.surfaces.find((candidate) => candidate.id === contact.surfaceId);
  const column = surface ? columnAt(surface, contact.a.x) : -1;
  if (!surface?.field || column < 0) return speed;
  const loose = surface.field.depth[column]! - surface.field.firm[column]!;
  return Math.sqrt(Math.max(0, speed * speed - CUSHION * Math.min(loose, contact.a.radius / 2)));
}

/**
 * Turns all of a ball's snow into crumbs. A hit ball splashes along what it hit; one that breaks for any other
 * reason (`hit` null) falls apart where it is.
 */
export function crumble(ball: Ball, hit: Hit | null, grains: Grains, random: () => number): void {
  const count = Math.round(clamp(ball.area / CRUMB_AREA, FEWEST_CRUMBS, MOST_CRUMBS));
  const even = ball.area / count;
  let left = ball.area;
  for (let crumb = 0; crumb < count; crumb++) {
    // Spread evenly from side to side, with a little chance on top.
    const side = ((crumb + random()) / count) * 2 - 1;
    // Fine bits fly fastest, lumps lag. The last crumb takes what is left, so no snow is lost to rounding.
    const lightness = random();
    const area = crumb === count - 1 ? left : Math.min(left, even * (SMALLEST_BIT + BIT_SPREAD * (1 - lightness) ** 2));
    left -= area;
    if (hit) splash(ball, hit, side, lightness, area, grains, random);
    else collapse(ball, side, area, grains, random);
  }
}

function splash(
  ball: Ball,
  { normalX, normalY, speed, alongX, alongY, vx, vy }: Hit,
  side: number,
  lightness: number,
  area: number,
  grains: Grains,
  random: () => number,
): void {
  const tangentX = -normalY;
  const tangentY = normalX;
  const impact = Math.min(speed, FULL_SPEED) + BEYOND_FULL * Math.max(0, speed - FULL_SPEED);
  // A speed and an angle off the surface for each, which fills a dome; drawn apart, the two would fill a box.
  const burst = impact * (SPLASH[0] + (SPLASH[1] - SPLASH[0]) * lightness * random() ** 0.3);
  const angle = ANGLE[0] + (ANGLE[1] - ANGLE[0]) * random() ** 1.2;
  const along = KEPT_ALONG * ((vx - alongX) * tangentX + (vy - alongY) * tangentY) + side * Math.cos(angle) * burst;
  // Thrown back off an upright face, snow would sail far before it fell; most of it drops near the foot.
  const off = Math.sin(angle) * burst * (1 - UPRIGHT_DAMPING * Math.abs(normalX));

  const across = side * ball.radius * PRINT_WIDTH;
  const height = 1 + random() * ball.radius * PRINT_HEIGHT * Math.sqrt(1 - side * side);
  const reach = height - ball.radius; // from the ball's centre, along the normal
  let y = ball.y + tangentY * across + normalY * reach;
  // On a wall the print runs up and down; its upper half is drawn in, so that nothing appears high above the hit.
  if (y < ball.y) y = ball.y + (y - ball.y) * UPPER_HALF;
  const x = ball.x + tangentX * across + normalX * reach;
  // One that starts inside an element or past a side of the page is put right in its first step.
  emitGrain(grains, x, y, alongX + tangentX * along + normalX * off, alongY + tangentY * along + normalY * off, area);
}

function collapse(ball: Ball, side: number, area: number, grains: Grains, random: () => number): void {
  const across = side * ball.radius;
  const down = (random() * 2 - 1) * Math.sqrt(ball.radius ** 2 - across ** 2);
  const out = COLLAPSE_SPEED / ball.radius;
  const vx = ball.vx * KEPT_ALONG + across * out;
  emitGrain(grains, ball.x + across, ball.y + down, vx, ball.vy * KEPT_ALONG + down * out, area);
}
