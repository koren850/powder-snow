/** Faults that only showed once the parts were played with together in a browser. */
import { describe, expect, it } from 'vitest';
import { findSnowmen } from '../src/render/snowman-layout';
import { makeWorld, run } from './helpers';

/** The fullest of ten equal upright stripes, as a multiple of an even share. */
function fullestStripe(x: Float32Array, count: number, width: number): number {
  const stripes = new Array<number>(10).fill(0);
  for (let i = 0; i < count; i++) stripes[Math.min(9, Math.max(0, Math.floor((x[i]! / width) * 10)))]!++;
  return Math.max(...stripes) / (count / 10);
}

describe('flakes in a storm', () => {
  for (const wind of [100, -300]) {
    it(`do not gather into upright stripes at wind ${wind}`, () => {
      const world = makeWorld({ amount: 1, storm: 1, wind, growth: 0 });
      run(world, 20);
      expect(fullestStripe(world.flakes.x, world.flakes.count, 1300)).toBeLessThan(1.8);
    });
  }
});

describe('snowmen', () => {
  it('sink each ball well into the one below, as in the reference', () => {
    const world = makeWorld();
    world.addSnowman(640, 1, 3, 1);
    run(world, 5);
    const [bottom, middle, head] = world.balls.list;
    for (const [upper, lower] of [
      [middle!, bottom!],
      [head!, middle!],
    ]) {
      const apart = lower!.y - upper!.y;
      expect(apart).toBeLessThan(lower!.radius + upper!.radius * 0.65);
      expect(apart).toBeGreaterThan(lower!.radius + upper!.radius * 0.45);
    }
    expect(world.balls.bonds).toHaveLength(2);
  });

  it('are not seen in two balls that lie side by side', () => {
    const world = makeWorld();
    world.addBall(600, 1, 24, 0, 0);
    world.addBall(634, 1, 9, 0, 0);
    run(world, 3);
    expect(findSnowmen(world.balls.list)).toHaveLength(0);
  });
});
