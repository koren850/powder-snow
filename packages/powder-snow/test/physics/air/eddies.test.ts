import { describe, expect, it } from 'vitest';
import { createRandom } from '../../../src/math';
import { createEddies, sampleEddies } from '../../../src/physics/air/eddies';
import { solid, windWith } from './scene';

const tile = createEddies(createRandom(1));

/** How much more air leaves a small square round (x, y) than enters it, per px. */
function outflow(air: (x: number, y: number) => { x: number; y: number }, x: number, y: number, size: number): number {
  let sum = 0;
  for (let step = 0; step < 32; step++) {
    const along = (step / 32 - 0.5) * size;
    sum += air(x + size / 2, y + along).x - air(x - size / 2, y + along).x;
    sum += air(x + along, y + size / 2).y - air(x + along, y - size / 2).y;
  }
  return sum / 32 / size;
}

describe('eddies', () => {
  const air = (x: number, y: number) => {
    const out = { x: 0, y: 0 };
    sampleEddies(tile, x / 500, y / 500, out);
    return out;
  };

  it('neither gather nor spread anything', () => {
    for (let i = 0; i < 100; i++) expect(Math.abs(outflow(air, i * 13.7, i * 7.3, 60))).toBeLessThan(0.0005);
  });

  it('move both ways, never faster than 1 sideways, and repeat from tile to tile', () => {
    const samples = Array.from({ length: 2000 }, (_, i) => air(i * 7.7, i * 3.1));
    expect(Math.max(...samples.map(({ x }) => Math.abs(x)))).toBeLessThanOrEqual(1);
    for (const key of ['x', 'y'] as const) {
      expect(Math.min(...samples.map((sample) => sample[key]))).toBeLessThan(-0.4);
      expect(Math.max(...samples.map((sample) => sample[key]))).toBeGreaterThan(0.4);
    }
    expect(air(-500 + 123, 1000 + 45).x).toBeCloseTo(air(123, 45).x, 5);
  });
});

describe('the air a flake feels', () => {
  const at = (wind: ReturnType<typeof windWith>, x: number, y: number) => {
    const out = { x: 0, y: 0 };
    wind.velocityAt(x, y, out);
    return out;
  };

  it('stirs a little with no wind, less than a flake falls, and only where it is told to', () => {
    const wind = windWith({});
    const speeds = Array.from({ length: 200 }, (_, i) => at(wind, i * 37, i * 23));
    const fastest = Math.max(...speeds.map(({ x, y }) => Math.hypot(x, y)));
    expect(fastest).toBeGreaterThan(3);
    expect(fastest).toBeLessThan(9);
    // Heavy things do not feel it.
    for (let x = 0; x < 1300; x += 50) expect(wind.speedAt(x, 500)).toBe(0);
    const steady = at(windWith({ gustiness: 0 }), 500, 100);
    expect(Math.hypot(steady.x, steady.y)).toBe(0);
  });

  it('does not blow into an element', () => {
    const wind = windWith({ wind: 100, gustiness: 0 }, [solid(400, 300, 200, 100)]);
    expect(Math.abs(at(wind, 399.9, 330).x)).toBeLessThan(1);
    expect(Math.abs(at(wind, 500, 299.9).y)).toBeLessThan(1);
    // Over the top it is faster than the open wind, and above it rises on the way up to it.
    expect(at(wind, 500, 290).x).toBeGreaterThan(105);
    expect(at(wind, 390, 310).y).toBeLessThan(-10);
    expect(at(wind, 500, 100).x).toBe(100);
    expect(Math.abs(at(wind, 500, 100).y)).toBe(0);
  });

  it('is still inside an element, so that no flake can hang there', () => {
    const wind = windWith({ wind: 150 }, [solid(400, 300, 600, 100)]);
    for (let x = 420; x < 990; x += 30) {
      for (let y = 310; y < 400; y += 15) {
        expect(Math.hypot(at(wind, x, y).x, at(wind, x, y).y)).toBe(0);
      }
    }
  });

  it('swirls behind a swipe in any direction, forward in the middle and back at the sides', () => {
    const wind = windWith({ gustiness: 0 });
    wind.stir(500, 500, 0, -2000);
    expect(at(wind, 500, 500).y).toBeLessThan(-50);
    expect(at(wind, 540, 500).y).toBeGreaterThan(5);
    expect(at(wind, 700, 500)).toEqual({ x: 0, y: 0 });
  });
});
