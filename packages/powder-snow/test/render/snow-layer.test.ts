import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heightOf } from '../../src/geometry';
import type { Surface } from '../../src/model';
import { between, createSnowPainter } from '../../src/render/snow-layer';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';
import { createField, markChanged, remember } from '../../src/snow/field';

const SETTINGS = resolveSettings('claude-style');
const FRAME = 1000 / 60;

/** A canvas context that records which calls were made and ignores what they draw. */
function fakeContext(calls: string[]): CanvasRenderingContext2D {
  const known: Record<string | symbol, unknown> = {
    getTransform: () => ({ a: 1, e: 0, f: 0 }),
    createPattern: () => ({ setTransform: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(4 * width * height) }),
  };
  return new Proxy(known, {
    get: (target, name) => target[name] ?? (() => calls.push(String(name))),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
}

let now = 0;
let paints = 0; // pictures painted: each one sets the size of its canvas once

beforeEach(() => {
  now = 0;
  paints = 0;
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal(
    'Path2D',
    class {
      constructor() {
        return new Proxy(this, { get: () => () => {} });
      }
    },
  );
  vi.stubGlobal('DOMMatrix', class {});
  vi.stubGlobal('document', {
    createElement: () => {
      const context = fakeContext([]);
      return {
        set width(value: number) {
          if (value > 256) paints++; // the dot, grain and light pictures are smaller than any snow here
        },
        height: 0,
        getContext: () => context,
      };
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

function box(id: number): Surface {
  const field = createField(600, 20);
  field.depth.fill(20);
  markChanged(field);
  return { id, x: 0, y: 100 * id, width: 600, height: 80, radius: 20, kind: 'surface', active: true, field };
}

/** Changes the snow by enough to be seen. */
function fall(surface: Surface, px = 1): void {
  const field = surface.field!;
  field.depth.forEach((depth, column) => (field.depth[column] = depth + px));
  markChanged(field);
}

/** Draws one frame and returns what was asked of the page's canvas. */
function frame(
  painter: ReturnType<typeof createSnowPainter>,
  context: { calls: string[]; canvas: CanvasRenderingContext2D },
  surfaces: Surface[],
  dark = true,
  alpha = 1,
): string[] {
  context.calls.length = 0;
  now += FRAME;
  painter.draw(context.canvas, surfaces, theme(dark), SETTINGS, alpha);
  return context.calls;
}

const themes = { dark: themeFor(SETTINGS, true), light: themeFor(SETTINGS, false) };
const theme = (dark: boolean) => (dark ? themes.dark : themes.light);

function page() {
  const calls: string[] = [];
  return { calls, canvas: fakeContext(calls) };
}

describe('the painter of lying snow', () => {
  it('copies the picture of snow that has not changed', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1)]];
    frame(painter, context, surfaces);
    const calls = frame(painter, context, surfaces);
    expect(calls).toContain('drawImage');
    expect(calls).not.toContain('fill');
    expect(paints).toBe(1);
    expect(painter.pending).toBe(false);
  });

  it('draws a new shape at once and paints it again a little later', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1)]];
    frame(painter, context, surfaces);
    fall(surfaces[0]!);
    expect(frame(painter, context, surfaces)).toContain('fill');
    expect(paints).toBe(1);
    expect(painter.pending).toBe(true);
    for (let i = 0; i < 4; i++) frame(painter, context, surfaces);
    expect(paints).toBe(2);
    expect(painter.pending).toBe(false);
  });

  it('paints only one sliding surface in a frame, each in its turn', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1), box(2), box(3)]];
    frame(painter, context, surfaces);
    expect(paints).toBe(3); // nothing to show yet, so all at once
    const after: number[] = [];
    for (let i = 0; i < 12; i++) {
      for (const surface of surfaces) fall(surface);
      frame(painter, context, surfaces);
      after.push(paints);
    }
    expect(after.every((count, i) => count - (after[i - 1] ?? 3) <= 1)).toBe(true);
    expect(paints).toBeGreaterThanOrEqual(3 + 6);
  });

  it('finishes all snow that has stopped in the same frame, so that an idle page stops drawing', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1), box(2), box(3)]];
    frame(painter, context, surfaces);
    now += 1000;
    for (const surface of surfaces) {
      fall(surface);
      surface.field!.awake = false;
    }
    frame(painter, context, surfaces);
    expect(paints).toBe(6);
    expect(painter.pending).toBe(false);
  });

  it('draws growth too small to be seen in the grain over the old picture, and does not wait to paint it', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1)]];
    frame(painter, context, surfaces);
    for (let i = 0; i < 60; i++) {
      fall(surfaces[0]!, 0.003);
      expect(frame(painter, context, surfaces)).toContain('fill');
    }
    expect(paints).toBe(1);
    surfaces[0]!.field!.awake = false;
    frame(painter, context, surfaces);
    expect(painter.pending).toBe(false);
    for (let i = 0; i < 60; i++) {
      fall(surfaces[0]!, 0.003);
      frame(painter, context, surfaces);
    }
    expect(paints).toBe(2);
  });

  it('draws the edge of snow on a light page in every frame, so that it never blinks', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1)]];
    const strokes = () => frame(painter, context, surfaces, false).filter((call) => call === 'stroke').length;
    expect(strokes()).toBe(1);
    expect(strokes()).toBe(1);
    fall(surfaces[0]!, 0.1);
    expect(strokes()).toBe(1);
    fall(surfaces[0]!, 5);
    for (let i = 0; i < 8; i++) expect(strokes()).toBe(1);
    expect(frame(painter, context, surfaces)).not.toContain('stroke'); // a dark page has no such edge
  });

  it('draws moving snow between its last two steps', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1)]];
    remember(surfaces[0]!.field!);
    frame(painter, context, surfaces);
    fall(surfaces[0]!);
    // At the earlier step it is where the picture has it, on the way to the later one it is not.
    expect(frame(painter, context, surfaces, true, 0)).not.toContain('fill');
    expect(painter.pending).toBe(true);
    expect(frame(painter, context, surfaces, true, 0.5)).toContain('fill');
  });

  it('lights slowly changing snow in its picture only, and fast moving snow as it is drawn', () => {
    const [painter, context, surfaces] = [createSnowPainter(), page(), [box(1)]];
    const field = surfaces[0]!.field!;
    field.depth.forEach((_, i) => (field.depth[i] = 20 + Math.max(0, 40 - Math.abs(i - 100)))); // a heap to light
    markChanged(field);
    // The light is the only picture drawn with more than a position and a size.
    const lit = () => drawn.filter((argumentCount) => argumentCount === 9).length;
    const drawn: number[] = [];
    const real = context.canvas;
    context.canvas = new Proxy(real, {
      get: (target, name) =>
        name === 'drawImage' ? (...given: unknown[]) => drawn.push(given.length) : Reflect.get(target, name),
    });
    frame(painter, context, surfaces);
    const change = (px: number) => {
      field.depth[100] = field.depth[100]! + px;
      markChanged(field);
    };
    /** Changes the snow in every frame and returns how often the light was drawn on the page itself. */
    const run = (px: number) => {
      drawn.length = 0;
      for (let i = 0; i < 12; i++) {
        change(px);
        frame(painter, context, surfaces);
      }
      return lit();
    };
    expect(run(0.1)).toBe(0);
    expect(run(4)).toBeGreaterThan(6);
    field.awake = false;
    for (let i = 0; i < 8; i++) frame(painter, context, surfaces);
    drawn.length = 0;
    frame(painter, context, surfaces);
    expect(lit()).toBe(0);
    expect(painter.pending).toBe(false);
  });
});

