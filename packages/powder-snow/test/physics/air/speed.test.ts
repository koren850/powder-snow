import { describe, expect, it } from 'vitest';
import { createRandom } from '../../../src/math';
import { createFlakes, stepFlakes } from '../../../src/physics/air/flakes';
import { createGrains, emitGrain, stepGrains } from '../../../src/physics/air/grains';
import { Wind } from '../../../src/physics/air/wind';
import { ball, box, ground, settings, VIEW } from './scene';

const STEP = 1 / 60;

describe('speed of the air', () => {
  it('steps wind, flakes and 600 crumbs within 1 ms of CPU in a full storm with 60 balls', () => {
    const storm = settings({ storm: 1, wind: 200 });
    const surfaces = [ground(), box()];
    const balls = Array.from({ length: 60 }, (_, i) => ball(20 + 21 * i, 885 - (i % 5) * 30, 12));
    const scene = { surfaces, width: VIEW.width, height: VIEW.height };
    const [wind, flakes, grains] = [new Wind(1), createFlakes(3000), createGrains(600)];
    const random = createRandom(1);
    const ledger = { created: 0, lost: 0 };
    const step = () => {
      while (grains.count < 600) emitGrain(grains, random() * VIEW.width, random() * 400, 0, 0, 1);
      wind.step(STEP, storm, VIEW, surfaces, balls);
      stepGrains(grains, STEP, wind, scene, storm, ledger);
      stepFlakes(flakes, STEP, VIEW, wind, scene, storm, random);
    };
    for (let i = 0; i < 400; i++) step();
    const start = process.cpuUsage();
    for (let i = 0; i < 300; i++) step();
    const used = process.cpuUsage(start);
    const millisecondsPerStep = (used.user + used.system) / 1000 / 300;
    // eslint-disable-next-line no-console -- the measured time is the point of this test
    console.log(`air: ${millisecondsPerStep.toFixed(3)} ms CPU per step, ${flakes.count} flakes`);
    // The budget for this part is 0.4 ms in a browser; the margin covers a busy test machine.
    expect(millisecondsPerStep).toBeLessThan(1);
  });
});
