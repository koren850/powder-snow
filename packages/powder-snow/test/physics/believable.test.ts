/** Random play, and then a look at every stack that is left standing: each must be one that real snow could make. */
import { expect, it } from 'vitest';
import { PRESET_NAMES } from '../../src/settings/presets';
import { resolveSettings } from '../../src/settings/resolve';
import { hand, makeWorld, run } from '../helpers';

const TOP = 400; // of the box, which reaches from x 320 to 976
const ROUNDS = 6;
const SEEDS = [1, 2, 3];

/** What is wrong with the stacks that stand in this world, in words. */
function oddStacks({ balls }: ReturnType<typeof makeWorld>): string[] {
  const odd: string[] = [];
  for (const { a, b } of balls.bonds) {
    const pair = `${a.radius.toFixed(1)} px on ${b.radius.toFixed(1)} px`;
    if (a.radius > 1.26 * b.radius) odd.push(`${pair}: too big for the one below`);
    // The weight of the whole must lie over the lowest ball.
    if (b.level !== 1) continue;
    const above = balls.bonds.filter((bond) => bond.b === a).map((bond) => bond.a);
    const all = [a, b, ...above];
    const middle = all.reduce((sum, one) => sum + one.x * one.mass, 0) / all.reduce((sum, one) => sum + one.mass, 0);
    // Or it leans on a ball beside it.
    const leans = balls.list.some(
      (o) =>
        !all.includes(o) &&
        all.some((one) => one !== b && Math.hypot(o.x - one.x, o.y - one.y) < 1.1 * (o.radius + one.radius)),
    );
    if (!leans && Math.abs(middle - b.x) > 0.75 * b.radius) odd.push(`${pair}: its weight is beside its foot`);
  }
  for (const one of balls.list) {
    if (one.level > 1 && !balls.bonds.some(({ a, b }) => a === one || b === one)) {
      const under = balls.list.filter(
        (o) => o !== one && Math.hypot(o.x - one.x, o.y - one.y) < 1.1 * (o.radius + one.radius),
      );
      if (under.length === 1)
        odd.push(`${one.radius.toFixed(1)} px balances loose on ${under[0]!.radius.toFixed(1)} px`);
    }
  }
  return odd;
}

it.each(PRESET_NAMES.filter((name) => resolveSettings(name).interactive))(
  '%s leaves no impossible stack',
  (preset) => {
    for (const seed of SEEDS) {
      const world = makeWorld({ ...resolveSettings(preset), startDepth: 6 * seed }, seed);
      const mouse = hand(world);
      let state = seed;
      const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
      run(world, 0.3);
      for (let round = 0; round < ROUNDS; round++) {
        world.addBall(340 + 620 * random(), null, 6 + 22 * random(), 0, 0);
        run(world, 1.5);
        // Put one ball down on another.
        const [one, other] = [...world.balls.list].sort(() => random() - 0.5);
        if (!one || !other) continue;
        mouse.move(one.x, one.y, 0);
        if (!mouse.press()) continue;
        mouse.move(one.x, TOP - 150, 0.4);
        mouse.move(other.x + (random() - 0.5) * other.radius, TOP - 150, 0.5);
        mouse.move(other.x, other.y - other.radius - one.radius - 2, 0.5);
        mouse.release();
        mouse.move(200, 100, 0.2);
        run(world, 5);
        expect(oddStacks(world), `seed ${seed}, round ${round}`).toEqual([]);
      }
    }
  },
  60_000,
);
