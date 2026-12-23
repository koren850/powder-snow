import { describe, expect, it } from 'vitest';
import type { Settings, Surface } from '../../src/model';
import { grow } from '../../src/snow/grow';
import { slide } from '../../src/snow/settle';
import { area, box, collector, depthAt, ground, settings, withCapacity } from './surfaces';

/** Grows in half-second calls, as the world does, from age `from` to `to`. Returns the area created. */
function snowFor(surface: Surface, from: number, to: number, changes?: Partial<Settings>): number {
  let created = 0;
  for (let age = from + 0.5; age <= to; age += 0.5) created += grow(surface, 0.5, age, settings(changes));
  return created;
}

function flatCap(surface: Surface, cap: number): Surface {
  surface.field!.cap.fill(cap);
  return surface;
}

describe('snow gathering on an element', () => {
  it.each([
    [14, 0],
    [27, 5],
    [48, 12],
    [91, 23],
    [391, 51],
    [1291, 68],
  ])('is as deep after %d s as the contract says (%d px)', (seconds, expected) => {
    const surface = flatCap(box(), 85);
    snowFor(surface, 0, seconds);
    expect(Math.round(depthAt(surface, 648))).toBe(expected);
  });

  it('is nearly bare at the rounded ends after a minute and a half', () => {
    const surface = withCapacity(box());
    snowFor(surface, 0, 91);
    expect(depthAt(surface, 326)).toBeLessThanOrEqual(6);
    expect(depthAt(surface, 648)).toBeGreaterThan(18);
    expect(depthAt(surface, 648)).toBeLessThan(28);
  });

  it('does not slide or spill by itself, however long it snows', () => {
    const surface = withCapacity(box());
    const { spill, total } = collector();
    snowFor(surface, 0, 3600);
    const before = area(surface);
    for (let call = 0; call < 60; call++) slide(surface, settings(), spill);
    expect(total()).toBe(0);
    expect(area(surface)).toBeCloseTo(before, 6);
    expect(surface.field!.awake).toBe(false);
  });

  it('fills dug snow faster than it adds to deep snow', () => {
    const surface = flatCap(box(), 85);
    snowFor(surface, 0, 300);
    const column = 100;
    surface.field!.depth[column] = 0;
    const beside = surface.field!.depth[column + 1]!;
    snowFor(surface, 300, 360);
    expect(surface.field!.depth[column]).toBeGreaterThan(10);
    expect(surface.field!.depth[column + 1]! - beside).toBeLessThan(4);
  });

  it('gives the same depth in one long step as in many short ones', () => {
    const stepped = flatCap(box(), 85);
    const jumped = flatCap(box(), 85);
    snowFor(stepped, 0, 600);
    grow(jumped, 600, 600, settings());
    expect(depthAt(jumped, 648)).toBeCloseTo(depthAt(stepped, 648), 6);
  });

  it('reports exactly the area it created, and none above a ceiling', () => {
    const surface = flatCap(box(), 85);
    surface.field!.ceiling.fill(3);
    const created = snowFor(surface, 0, 300);
    expect(created).toBeCloseTo(area(surface), 6);
    expect(Math.max(...surface.field!.depth)).toBe(3);
  });

  it('snows three times as hard in a full storm', () => {
    const calm = flatCap(box(), 85);
    const storm = flatCap(box(), 85);
    grow(calm, 3, 100, settings());
    grow(storm, 1, 100, settings({ storm: 1 }));
    expect(depthAt(storm, 648)).toBeCloseTo(depthAt(calm, 648), 6);
  });
});

describe('snow gathering on the ground', () => {
  it('has not started after seven minutes', () => {
    const surface = flatCap(ground(), 190);
    expect(snowFor(surface, 0, 420)).toBe(0);
  });

  it.each([
    [5, 19],
    [15, 90],
    [25, 150],
    [35, 190],
  ])('is %d minutes after starting about %d px deep', (minutes, expected) => {
    const surface = flatCap(ground(), 190);
    snowFor(surface, 0, 420 + minutes * 60);
    expect(Math.abs(depthAt(surface, 650) - expected)).toBeLessThan(3);
  });
});
