import { describe, expect, it } from 'vitest';
import { areaForRadius } from '../../src/geometry';
import { Touching } from '../../src/physics/touching';
import { makeWorld } from '../helpers';

describe('what the balls touch', () => {
  it('leaves out a ball that broke in the same step, so that nothing freezes to it', () => {
    const world = makeWorld({ startDepth: 0, growth: 0 });
    const low = world.balls.add(640, 382, areaForRadius(18));
    const high = world.balls.add(640, 347, areaForRadius(18));
    const touching = new Touching();
    touching.find([low, high], [], world.scene, world.settings, 1 / 480);
    const pairs = () => touching.list.slice(0, touching.count).filter(({ b }) => b).length;
    expect(pairs()).toBe(1);
    const before = touching.count;
    touching.forget(high);
    expect(pairs()).toBe(0);
    expect(touching.count).toBe(before - 1);
  });
});
