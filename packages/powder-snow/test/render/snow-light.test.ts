import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Ball, Surface } from '../../src/model';
import { createContactShadows, gapBelow } from '../../src/render/ball-contact';
import { createSnowLight, lightOf } from '../../src/render/snow-light';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';
import { createField } from '../../src/snow/field';

/** A stretch of snow whose height in px follows `height`, a column every 3 px. */
const stretch = (height: (x: number) => number) =>
  Array.from({ length: 101 }, (_, i) => ({ x: i * 3, column: i, top: 100 - height(i * 3), bottom: 100, dent: 0 }));
const heap = stretch((x) => 90 - Math.abs(x - 150) * 0.6);
const hollow = stretch((x) => 40 - Math.max(0, 30 - Math.abs(x - 150)));

describe('the light on lying snow', () => {
  it('leaves level snow and both ends of it as they are', () => {
    const { surface, deep } = lightOf(stretch(() => 20));
    expect([...surface, ...deep].every((light) => Math.abs(light) < 1e-6)).toBe(true);
  });

  it('lightens the flank facing the upper left and shades the other', () => {
    const { surface } = lightOf(heap);
    expect(surface[25]).toBeGreaterThan(0.2);
    expect(surface[75]).toBeLessThan(-0.1);
    expect(surface[75]).toBeGreaterThanOrEqual(-0.4);
  });

  it('shows the steep face of pushed snow that looks into the light as lit', () => {
    // As steep as the front of a bow wave: two px up for one along.
    expect(lightOf(stretch((x) => Math.max(0, Math.min(60, (x - 120) * 2)))).surface[50]).toBeGreaterThan(0.5);
  });

  it('leaves no dark streak deep under a narrow slot', () => {
    const { deep } = lightOf(stretch((x) => (Math.abs(x - 150) < 5 ? 10 : 40)));
    expect(Math.min(...deep)).toBeGreaterThan(-0.1);
  });

  it('darkens the floor of a hollow', () => {
    expect(lightOf(hollow).surface[50]).toBeLessThan(-0.05);
  });

  it('is softer deep down than at the surface', () => {
    const { surface, deep } = lightOf(heap);
    expect(Math.abs(deep[47]!)).toBeLessThan(Math.abs(surface[47]!));
  });
});

describe('laying the light on the snow', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is at full strength, however faintly the caller was painting', () => {
    const map = {
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(4 * width * height) }),
      putImageData: () => {},
      fillRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    };
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => map }) });
    const drawn: number[] = [];
    const saved: number[] = [];
    const page = {
      globalAlpha: 0.018,
      save: () => saved.push(page.globalAlpha),
      restore: () => (page.globalAlpha = saved.pop()!),
      drawImage: () => drawn.push(page.globalAlpha),
    };
    createSnowLight(themeFor(resolveSettings('claude-style'), true), 1)(page as unknown as CanvasRenderingContext2D, [
      heap,
    ]);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((opacity) => opacity === 1)).toBe(true);
    expect(page.globalAlpha).toBe(0.018);
  });
});

describe('the air under a ball', () => {
  const field = createField(300, 0);
  field.depth.fill(20);
  const ground: Surface = {
    id: 1,
    x: 0,
    y: 200,
    width: 300,
    height: 0,
    radius: 0,
    kind: 'surface',
    active: true,
    field,
  };
  const ball = (x: number, y: number) => ({ x, y, radius: 10, flat: 0 }) as Ball;

  it('is measured to the snow under it', () => {
    const resting = ball(100, 170);
    expect(gapBelow(resting, [resting], [ground])).toBeCloseTo(0);
    expect(gapBelow(ball(100, 140), [], [ground])).toBeCloseTo(30);
  });

  it('is measured to where packed snow stands, which is lower than its amount', () => {
    const packed = createField(300, 0);
    packed.depth.fill(20);
    packed.packed.fill(10);
    packed.give = 0.5;
    expect(gapBelow(ball(100, 170), [], [{ ...ground, field: packed }])).toBeCloseTo(5);
  });

  it('is measured to a ball under it, which it then shades', () => {
    const [low, high] = [ball(100, 170), ball(102, 150)];
    expect(gapBelow(high, [low, high], [ground])).toBeLessThan(0.5);
  });

  it('has no end over nothing, or behind snow that is higher than the ball', () => {
    expect(gapBelow(ball(500, 100), [], [ground])).toBe(Infinity);
    expect(gapBelow(ball(100, 250), [], [ground])).toBe(Infinity);
  });
});

describe('the shadow where a ball comes near what is under it', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** What is drawn for a ball of radius 10 with this much air under it. */
  function shadowFor(gap: number): { mode: string; opacity: number }[] {
    const dot = { createRadialGradient: () => ({ addColorStop: () => {} }), fillRect: () => {} };
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => dot }) });
    const drawn: { mode: string; opacity: number }[] = [];
    const page = {
      globalCompositeOperation: 'source-over',
      globalAlpha: 1,
      save: () => {},
      restore: () => {},
      drawImage: () => drawn.push({ mode: page.globalCompositeOperation, opacity: page.globalAlpha }),
    };
    const draw = createContactShadows(themeFor(resolveSettings('claude-style'), true));
    draw(page as unknown as CanvasRenderingContext2D, [{ x: 0, y: 0, radius: 10, gap }], 1);
    return drawn;
  }

  it('only colours what is already drawn, so the bare page never darkens', () => {
    expect(shadowFor(0).map((shadow) => shadow.mode)).toEqual(['source-atop']);
  });

  it('fades as the ball rises, and is gone one radius up', () => {
    expect(shadowFor(5)[0]!.opacity).toBeLessThan(shadowFor(0)[0]!.opacity);
    expect(shadowFor(10)).toEqual([]);
  });
});
