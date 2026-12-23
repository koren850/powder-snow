import { describe, expect, it } from 'vitest';
import { crumbSize, drawnAt } from '../../src/render/particles-layer';
import { STEP } from '../../src/model';

describe('particles', () => {
  it('are drawn between their last two steps', () => {
    expect(drawnAt(100, 60, 1)).toBe(100);
    expect(drawnAt(100, 60, 0)).toBeCloseTo(100 - 60 * STEP);
  });

  it('show crumbs by the snow they carry, within limits', () => {
    expect(crumbSize(0.01)).toBe(1.2);
    expect(crumbSize(12)).toBeCloseTo(3.9, 1);
    expect(crumbSize(10_000)).toBe(5);
  });
});
