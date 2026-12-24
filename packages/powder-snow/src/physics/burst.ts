/**
 * What a broken ball turns into: a few lumps, many fine crumbs, powder, and snow stuck to a wall. A joint that cracks sheds
 * a few crumbs too.
 */
import { areaOfPiece, radiusOfPiece } from '../geometry';
import { clamp } from '../math';
import { GRAIN, STEP, type Ball, type Bond, type Mote, type Grains, type Scene, type Settings } from '../model';
import { raiseDust } from './air/dust';
import { emitGrain } from './air/grains';
import { faceNear } from './air/patches';
import { setBallArea } from './ball';
import { neckRim } from './bonds';
import type { Hit } from './breaking';

// Lumps. No one has measured how snowballs break, so these follow ice and packed snow only in shape: the harder the
// hit, the smaller the largest piece, and the next ones smaller by rank.
const LARGEST = 0.6; // most of a ball that stays in one piece
const MOST_LUMPS = 6;
const RANK = 1.25; // piece k is k^-RANK of the largest, as when counts go as (piece mass)^-0.8
const IN_LUMPS = 0.75; // of the snow at most; the rest is fines
const SMALLEST_LUMP = areaOfPiece(2.5); // anything less is a crumb
const LOOSE_LUMP = areaOfPiece(5); // 10 px across: the largest piece of snow that does not cling
const LUMP_PACE = 0.7; // of the fines' speed: the heavier pieces lag
const PATCH_SHARE = 0.3; // of the ball that stays on a wall it hits
const MOST_PATCHES = 12;
const SQUARE_ON = 0.8; // of the normal that must be sideways for a face to count as upright

// A burst. Snow has almost no bounce: what was heading into the thing hit leaves along its surface.
const CRUMB_AREA = 10; // px² of snow per crumb on average
const FEWEST_CRUMBS = 12;
const MOST_CRUMBS = 180; // of the 600 the world can hold, so that other snow in flight has room
const KEPT_ALONG = 0.7; // share of the speed along the surface that the snow keeps: friction takes the rest
const SPLASH = [0.5, 0.8] as const; // shares of the impact speed that crumbs leave the hit at, lumps to fine bits
const ANGLE = [0.3, 1.25] as const; // rad off the surface, mostly low, so that the splash is a fan and not a bounce
const LEVELS_OFF = 0.35; // how much less than in proportion the speed along the surface grows towards the ball's rim
const FULL_SPEED = 900; // px/s of impact above which more goes into crushing the snow than into throwing it
const BEYOND_FULL = 0.5; // share of the speed above that which still throws
const GOLDEN = 2.39996; // rad, the golden angle: pieces set out by it fill a disc evenly
const COLLAPSE_SPEED = 45; // px/s outwards when a ball falls apart without being hit
const SMALLEST_BIT = 0.3; // of an even share
const BIT_SPREAD = 2.1; // so that bits average an even share

// A cracking joint.
const CHIPPED = 0.03; // share of the smaller ball's snow that a crack or a break sheds
const CHIPS = 8;
const CHIP_SPEED = 90; // px/s

/** Where broken balls go. */
export interface Debris {
  grains: Grains;
  dust: Mote[];
}

/** 0 for snow that does not cling, 1 for snow that does: it breaks into big lumps and stays on walls. */
export function clumping(settings: Settings): number {
  return clamp((settings.stickiness - 1) / 0.3, 0, 1);
}

/**
 * The areas of the lumps of a ball of `area` px² hit at `force` times what it could stand. `largest` px² is the most
 * that one piece of this snow can be.
 */
export function lumpAreas(area: number, force: number, largest: number, random: () => number): number[] {
  const share = clamp(Math.min(0.7 - 0.1 * force, 2 / force ** 2), 0.02, LARGEST);
  const lumps: number[] = [];
  let left = area * IN_LUMPS;
  for (let rank = 1; rank <= MOST_LUMPS; rank++) {
    // Loose snow caps them all, so chance has to tell them apart.
    const lump = Math.min(area * share * rank ** -RANK, largest * (1 - 0.6 * random() * Math.min(1, rank - 1)));
    if (lump < SMALLEST_LUMP || lump > left) continue;
    lumps.push(lump);
    left -= lump;
  }
  return lumps;
}

/**
 * Turns all of a ball's snow into debris. A hit ball splashes along what it hit; one that breaks for any other
 * reason (`hit` null) falls apart where it is.
 */
