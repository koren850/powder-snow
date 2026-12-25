import { describe, expect, it } from 'vitest';
import { applyStartDepth } from '../../src/snow/capacity';
import type { Surface } from '../../src/model';
import { area, box, depthAt, ground, settings, withCapacity } from './surfaces';

const capAt = (surface: Surface, x: number) => surface.field!.cap[Math.floor((x - surface.x + 6) / 3)]!;
/** The same, above the top of the element: over a rounded corner the snow first fills the corner. */
const heightAt = (surface: Surface, x: number) =>
  capAt(surface, x) - surface.field!.base[Math.floor((x - surface.x + 6) / 3)]!;

describe('how deep the snow can get on an element', () => {
  it('is near 85 px along the box, with low swells, and near nothing at the ends', () => {
    const surface = withCapacity(box());
    // Nearer the ends the pile is held down by how steeply it can rise from them.
    for (let x = 470; x <= 830; x += 30) {
      expect(capAt(surface, x)).toBeGreaterThan(85 * 0.8);
      expect(capAt(surface, x)).toBeLessThan(85 * 1.2);
    }
    expect(heightAt(surface, 315)).toBeLessThan(2);
    expect(heightAt(surface, 981)).toBeLessThan(2);
    expect(heightAt(surface, 320)).toBeLessThan(8);
  });

  it('is nothing on an element that is hidden and has no width', () => {
    const surface = withCapacity(box({ width: 0, height: 0, radius: 0, active: false }), { cling: 1 });
    expect(surface.field!.cap.every((cap) => cap === 0)).toBe(true);
    expect(applyStartDepth(surface, settings({ startDepth: 10 }))).toBe(0);
  });

  it('is the same after an element above has come and gone as if it had never been there', () => {
    for (const cling of [0, 1]) {
      const surface = withCapacity(box(), { cling });
      const untouched = [...surface.field!.cap];
      const above = box({ id: 2, x: 500, y: 250, width: 200, height: 100 });
      withCapacity(surface, { cling }, [above]);
      expect([...surface.field!.cap]).not.toEqual(untouched);
      above.y = 270; // closer
      const closer = [...withCapacity(surface, { cling }, [above]).field!.cap];
      expect(closer).toEqual([...withCapacity(box(), { cling }, [above]).field!.cap]);
      above.active = false;
      expect([...withCapacity(surface, { cling }, [above]).field!.cap]).toEqual(untouched);
    }
  });

  it('never asks for a step steeper than snow can stand', () => {
    for (const steepness of [0.4, 1, 2.2]) {
      const { cap, base } = withCapacity(box(), { steepness }).field!;
      for (let column = 1; column < cap.length; column++) {
        // Over a rounded corner the snow may thin out by as much as the corner falls.
        const corner = Math.abs(base[column]! - base[column - 1]!);
        expect(Math.abs(cap[column]! - cap[column - 1]!)).toBeLessThan(2.7 * steepness + corner);
      }
    }
  });

  it('is zero under another element and no more than the room above', () => {
    const covering = box({ id: 2, x: 500, y: 300, width: 100, height: 100 });
    const close = box({ id: 3, x: 700, y: 280, width: 100, height: 100 });
    const surface = withCapacity(box(), {}, [covering, close]);
    expect(capAt(surface, 550)).toBe(0);
    expect(capAt(surface, 750)).toBeLessThanOrEqual(20);
    expect(capAt(surface, 750)).toBeGreaterThan(10);
    // Between the two it rises gently, so that neither edge shows as a step in the snow.
    expect(capAt(surface, 650)).toBeGreaterThan(capAt(surface, 750) + 3);
  });

  it('ignores an element that is hidden', () => {
    const hidden = box({ id: 2, x: 500, y: 300, width: 100, height: 100, active: false });
    expect(capAt(withCapacity(box(), {}, [hidden]), 550)).toBeGreaterThan(60);
  });
});

describe('how deep the snow can get on the ground', () => {
  it('is high at the edges and low in the middle', () => {
    const surface = withCapacity(ground());
    expect(capAt(surface, 30)).toBeGreaterThan(capAt(surface, 650) + 50);
    expect(capAt(surface, 1270)).toBeGreaterThan(capAt(surface, 650) + 50);
  });

  it('stays under 35 % of the page height', () => {
    const surface = withCapacity(ground(), { groundDepth: 2.5 });
    expect(Math.max(...surface.field!.cap)).toBeLessThanOrEqual(0.35 * 900);
  });
});

describe('snow already there on arrival', () => {
  it('lays the start depth, never above the natural maximum, and reports it', () => {
    const surface = withCapacity(box());
    const created = applyStartDepth(surface, settings({ startDepth: 12 }));
    expect(depthAt(surface, 648)).toBe(12);
    expect(depthAt(surface, 315)).toBeLessThan(2);
    expect(created).toBeCloseTo(area(surface), 8);
    expect(applyStartDepth(surface, settings({ startDepth: 12 }))).toBe(0);
  });
});
