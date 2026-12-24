/** What a broken ball turns into: a few lumps, many fine crumbs, powder, and snow stuck to a wall. */
import { areaForRadius, radiusForArea } from '../geometry';
import { clamp } from '../math';
import { GRAIN, type Ball, type Mote, type Grains, type Scene, type Settings } from '../model';
import { raiseDust } from './air/dust';
import { emitGrain } from './air/grains';
import { faceNear } from './air/patches';
import type { Hit } from './breaking';

// Lumps. No one has measured how snowballs break, so these follow ice and packed snow only in shape: the harder the
// hit, the smaller the largest piece, and the next ones smaller by rank.
const LARGEST = 0.6; // most of a ball that stays in one piece
const MOST_LUMPS = 6;
const RANK = 1.25; // piece k is k^-RANK of the largest, as when counts go as (piece mass)^-0.8
const IN_LUMPS = 0.75; // of the snow at most; the rest is fines
const SMALLEST_LUMP = areaForRadius(2.5); // anything less is a crumb
const LOOSE_LUMP = areaForRadius(5); // 10 px across: the largest piece of snow that does not cling
const LUMP_PACE = 0.7; // of the fines' speed: the heavier pieces lag
const PATCH_SHARE = 0.3; // of the ball that stays on a wall it hits
const MOST_PATCHES = 12;
const SQUARE_ON = 0.8; // of the normal that must be sideways for a face to count as upright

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
const PRINT_WIDTH = 1.4; // radii to each side that the ball covers as it flattens
const PRINT_HEIGHT = 0.45; // radii off the surface
const UPPER_HALF = 0.4; // share of its height that the upper half of an upright print keeps
const COLLAPSE_SPEED = 45; // px/s outwards when a ball falls apart without being hit
const SMALLEST_BIT = 0.3; // of an even share
const BIT_SPREAD = 2.1; // so that bits average an even share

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

  const emit = (side: number, lightness: number, area: number, kind: number) => {
    if (hit) splash(ball, hit, side, lightness, area, kind, grains, random);
    else collapse(ball, side, area, kind, grains, random);
  };
  // Lumps first, so that a full store merges fines and not them. The largest stays near the middle.
  lumpAreas(left, force, LOOSE_LUMP + cling * ball.area, random).forEach((area, rank) => {
    const out = (rank === 0 ? 0.2 : 0.35 + 0.6 * random()) * (random() < 0.5 ? -1 : 1);
    emit(out, 0, area, GRAIN.lump);
    left -= area;
  });

  // A nearly full store gets fewer, larger crumbs, which costs less than merging them one by one.
  const room = Math.max(FEWEST_CRUMBS, grains.x.length - grains.count);
  const count = Math.min(room, Math.round(clamp(left / CRUMB_AREA, FEWEST_CRUMBS, MOST_CRUMBS)));
  for (let crumb = 0; crumb < count; crumb++) {
    // Spread evenly from side to side, with a little chance on top.
    const side = ((crumb + random()) / count) * 2 - 1;
    // Fine bits fly fastest. The last crumb takes what is left, so no snow is lost to rounding.
    const lightness = random();
    const share = (left / (count - crumb)) * (SMALLEST_BIT + BIT_SPREAD * (1 - lightness) ** 2);
    const area = crumb === count - 1 ? left : Math.min(left, share);
    left -= area;
    emit(side, lightness, area, GRAIN.fine);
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

function splash(
  ball: Ball,
  { normalX, normalY, speed, alongX, alongY, vx, vy }: Hit,
  side: number,
  lightness: number,
  area: number,
  kind: number,
  grains: Grains,
  random: () => number,
): void {
  const tangentX = -normalY;
  const tangentY = normalX;
  const impact = Math.min(speed, FULL_SPEED) + BEYOND_FULL * Math.max(0, speed - FULL_SPEED);
  const pace = kind === GRAIN.lump ? LUMP_PACE : 1;
  // A speed and an angle off the surface for each, which fills a dome; drawn apart, the two would fill a box.
  const burst = impact * pace * (SPLASH[0] + (SPLASH[1] - SPLASH[0]) * lightness * random() ** 0.3);
  const angle = ANGLE[0] + (ANGLE[1] - ANGLE[0]) * random() ** 1.2;
  const slid = KEPT_ALONG * ((vx - alongX) * tangentX + (vy - alongY) * tangentY);
  const along = slid * pace + side * Math.cos(angle) * burst;
  // Thrown back off an upright face, snow would sail far before it fell; most of it drops near the foot.
  const off = Math.sin(angle) * burst * (1 - UPRIGHT_DAMPING * Math.abs(normalX));

  const across = side * ball.radius * PRINT_WIDTH;
  const thick = ball.radius * PRINT_HEIGHT * Math.sqrt(1 - side * side);
  // A lump keeps its own place in the flattening ball, the fines fill what is under and between.
  const height = 1 + (kind === GRAIN.lump ? Math.min(thick, radiusForArea(area)) : random() * thick);
  const reach = height - ball.radius; // from the ball's centre, along the normal
  let y = ball.y + tangentY * across + normalY * reach;
  // On a wall the print runs up and down; its upper half is drawn in, so that nothing appears high above the hit.
  if (y < ball.y) y = ball.y + (y - ball.y) * UPPER_HALF;
  const x = ball.x + tangentX * across + normalX * reach;
  // One that starts inside an element or past a side of the page is put right in its first step.
  const flyX = alongX + tangentX * along + normalX * off;
  const flyY = alongY + tangentY * along + normalY * off;
  emitGrain(grains, x, y, flyX, flyY, area, kind);
}

function collapse(ball: Ball, side: number, area: number, kind: number, grains: Grains, random: () => number): void {
  const across = side * ball.radius;
  const down = (random() * 2 - 1) * Math.sqrt(ball.radius ** 2 - across ** 2);
  const out = COLLAPSE_SPEED / ball.radius;
  const vx = ball.vx * KEPT_ALONG + across * out;
  emitGrain(grains, ball.x + across, ball.y + down, vx, ball.vy * KEPT_ALONG + down * out, area, kind);
}
