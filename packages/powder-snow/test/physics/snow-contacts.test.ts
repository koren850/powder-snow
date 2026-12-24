import { describe, expect, it } from 'vitest';
import { CELL, type Ball } from '../../src/model';
import { findSnowPoints, type SnowPoint } from '../../src/physics/snow-contacts';
import { ground } from '../snow/surfaces';

describe('a ball on snow beside a wall of snow', () => {
  it.each([0, 0.01])('still stands on the floor under it, which leans %f px a column', (lean) => {
    const surface = ground();
    const field = surface.field!;
    // Flat snow, then a wall of pressed snow just within reach on the right.
    field.depth.forEach((_, column) => (field.depth[column] = column < 206 ? 20 + lean * (column - 200) : 110));
    field.firm.set(field.depth);
    const x = field.start + 200.5 * CELL;
    const radius = 18;
    const ball = { x, y: 900 - 20 - radius, radius, flat: 0 } as Ball;

    const points: SnowPoint[] = [];
    findSnowPoints(ball, surface, 2, (point) => points.push(point));

    expect(points.some((point) => point.normalY < -0.9 && Math.abs(point.gap) < 0.1)).toBe(true);
    expect(points.some((point) => point.normalX < -0.9)).toBe(true);
  });
});
