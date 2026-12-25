import { describe, expect, it } from 'vitest';
import { crestsOf } from '../../src/render/snow-crests';

/** A stretch of snow whose height in px follows `height`, a column every 3 px. */
const stretch = (height: (x: number) => number) =>
  Array.from({ length: 201 }, (_, i) => ({ x: i * 3, column: i, top: 100 - height(i * 3), bottom: 100, dent: 0 }));

describe('the creases of lying snow', () => {
  it('start at the top of each hill, in order', () => {
    const crests = crestsOf(stretch((x) => 50 - 15 * Math.cos((2 * Math.PI * x) / 300)));
    expect(crests.map(({ x }) => Math.round(x / 10) * 10)).toEqual([150, 450]);
    expect(crests[1]!.windward).toBeCloseTo(150, -1);
    expect(crests.every(({ strength }) => strength === 1)).toBe(true);
  });

  it('are left out of level snow, of a slope and of ripples', () => {
    expect(crestsOf(stretch(() => 40))).toEqual([]);
    expect(crestsOf(stretch((x) => 10 + x / 10))).toEqual([]);
    expect(crestsOf(stretch((x) => 40 + Math.sin(x / 40)))).toEqual([]);
  });

  it('come in gradually as a hill grows, so that none pops up', () => {
    const strength = (rise: number) =>
      crestsOf(stretch((x) => 40 + rise * Math.exp(-(((x - 300) / 60) ** 2))))[0]?.strength ?? 0;
    expect(strength(2)).toBeLessThan(0.05);
    expect(strength(5)).toBeGreaterThan(strength(4));
    expect(strength(12)).toBe(1);
  });
});
