import { describe, expect, it } from 'vitest';
import { clamp, createRandom, noise, smoothstep } from '../src/math';

const take = (count: number, next: () => number) => Array.from({ length: count }, next);

describe('clamp and smoothstep', () => {
  it('holds a value inside its bounds', () => {
    expect([clamp(-1, 0, 5), clamp(3, 0, 5), clamp(9, 0, 5)]).toEqual([0, 3, 5]);
  });

  it('eases from 0 to 1', () => {
    expect([smoothstep(10, 20, 5), smoothstep(10, 20, 15), smoothstep(10, 20, 30)]).toEqual([0, 0.5, 1]);
    expect(smoothstep(10, 20, 11)).toBeLessThan(0.1);
  });
});

describe('createRandom', () => {
  it('gives the same numbers for the same seed and others for another', () => {
    expect(take(20, createRandom(7))).toEqual(take(20, createRandom(7)));
    expect(take(20, createRandom(7))).not.toEqual(take(20, createRandom(8)));
  });

  it('spreads evenly over 0 to 1', () => {
    const numbers = take(10_000, createRandom(1));
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThan(1);
    expect(numbers.reduce((sum, n) => sum + n, 0) / numbers.length).toBeCloseTo(0.5, 1);
  });
});

describe('noise', () => {
  const points = Array.from({ length: 4000 }, (_, index) => (index - 2000) * 0.05);

  it('repeats for a seed and differs between seeds', () => {
    expect(points.map((x) => noise(3, x))).toEqual(points.map((x) => noise(3, x)));
    expect(points.map((x) => noise(3, x))).not.toEqual(points.map((x) => noise(4, x)));
  });

  it('stays in -1 to 1 and uses that range', () => {
    const values = points.map((x) => noise(1, x));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(1.5);
  });

  it('has no jumps, also across whole numbers', () => {
    for (const x of points) expect(Math.abs(noise(1, x + 0.001) - noise(1, x))).toBeLessThan(0.005);
  });
});
