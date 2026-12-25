/** Snow pushed over an end comes down in pieces (architecture, section 4.8). */
import { expect, it } from 'vitest';
import { GRAIN } from '../../../src/model';
import { createGrains } from '../../../src/physics/air/grains';
import { throwRubble } from '../../../src/physics/air/rubble';
import { createRandom } from '../../../src/math';

it('clods leave from the foot of the heap, so that they do not drop back onto the end', () => {
  const grains = createGrains(500);
  throwRubble(grains, createRandom(1), [{ x: 500, y: 300, area: 4000, vx: 200 }], true);
  const clods = [...grains.kind.slice(0, grains.count)].flatMap((kind, i) => (kind === GRAIN.lump ? [i] : []));
  expect(clods.length).toBeGreaterThan(5);
  for (const i of clods) expect(300 - grains.y[i]!).toBeLessThan(10);
});
