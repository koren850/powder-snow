import { expect, it } from 'vitest';
import type { Mote } from '../../../src/model';
import { raiseDust, stepDust } from '../../../src/physics/air/dust';
import { topAt } from '../../../src/snow/field';
import { box, VIEW, windWith } from './scene';

it('powder raised by a burst hangs over the snow and does not sink into it', () => {
  const surface = box();
  surface.field!.depth.fill(20);
  const scene = { surfaces: [surface], width: VIEW.width, height: VIEW.height };
  const dust: Mote[] = [];
  raiseDust(dust, 640, topAt(surface, 640), 14, 0, -1, 300, 1, () => 0.5);
  expect(dust.length).toBeGreaterThan(0);
  const wind = windWith({});
  while (dust.length > 0) {
    stepDust(dust, 1 / 60, wind, scene);
    for (const mote of dust) expect(mote.y).toBeLessThan(topAt(surface, mote.x) - 0.2 * mote.size);
  }
});
