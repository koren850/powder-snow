/** Snow pushed over an end or thrown up by a tool, broken into uneven pieces: from one spot it would fall as a string. */
import { GRAIN, STEP, type Grains } from '../../model';
import { emitGrain, sprayGrains } from './grains';

// What is pushed over an end comes down as clods and the crumbs between them.
const CLOD = 160; // px², about 10 px across; the largest are as large as the largest lumps of a broken ball
const CLOD_SHARE = 0.45;
const RUBBLE = { piece: 14, slowest: 0.1, fastest: 1, lift: 40, kind: GRAIN.fine };
// The heap that is pushed over an end is about this high, and its face leans back about as far: a crumb that leaves it
// higher up starts that much further in.
const HEAP_HEIGHT = 30; // px
const FOOT_HEIGHT = 8; // px; clods come off the foot of that face: from higher up they would drop back onto the end
const ROUNDING = 1e-6; // of a portion: what adding up can leave over
const UNEVEN = 0.6; // of its average size, by which a piece is larger or smaller
const MOST_THROWN = 40; // pieces in a step, and
const FREE_SHARE = 0.12; // no more than this of the places left, so that a long stroke never finds the air full

/** Snow leaving the surface at one spot. */
export interface Thrown {
  x: number;
  y: number;
  area: number;
  vx: number;
}

/** Lets all that a step pushed over an end fall, and empties `rubble`. Without `clods` it all goes as crumbs. */
export function throwRubble(grains: Grains, random: () => number, rubble: Thrown[], withClods: boolean): void {
  const total = sum(rubble);
  if (total <= 0) return;
  const clods = withClods ? Math.floor((CLOD_SHARE * total) / CLOD) : 0;
  const crumbs = 1 - (clods * CLOD) / total;
  const pieces = piecesFor(grains, total, RUBBLE.piece);
  if (clods > 0) {
    for (const { x, y, area, vx } of split(rubble, total / clods, random)) {
      emitGrain(
        grains,
        x - vx * STEP * random(),
        y - FOOT_HEIGHT * random(),
        vx * random(),
        0,
        area * (1 - crumbs),
        GRAIN.lump,
      );
    }
  }
  for (const { x, y, area, vx } of split(rubble, total / pieces, random)) {
    const height = HEAP_HEIGHT * random();
    const back = Math.sign(vx) * height + vx * STEP * random();
    sprayGrains(grains, random, x - back, y - height, area * crumbs, vx, {
      ...RUBBLE,
      most: 1,
    });
  }
  rubble.length = 0;
}

/** In how many pieces of about `size` px² to throw this much: fewer as the air fills, but none larger than a clod. */
export function piecesFor({ count, x }: Grains, area: number, size: number): number {
  const most = Math.min(MOST_THROWN, Math.floor(FREE_SHARE * (x.length - count)));
  return Math.max(1, Math.ceil(area / CLOD), Math.min(Math.ceil(area / size), most));
}

export function sum(thrown: readonly Thrown[]): number {
  return thrown.reduce((total, { area }) => total + area, 0);
}

/** The same snow in uneven portions of about `size` px², each leaving from where its first bit did. */
export function split(thrown: readonly Thrown[], size: number, random: () => number): Thrown[] {
  const portions: Thrown[] = [];
  let room = 0; // px² that the last portion still takes
  for (const { x, y, area, vx } of thrown) {
    let left = area;
    while (left > 0) {
      if (room <= size * ROUNDING) {
        portions.push({ x, y, area: 0, vx });
        room = size * (1 + UNEVEN * (2 * random() - 1));
      }
      const taken = left - room < size * ROUNDING ? left : room;
      portions.at(-1)!.area += taken;
      room -= taken;
      left -= taken;
    }
  }
  return portions;
}
