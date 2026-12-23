/** The frame budget: 60 balls in a full storm (architecture, section 7). */
import { expect, it } from 'vitest';
import { makeWorld, run } from '../helpers';

it('steps 60 balls in a storm in under 2 ms of CPU time', () => {
  const world = makeWorld({ storm: 1, amount: 1, maxBalls: 60, startDepth: 20, toughness: 5 });
  for (let i = 0; i < 60; i++) world.addBall(40 + (i % 30) * 42, i < 30 ? 0 : 1, 6 + (i % 7), 0, 0);
  run(world, 2);
  const before = process.cpuUsage();
  run(world, 3);
  const used = process.cpuUsage(before);
  expect(world.balls.list.length).toBeGreaterThan(30);
  expect((used.user + used.system) / 1000 / 180).toBeLessThan(2);
});
