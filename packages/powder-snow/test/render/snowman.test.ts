import { describe, expect, it } from 'vitest';
import type { Ball, Bond } from '../../src/model';
import { findSnowmen } from '../../src/render/snowman-layout';
import { drawFace, drawScarf, isWaving, waveAngle } from '../../src/render/snowman-features';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';

const ball = (x: number, y: number, radius: number, level: number, held = false) =>
  ({ x, y, radius, level, held }) as Ball;

describe('who wears the face', () => {
  it('is the top ball of a stack of two, with arms on the one below', () => {
    const [body, head] = [ball(100, 100, 20, 1), ball(100, 68, 14, 2)];
    expect(findSnowmen([body, head])).toEqual([{ head, body, balls: 2 }]);
  });

  it('is only the top of a stack of three, which therefore gets a scarf', () => {
    const [bottom, middle, head] = [ball(100, 100, 24, 1), ball(102, 62, 18, 2), ball(104, 34, 12, 3)];
    expect(findSnowmen([head, bottom, middle])).toEqual([{ head, body: middle, balls: 3 }]);
  });

  it('is nobody for single balls, balls side by side, or a ball being held', () => {
    expect(findSnowmen([ball(100, 100, 20, 1), ball(140, 100, 20, 1)])).toEqual([]);
    expect(findSnowmen([ball(100, 100, 20, 1), ball(100, 68, 14, 2, true)])).toEqual([]);
    expect(findSnowmen([ball(100, 100, 20, 1), ball(400, 68, 14, 2)])).toEqual([]);
  });

  it('is still the top of a joined stack that is carried, when no ball stands on anything', () => {
    const [bottom, middle, head] = [ball(100, 100, 24, 1, true), ball(102, 62, 18, 1), ball(104, 34, 12, 1)];
    const joint = (a: Ball, b: Ball) => ({ a, b }) as Bond;
    const bonds = [joint(bottom, middle), joint(head, middle)];
    expect(findSnowmen([bottom, middle, head], bonds)).toEqual([{ head, body: middle, balls: 3 }]);
  });

  it('is nobody for a joined pair lying on its side', () => {
    const [a, b] = [ball(100, 100, 20, 1), ball(136, 100, 20, 1)];
    expect(findSnowmen([a, b], [{ a, b } as Bond])).toEqual([]);
  });

  it('stays with a joined stack while a loose ball rolls over its top', () => {
    const [body, head, passing] = [ball(100, 100, 20, 1), ball(100, 68, 14, 2), ball(104, 42, 12, 3)];
    const bonds = [{ a: head, b: body } as Bond];
    expect(findSnowmen([body, head, passing], bonds)).toEqual([{ head, body, balls: 2 }]);
  });

  it('keeps two snowmen apart', () => {
    const balls = [ball(100, 100, 20, 1), ball(100, 68, 14, 2), ball(300, 100, 20, 1), ball(300, 68, 14, 2)];
    expect(findSnowmen(balls).map((snowman) => snowman.body.x)).toEqual([100, 300]);
  });
});

describe('the waving arm', () => {
  it('waves briefly and then rests', () => {
    const angles = Array.from({ length: 100 }, (_, step) => Math.abs(waveAngle(step * 0.02)));
    expect(Math.max(...angles)).toBeGreaterThan(0.3);
    expect(waveAngle(3)).toBe(0);
    expect(isWaving(1)).toBe(true);
    expect(isWaving(3)).toBe(false);
  });
});

describe('the scarf', () => {
  /** A canvas that keeps its opacity as Firefox does: in single precision, and deaf to anything above 1. */
  function canvas(filled: number[]): CanvasRenderingContext2D {
    let opacity = 1;
    return new Proxy({} as CanvasRenderingContext2D, {
      get: (_, name) => (name === 'globalAlpha' ? opacity : () => name === 'fill' && filled.push(opacity)),
      set(_, name, value: number) {
        if (name === 'globalAlpha' && value >= 0 && value <= 1) opacity = Math.fround(value);
        return true;
      },
    });
  }

  it('leaves the band and the face after it as solid as they were', () => {
    const filled: number[] = [];
    const context = canvas(filled);
    const theme = themeFor(resolveSettings('claude-style'), true);
    drawScarf(context, 10, theme);
    drawFace(context, 10, theme);
    expect(filled).toEqual([1, Math.fround(0.15), 1, 1, 1]);
  });
});
