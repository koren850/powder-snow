import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SurfaceSpec } from '../../src/model';
import { isDarkColor } from '../../src/page/background';
import { createEmitter } from '../../src/page/events';
import { inRange } from '../../src/errors';
import { checkOptions } from '../../src/page/options';
import { cornerRadius, sameSpecs } from '../../src/page/specs';
import { canvasView } from '../../src/page/view';

afterEach(() => void vi.restoreAllMocks());

describe('where the canvas goes', () => {
  const content = { width: 1440, height: 5000 };
  const visible = { x: 0, y: 2000, width: 1440, height: 900 };

  it('covers what is visible plus 200 px, but never more than the content', () => {
    expect(canvasView(visible, content)).toEqual({ x: 0, y: 1800, width: 1440, height: 1300 });
  });

  it('keeps one size while scrolling, up to both ends of the page', () => {
    for (const y of [0, 100, 2000, 4100]) {
      const view = canvasView({ ...visible, y }, content);
      expect(view.height).toBe(1300);
      expect(view.y).toBeGreaterThanOrEqual(0);
      expect(view.y + view.height).toBeLessThanOrEqual(content.height);
    }
  });
});

describe('measuring elements', () => {
  it('reads corner radii in px and percent, at most half the box', () => {
    expect(cornerRadius(['20px', '8px'], 656, 103)).toBe(20);
    expect(cornerRadius(['50%', '50%'], 100, 100)).toBe(50);
    expect(cornerRadius(['999px', '999px'], 200, 40)).toBe(20);
    expect(cornerRadius(['', ''], 200, 40)).toBe(0);
  });

  it('notices movement but not rounding', () => {
    const spec: SurfaceSpec = { id: 1, x: 10, y: 20, width: 30, height: 40, radius: 5, kind: 'surface', active: true };
    expect(sameSpecs([spec], [{ ...spec, x: 10.001 }])).toBe(true);
    expect(sameSpecs([spec], [{ ...spec, x: 11 }])).toBe(false);
    expect(sameSpecs([spec], [{ ...spec, active: false }])).toBe(false);
    expect(sameSpecs([spec], [])).toBe(false);
  });

  it('tells dark backgrounds from light ones', () => {
    expect(isDarkColor(38, 38, 36)).toBe(true);
    expect(isDarkColor(250, 249, 245)).toBe(false);
  });
});

describe('wrong input', () => {
  it('names the closest option', () => {
    expect(() => checkOptions('createSnow', { surface: '.a' }, { surfaces: 'elements' })).toThrowError(
      /Did you mean "surfaces"/,
    );
  });

  it('names the key and what was expected', () => {
    expect(() => checkOptions('addBall', { x: NaN }, { x: 'number' })).toThrowError(/"x" expects a finite number/);
    expect(() => checkOptions('addBall', { velocity: { x: 1 } }, { velocity: 'vector' })).toThrowError(/x and y/);
    expect(() => checkOptions('createSnow', { surfaces: ['.a'].values() }, { surfaces: 'elements' })).toThrowError(
      /a list of them/,
    );
    expect(() => checkOptions('createSnow', 5, {})).toThrowError(/expects an object/);
    expect(() => checkOptions('addBall', { x: undefined }, { x: 'number' })).not.toThrow();
  });

  it('clamps a number outside its range and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(inRange('radius', 100, 3, 32)).toBe(32);
    expect(inRange('radius', 10, 3, 32)).toBe(10);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('events', () => {
  it('calls handlers until they are turned off', () => {
    const emitter = createEmitter<{ break: number }>(['break']);
    const heard: number[] = [];
    const off = emitter.on('break', (value) => heard.push(value));
    emitter.emit('break', 1);
    off();
    emitter.emit('break', 2);
    expect(heard).toEqual([1]);
  });

  it('keeps going when a handler throws, and reports the error later', () => {
    const later: Array<() => void> = [];
    vi.stubGlobal('queueMicrotask', (task: () => void) => later.push(task));
    const emitter = createEmitter<{ break: number }>(['break']);
    const heard: number[] = [];
    emitter.on('break', () => {
      throw new Error('boom');
    });
    emitter.on('break', (value) => heard.push(value));
    emitter.emit('break', 1);
    vi.unstubAllGlobals();
    expect(heard).toEqual([1]);
    expect(later[0]).toThrowError('boom');
  });
});
