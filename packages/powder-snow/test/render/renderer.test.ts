import { expect, it } from 'vitest';
import type { Surface } from '../../src/model';
import { shows } from '../../src/render/renderer';
import { createField } from '../../src/snow/field';

const VIEW = { x: 0, y: 1000, width: 600, height: 400 };

function box(y: number, depth: number, active = true): Surface {
  const field = createField(300, 10);
  field.depth.fill(depth);
  return { id: 1, x: 100, y, width: 300, height: 60, radius: 10, kind: 'surface', active, field };
}

it('draws only the surfaces whose snow can be in view', () => {
  expect(shows(box(1200, 20), VIEW)).toBe(true);
  expect(shows(box(1200, 20, false), VIEW)).toBe(false);
  expect(shows(box(900, 20), VIEW)).toBe(false);
  expect(shows(box(1500, 20), VIEW)).toBe(false);
  // Its top edge is out of view, but its snow reaches into it.
  expect(shows(box(995, 20), VIEW)).toBe(true);
  expect(shows(box(1500, 150), VIEW)).toBe(true);
  // Off to the side, and too far down for any snow to reach up into it.
  expect(shows(box(1200, 20), { ...VIEW, x: 500 })).toBe(false);
  expect(shows(box(1200, 20), { ...VIEW, x: -700 })).toBe(false);
  expect(shows(box(2100, 150), VIEW)).toBe(false);
});
