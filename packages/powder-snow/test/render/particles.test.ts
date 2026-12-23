import { describe, expect, it } from 'vitest';
import { crumbSize, drawnAt, traceCrumb } from '../../src/render/particles-layer';
import { STEP } from '../../src/model';

describe('particles', () => {
  it('are drawn between their last two steps', () => {
    expect(drawnAt(100, 60, 1)).toBe(100);
    expect(drawnAt(100, 60, 0)).toBeCloseTo(100 - 60 * STEP);
  });

  it('draw every crumb as an irregular outline, never as a square block', () => {
    for (let area = 0.5; area < 30; area += 0.37) {
      const corners: number[] = [];
      const note = (x: number, y: number) => void corners.push(Math.hypot(x, y));
      // No `rect` here: a crumb drawn with it would throw.
      const context = { moveTo: note, lineTo: note, closePath() {} } as unknown as CanvasRenderingContext2D;
      traceCrumb(context, 0, 0, area);
      expect(corners.length).toBeGreaterThanOrEqual(5);
      expect(new Set(corners.map((reach) => reach.toFixed(3))).size).toBeGreaterThan(1);
    }
  });

  it('show crumbs by the snow they carry, within limits', () => {
    expect(crumbSize(0.01)).toBe(1.2);
    expect(crumbSize(12)).toBeCloseTo(3.9, 1);
    expect(crumbSize(10_000)).toBe(5);
  });
});
