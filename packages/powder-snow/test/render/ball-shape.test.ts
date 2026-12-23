import { describe, expect, it } from 'vitest';
import type { Ball } from '../../src/model';
import { flatLine, outlineScale } from '../../src/render/ball-shape';

const ball = (flat: number) => ({ flat }) as unknown as Ball;

describe('the shape of a ball', () => {
  it('is slightly irregular, never more than 5 % from round', () => {
    for (const seed of [0, 0.3, 1.7, 42]) {
      const reaches = Array.from({ length: 90 }, (_, step) => outlineScale(seed, (step / 90) * 2 * Math.PI));
      expect(Math.min(...reaches)).toBeGreaterThan(0.95);
      expect(Math.max(...reaches)).toBeLessThan(1.05);
      expect(Math.max(...reaches) - Math.min(...reaches)).toBeGreaterThan(0.02);
    }
  });

  it('is cut off where the physics says it has settled, and round otherwise', () => {
    expect(flatLine(ball(0.08))).toBeCloseTo(0.92);
    expect(flatLine(ball(0.14))).toBeCloseTo(0.86);
    // Beyond the irregular outline, so nothing is cut.
    expect(flatLine(ball(0))).toBeGreaterThan(1.05);
    expect(flatLine({} as Ball)).toBeGreaterThan(1.05);
  });
});
