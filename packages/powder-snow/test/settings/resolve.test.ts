import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { SnowError, type SnowErrorCode } from '../../src/errors';
import type { Settings } from '../../src/settings/definitions';
import { PRESET_NAMES, type PresetName } from '../../src/settings/presets';
import { changesFrom, resolveSettings, validateChanges } from '../../src/settings/resolve';

let warn: MockInstance;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

function thrownBy(action: () => unknown): { code: SnowErrorCode; message: string } {
  try {
    action();
  } catch (error) {
    if (error instanceof SnowError) return { code: error.code, message: error.message };
    throw error;
  }
  throw new Error('nothing was thrown');
}

describe('resolveSettings', () => {
  it('lays changes over the preset over the defaults', () => {
    const settings = resolveSettings('blizzard', { wind: -40 });
    expect(settings.wind).toBe(-40);
    expect(settings.amount).toBe(6);
    expect(settings.maxBalls).toBe(12);
  });

  it('suggests the closest preset', () => {
    const error = thrownBy(() => resolveSettings('blizard' as PresetName));
    expect(error.code).toBe('unknown-preset');
    expect(error.message).toContain('Did you mean "blizzard"?');
  });

  it('does not take names from the object prototype', () => {
    expect(thrownBy(() => resolveSettings('toString' as PresetName)).code).toBe('unknown-preset');
    expect(thrownBy(() => validateChanges({ constructor: 1 })).code).toBe('unknown-setting');
  });
});

describe('validateChanges', () => {
  it('suggests the closest setting', () => {
    const error = thrownBy(() => validateChanges({ gravty: 1 }));
    expect(error.code).toBe('unknown-setting');
    expect(error.message).toContain('Did you mean "gravity"?');
  });

  it.each([
    ['wind', Number.NaN],
    ['wind', Number.POSITIVE_INFINITY],
    ['wind', '40'],
    ['wind', null],
    ['interactive', 1],
    ['emoji', 'much too long'],
    ['emoji', 3],
    ['snowColor', 'not a colour'],
    ['scarfColor', 7],
    ['theme', 'darkk'],
  ])('rejects %s = %s and names the key', (key, value) => {
    const error = thrownBy(() => validateChanges({ [key]: value }));
    expect(error.code).toBe('invalid-value');
    expect(error.message).toContain(`"${key}" expects`);
  });

  it.each([null, 5, 'wind', []])('rejects %j instead of an object', (changes) => {
    expect(thrownBy(() => validateChanges(changes)).code).toBe('invalid-value');
  });

  it('accepts nothing, and skips keys that are undefined', () => {
    expect(validateChanges(undefined)).toEqual({});
    expect(validateChanges({ wind: undefined })).toEqual({});
  });

  it.each(['', '#fff', '#c8493b', 'white', 'rgb(1, 2, 3)', 'hsl(200 50% 80% / 0.5)'])('accepts colour %j', (colour) => {
    expect(validateChanges({ snowColor: colour })).toEqual({ snowColor: colour });
  });

  it('counts an emoji as one character', () => {
    expect(validateChanges({ emoji: '❄️🎅🎄⛄' })).toEqual({ emoji: '❄️🎅🎄⛄' });
  });

  it('clamps a number outside its range and warns once for that key', () => {
    expect(validateChanges({ wind: 900, gravity: -1 })).toEqual({ wind: 300, gravity: 0.05 });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0]?.[0]).toContain('"wind" goes from -300 to 300');
  });

  it('leaves the given object alone', () => {
    const changes = { wind: 900 };
    validateChanges(changes);
    expect(changes).toEqual({ wind: 900 });
  });
});

describe('changesFrom', () => {
  it.each(PRESET_NAMES)('is empty for %s itself', (name) => {
    expect(changesFrom(name, resolveSettings(name))).toEqual({});
  });

  it('round-trips', () => {
    const changes: Partial<Settings> = { wind: 40, theme: 'light', interactive: false, emoji: 'x' };
    for (const name of PRESET_NAMES) {
      const settings = resolveSettings(name, changes);
      expect(resolveSettings(name, changesFrom(name, settings))).toEqual(settings);
    }
  });
});

describe('colours in a browser', () => {
  it.each(['var(--snow)', 'rgb(var(--snow))', 'oklch(from VAR(--snow) l c h)', 'rgb(env(--red) 0 0)'])(
    'rejects %s, which a canvas cannot look up, and says what to do',
    (value) => {
      vi.stubGlobal('CSS', { supports: () => true });
      expect(() => validateChanges({ snowColor: value })).toThrowError(/"snowColor" .*getComputedStyle/);
      vi.unstubAllGlobals();
    },
  );

  it('rejects a word or a function the browser cannot paint', () => {
    vi.stubGlobal('CSS', { supports: (_property: string, value: string) => value === 'red' });
    for (const value of ['whit', 'rgb(oops)', 'inherit']) {
      expect(() => resolveSettings('claude-style', { snowColor: value }), value).toThrowError(/CSS colour/);
    }
    expect(resolveSettings('claude-style', { snowColor: 'red' }).snowColor).toBe('red');
    vi.unstubAllGlobals();
  });
});
