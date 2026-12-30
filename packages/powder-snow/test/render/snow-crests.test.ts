import { describe, expect, it } from 'vitest';
import { crestsOf, easeCrests, type Crest } from '../../src/render/snow-crests';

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

  it('stay when a broad hill splits in two', () => {
    // A hill 20 px high with a hollow of `dip` px in its top.
    const split = (dip: number) =>
      crestsOf(
        stretch((x) => 40 + 20 * Math.exp(-(((x - 300) / 160) ** 4)) - dip * Math.exp(-(((x - 320) / 40) ** 2))),
      );
    for (const dip of [0, 1, 2, 3, 4, 6]) expect(Math.max(...split(dip).map(({ strength }) => strength))).toBe(1);
  });

  it('fade out and in when they change at once, and settle', () => {
    const crest = (x: number): Crest => ({ x, top: 60, depth: 40, windward: 90, strength: 1 });
    const wanted = [crest(400)];
    let shown = [crest(201)];
    let last = 1;
    for (let i = 0; i < 40; i++) {
      shown = easeCrests(shown, wanted, [stretch(() => 40)], 100);
      const left = shown.find(({ x }) => x === 201)?.strength ?? 0;
      expect(left).toBeLessThanOrEqual(last);
      expect(last - left).toBeLessThan(0.2);
      last = left;
    }
    expect(shown).toEqual(wanted);
  });

  it('move along with their hill without fading', () => {
    const crest = (x: number): Crest => ({ x, top: 60, depth: 40, windward: 90, strength: 1 });
    expect(easeCrests([crest(200)], [crest(203)], [], 100)).toEqual([crest(203)]);
  });

  it('stay on the snow while they fade, however much has fallen since', () => {
    const old: Crest = { x: 201, top: 60, depth: 40, windward: 90, strength: 1 };
    const [left] = easeCrests([old], [], [stretch(() => 65)], 100);
    expect(left).toMatchObject({ x: 201, top: 35, depth: 65 });
    expect(easeCrests([old], [], [], 100)).toEqual([]); // the snow is gone
  });
});