it('puts its picture on whole pixels of the screen, wherever the element is', () => {
  const [painter, context] = [createSnowPainter(), page()];
  const at: number[] = [];
  const real = context.canvas;
  const canvas = new Proxy(real, {
    get(target, name) {
      if (name === 'getTransform') return () => ({ a: 2, e: 0.5, f: 0.25 });
      if (name !== 'drawImage') return Reflect.get(target, name);
      return (_: unknown, x: number, y: number) => at.push(x * 2, y * 2);
    },
  });
  const surface = { ...box(1), x: 10.3, y: 100.7 };
  frame(painter, { ...context, canvas }, [surface]);
  const [x, y] = at as [number, number];
  const offGrid = (value: number) => Math.abs(value - Math.round(value));
  expect(offGrid(x + 2 * 10.3 + 0.5) < 1e-6 || offGrid(x + 0.5) < 1e-6).toBe(true);
  expect(offGrid(y + 2 * 100.7 + 0.25) < 1e-6 || offGrid(y + 0.25) < 1e-6).toBe(true);
});

it('draws snow that has just run over a ball on its way from the foot of the ball to its top', () => {
  const field = createField(600, 20);
  field.depth.fill(10);
  markChanged(field);
  remember(field);
  field.ceiling[100] = 10;
  field.roof[100] = 58;
  field.depth[100] = 11;
  markChanged(field);
  expect(heightOf(field, 100)).toBe(59);
  expect(heightOf(between(field, 0.5), 100)).toBeCloseTo((10 + 59) / 2);
});
