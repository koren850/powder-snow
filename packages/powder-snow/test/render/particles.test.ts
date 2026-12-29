import { afterEach, describe, expect, it, vi } from 'vitest';
import { GRAIN, STEP, type Grains } from '../../src/model';
import { emitGrain } from '../../src/physics/air/grain-store';
import { createFlakes } from '../../src/physics/air/flakes';
import { createGrains } from '../../src/physics/air/grains';
import { drawnAt } from '../../src/render/flakes-layer';
import { crumbSize, traceCrumb } from '../../src/render/grains-layer';
import { createParticlePainter } from '../../src/render/particles-layer';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';

/** Every number that drawing one grain at `y` gives to the canvas, seen from there. */
function outlineOf(y: number, kind: number, area: number): number[] {
  const seen: number[] = [];
  const note = (...values: number[]) => void seen.push(...values.map((value, i) => (i % 2 === 0 ? value : value - y)));
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get: (_, name) => (name === 'moveTo' || name === 'lineTo' || name === 'quadraticCurveTo' ? note : () => {}),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  const grains = createGrains(1);
  emitGrain(grains, 320, y, 1, 0, area, kind);
  const settings = resolveSettings('claude-style', { theme: 'dark' });
  createParticlePainter().draw(context, createFlakes(1), grains, themeFor(settings, true), settings, 1);
  return seen;
}

describe('particles', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['a patch that slides', GRAIN.patch, 300],
    ['a crumb that falls', GRAIN.fine, 8],
    ['a large crumb that falls', GRAIN.fine, 30],
  ])('keep their shape on the way: %s', (_, kind, area) => {
    const first = outlineOf(200, kind, area);
    expect(first.length).toBeGreaterThan(0);
    for (const y of [200.3, 207.9, 251.41]) {
      outlineOf(y, kind, area).forEach((value, i) => expect(value).toBeCloseTo(first[i]!, 3));
    }
  });

  it('show the grain of the snow on a large lump, and not on a small one', () => {
    const grain = { setTransform: () => {} } as unknown as CanvasPattern;
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
    vi.stubGlobal('DOMMatrix', class {});
    const fills: unknown[] = [];
    let style: unknown;
    const pen = new Proxy({} as Record<string | symbol, unknown>, {
      get: (_, name) => {
        if (name === 'createPattern') return () => grain;
        if (name === 'fill') return () => void fills.push(style);
        return () => ({ addColorStop: () => {}, data: new Uint8ClampedArray(4) });
      },
      set: (_, name, value) => {
        if (name === 'fillStyle') style = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    const settings = resolveSettings('claude-style');
    const isGrained = (area: number) => {
      fills.length = 0;
      const grains = createGrains(1);
      emitGrain(grains, 320, 200, 0, 0, area, GRAIN.lump);
      createParticlePainter().drawLumps(pen, grains, themeFor(settings, true), 1);
      return fills.includes(grain);
    };
    expect(isGrained(300)).toBe(true);
    expect(isGrained(60)).toBe(false);
  });

  it('are drawn between their last two steps', () => {
    expect(drawnAt(100, 60, 1)).toBe(100);
    expect(drawnAt(100, 60, 0)).toBeCloseTo(100 - 60 * STEP);
  });

  it('leave out flakes that are behind an element', () => {
    const flakes = createFlakes(2);
    flakes.count = 2;
    flakes.size.fill(1);
    flakes.fullSize.fill(1);
    flakes.x.set([10, 20]);
    flakes.hidden[0] = 1;
    const drawn: number[] = [];
    vi.stubGlobal(
      'Path2D',
      class {
        moveTo = (x: number) => void drawn.push(x);
        lineTo = () => {};
      },
    );
    const context = new Proxy({}, { get: () => () => {}, set: () => true }) as unknown as CanvasRenderingContext2D;
    const settings = resolveSettings('claude-style');
    createParticlePainter().draw(context, flakes, { count: 0 } as Grains, themeFor(settings, true), settings, 1);
    expect(drawn).toEqual([20]);
  });

  it('are dots in calm air, and short streaks along their way in a gale', () => {
    const flakes = createFlakes(2);
    flakes.count = 2;
    flakes.size.fill(1.5);
    flakes.fullSize.fill(1.5);
    flakes.vx.set([8, 300]);
    flakes.vy.set([30, 60]);
    const from: number[][] = [];
    const to: number[][] = [];
    vi.stubGlobal(
      'Path2D',
      class {
        moveTo = (...point: number[]) => void from.push(point);
        lineTo = (...point: number[]) => void to.push(point);
      },
    );
    const context = new Proxy({}, { get: () => () => {}, set: () => true }) as unknown as CanvasRenderingContext2D;
    const settings = resolveSettings('claude-style');
    createParticlePainter().draw(context, flakes, { count: 0 } as Grains, themeFor(settings, true), settings, 1);
    const [dot, streak] = to.map((point, i) => point.map((value, axis) => value - from[i]![axis]!));
    expect(Math.hypot(...dot!)).toBeLessThan(0.02);
    expect(Math.hypot(...streak!)).toBeGreaterThan(1.5);
    expect(streak![1]! / streak![0]!).toBeCloseTo(60 / 300, 5);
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
