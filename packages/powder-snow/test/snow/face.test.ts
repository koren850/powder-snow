import { describe, expect, it } from 'vitest';
import { CELL, STEP } from '../../src/model';
import { resolveSettings } from '../../src/settings/resolve';
import { ownHeights } from '../../src/snow/field';
import { World } from '../../src/world';

const BOX = { id: 1, x: 312, y: 420, width: 656, height: 103, radius: 20, kind: 'surface', active: true } as const;

/** Looks at the snow field after each step of an even push along a box, once the heap has formed. */
function push<T>(speed: number, look: (depth: Float64Array, pointerColumn: number, pointerAt: number) => T): T[] {
  const settings = resolveSettings('claude-style', { amount: 0, growth: 0, pickup: 0, startDepth: 24, spray: 0 });
  const world = new World(settings, 1);
  world.view = { x: 0, y: 0, width: 1280, height: 900 };
  world.resize(1280, 900, true);
  world.setSurfaces([{ ...BOX }]);
  const field = world.scene.surfaces.find((surface) => surface.id === BOX.id)!.field!;
  const seen: T[] = [];
  for (let x = 360, step = 0; x < 700; x += speed * STEP, step++) {
    world.hand.move({ x, y: BOX.y - 6, time: world.age, kind: 'mouse' });
    world.step();
    if (step < 30) continue;
    const at = x - BOX.x - field.start;
    seen.push(look(ownHeights(field), Math.floor(at / CELL), at));
  }
  return seen;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('the heap a hand pushes', () => {
  it.each([8, 14, 18])('has a face that moves evenly, not steep and flat in turns, at %i px of depth', (height) => {
    const ahead = push(250, (depth, pointerColumn, pointerAt) => {
      let column = pointerColumn - 4;
      while (depth[column]! < height) column++;
      const before = depth[column - 1]!;
      const share = (height - before) / (depth[column]! - before);
      return (column - 0.5 + share) * CELL - pointerAt;
    });
    const changes = ahead.slice(1).map((distance, i) => Math.abs(distance - ahead[i]!));
    // Sliding all on every second step gave 5.3, 2.4 and 1.4 px a step; now 1.2 to 1.3, as a pushed heap is loose.
    expect(mean(changes)).toBeLessThan(1.35);
  });

  it.each([100, 250, 600])('has a top that does not flicker, pushed at %i px/s', (speed) => {
    const tops = push(speed, (depth, pointerColumn) =>
      Math.max(...depth.subarray(pointerColumn - 4, pointerColumn + 16)),
    );
    // How far each height is from the line between the ones before and after it.
    const jumps = tops.slice(2).map((top, i) => Math.abs(top - 2 * tops[i + 1]! + tops[i]!));
    // One pass a step, in alternating directions, gave 3, 9 and 8 px.
    expect(mean(jumps)).toBeLessThan(1.5);
  });
});
