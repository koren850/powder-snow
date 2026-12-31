/** Snow pushed over an end comes down in pieces (architecture, section 4.8). */
import { expect, it } from 'vitest';
import { GRAIN } from '../../../src/model';
import { createGrains } from '../../../src/physics/air/grains';
import { throwRubble } from '../../../src/physics/air/rubble';
import { createRandom } from '../../../src/math';
import { columnTop, nearestColumn } from '../../../src/snow/field';
import { makeWorld } from '../../helpers';

it('clods leave from the foot of the heap, so that they do not drop back onto the end', () => {
  const grains = createGrains(500);
  const off = makeWorld({ startDepth: 0 }).scene.surfaces.find(({ kind }) => kind === 'surface')!;
  const x = off.x + off.width;
  const foot = columnTop(off, nearestColumn(off, x));
  throwRubble(grains, createRandom(1), [{ x, y: 0, area: 4000, vx: 200, off }], true);
  const clods = [...grains.kind.slice(0, grains.count)].flatMap((kind, i) => (kind === GRAIN.lump ? [i] : []));
  expect(clods.length).toBeGreaterThan(5);
  for (const i of clods) {
    expect(foot - grains.y[i]!).toBeGreaterThan(0);
    expect(foot - grains.y[i]!).toBeLessThan(10);
  }
});