export function crumble(
  ball: Ball,
  hit: Hit | null,
  { grains, dust }: Debris,
  scene: Scene,
  settings: Settings,
  random: () => number,
): void {
  const cling = clumping(settings);
  const force = hit ? hit.speed / hit.strength : 1;
  let left = ball.area;
  if (hit) {
    const x = ball.x - hit.normalX * ball.radius;
    const y = ball.y - hit.normalY * ball.radius;
    raiseDust(dust, x, y, ball.radius, hit.normalX, hit.normalY, hit.speed, settings.spray, random);
    left -= stick(ball, hit, cling * PATCH_SHARE, grains, scene);
  }

  const turned = random() * 2 * Math.PI;
  /** A piece whose middle is `out` radii from that of the ball, 0 to 1, in a direction of its own. */
  const emit = (out: number, index: number, lightness: number, area: number, kind: number) => {
    const reach = out * Math.max(0, ball.radius - radiusOfPiece(area));
    const angle = turned + index * GOLDEN;
    const piece = { fromX: Math.cos(angle) * reach, fromY: Math.sin(angle) * reach, area, kind, lightness };
    if (hit) splash(ball, hit, piece, grains, random);
    else collapse(ball, piece, grains);
  };
  // Lumps first, so that a full store merges fines and not them. The largest is from near the middle.
  lumpAreas(left, force, LOOSE_LUMP + cling * ball.area, random).forEach((area, rank) => {
    emit(rank === 0 ? 0.2 : 0.4 + 0.6 * random(), rank, 0, area, GRAIN.lump);
    left -= area;
  });

  // A nearly full store gets fewer, larger crumbs, which costs less than merging them one by one.
  const room = Math.max(FEWEST_CRUMBS, grains.x.length - grains.count);
  const count = Math.min(room, Math.round(clamp(left / CRUMB_AREA, FEWEST_CRUMBS, MOST_CRUMBS)));
  for (let crumb = 0; crumb < count; crumb++) {
    // Fine bits fly fastest. The last crumb takes what is left, so no snow is lost to rounding.
    const lightness = random();
    const share = (left / (count - crumb)) * (SMALLEST_BIT + BIT_SPREAD * (1 - lightness) ** 2);
    const area = crumb === count - 1 ? left : Math.min(left, share);
    left -= area;
    emit(Math.sqrt((crumb + random()) / count), crumb, lightness, area, GRAIN.fine);
  }
}

/** Leaves snow on the upright face that was hit, and returns how much. */
function stick(ball: Ball, hit: Hit, share: number, grains: Grains, scene: Scene): number {
  if (share <= 0 || !hit.world || Math.abs(hit.normalX) < SQUARE_ON) return 0;
  const side = Math.sign(hit.normalX);
  let patches = 0;
  for (let i = 0; i < grains.count; i++) if (grains.kind[i] === GRAIN.patch) patches++;
  const x = faceNear(scene, ball.x - side * ball.radius, ball.y, side);
  if (x === null || patches >= MOST_PATCHES || grains.count >= grains.x.length) return 0;
  const area = ball.area * share;
  emitGrain(grains, x, ball.y, side, 0, area, GRAIN.patch);
  return area;
}

interface Piece {
  fromX: number; // px from the middle of the ball
  fromY: number;
  area: number;
  kind: number;
  lightness: number; // 0 to 1: the finest bits fly fastest
}

/**
 * Sends a piece on with the speed the ball had, to be thrown off along the surface when it gets there. The ball does
 * not go flat at once: what touches splashes first, and the far side comes down behind it.
 */
function splash(
  ball: Ball,
  { normalX, normalY, speed, alongX, alongY, vx, vy }: Hit,
  { fromX, fromY, area, kind, lightness }: Piece,
  grains: Grains,
  random: () => number,
): void {
  const tangentX = -normalY;
  const tangentY = normalX;
  // As in a jet that meets a wall, what arrives in the middle all but stays there and what is further out leaves the
  // faster. The ball is spread out wider so, and its heap is highest where it hit.
  const across = clamp((fromX * tangentX + fromY * tangentY) / ball.radius, -1, 1);
  const height = 1 + (fromX * normalX + fromY * normalY) / ball.radius; // radii above what was hit

  const impact = Math.min(speed, FULL_SPEED) + BEYOND_FULL * Math.max(0, speed - FULL_SPEED);
  const pace = kind === GRAIN.lump ? LUMP_PACE : 1;
  // A speed and an angle off the surface for each, which fills a dome; drawn apart, the two would fill a box.
  const burst = impact * pace * (SPLASH[0] + (SPLASH[1] - SPLASH[0]) * lightness * random() ** 0.3);
  const angle = ANGLE[0] + (ANGLE[1] - ANGLE[0]) * random() ** 1.2;
  const slid = KEPT_ALONG * ((vx - alongX) * tangentX + (vy - alongY) * tangentY);
  const along = slid * pace + across * (1 + LEVELS_OFF * (1 - across * across)) * Math.cos(angle) * burst;
  // Off an upright face snow comes back at anything from that speed to none: some of it just drops down along the face.
  const off = Math.sin(angle) * burst * (1 - Math.abs(normalX) * random() ** 2);

  // Back to where the ball was as this step began: the crumbs still have all of it before them.
  const i = emitGrain(grains, ball.previousX + fromX, ball.previousY + fromY, vx, vy, area, kind);
  if (i < 0) return;
  const closing = Math.max(COLLAPSE_SPEED, (alongX - vx) * normalX + (alongY - vy) * normalY);
  const since = Math.min(
    STEP,
    Math.hypot(ball.x - ball.previousX, ball.y - ball.previousY) / Math.max(1, Math.hypot(vx, vy)),
  );
  grains.age[i] = -since - Math.max(0, height * ball.radius - radiusOfPiece(area)) / closing;
  grains.splashX[i] = alongX + tangentX * along + normalX * off;
  grains.splashY[i] = alongY + tangentY * along + normalY * off;
}

function collapse(ball: Ball, { fromX, fromY, area, kind }: Piece, grains: Grains): void {
  const out = COLLAPSE_SPEED / ball.radius;
  const vx = ball.vx * KEPT_ALONG + fromX * out;
  const vy = ball.vy * KEPT_ALONG + fromY * out;
  emitGrain(grains, ball.x + fromX, ball.y + fromY, vx, vy, area, kind);
}

/** A cracking neck spits a few crumbs out of both sides, taken from the two balls it joined. */
export function chip(bond: Bond, grains: Grains, random: () => number): void {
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
