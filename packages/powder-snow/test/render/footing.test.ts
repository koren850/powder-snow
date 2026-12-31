import { afterEach, expect, it, vi } from 'vitest';
import type { Ball, Surface } from '../../src/model';
import { drawFooting } from '../../src/render/footing';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';
import { createField } from '../../src/snow/field';

afterEach(() => vi.unstubAllGlobals());

/** Whether a settled ball on snow that falls `slope` px per px, dug out by `pit` px under it, gets a mound over its foot. */
function hasMound(slope: number, pit = 0): boolean {
  vi.stubGlobal('Path2D', class { moveTo() {} bezierCurveTo() {} quadraticCurveTo() {} }); // prettier-ignore
  const field = createField(600, 0, 0);
  field.depth.forEach((_, column) => (field.depth[column] = 40 + slope * (300 - column * 3)));
  for (let column = 97; column <= 103; column++) field.depth[column]! -= pit;
  const ground: Surface = {
    id: 0,
    kind: 'ground',
    active: true,
    x: 0,
    y: 900,
    width: 600,
    height: 100,
    radius: 0,
    field,
  };
  // Touching the slope a little uphill of its middle, as it lies there.
  const y = 860 - 20 * Math.hypot(1, slope) * 0.98;
  const ball = { x: 300, y, radius: 20, flat: 0.08, level: 1 } as Ball;
  let filled = false;
  const context = new Proxy({}, { get: (_, name) => () => (filled ||= name === 'fill'), set: () => true });
  drawFooting(context as CanvasRenderingContext2D, ball, ground, themeFor(resolveSettings('claude-style'), true));
  return filled;
}

it('snow is drawn over the foot of a ball on level snow, but does not hang in the air beside one on a slope', () => {
  expect(hasMound(0)).toBe(true);
  expect(hasMound(0.05)).toBe(true);
  expect(hasMound(0.4)).toBe(false);
});

it('no snow hangs over a hole that was dug under a ball', () => {
  expect(hasMound(0, 1)).toBe(true);
  expect(hasMound(0, 12)).toBe(false);
});
