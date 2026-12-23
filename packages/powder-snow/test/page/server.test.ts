/** On a server there is no document: the options are checked and nothing happens. */
import { describe, expect, it } from 'vitest';
import { createSnow, PRESET_NAMES, type SnowError } from '../../src/index';

const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    return (error as SnowError).code;
  }
  return 'no error';
};

describe('createSnow on a server', () => {
  it('returns a snow that does nothing', () => {
    const snow = createSnow({ surfaces: ['.card'], preset: 'blizzard' });
    expect(snow.running).toBe(false);
    expect(snow.preset).toBe('blizzard');
    expect(snow.addBall()).toBe(false);
    expect(snow.addSnowman()).toBe(false);
    snow.set({ wind: 40 });
    expect(snow.settings.wind).toBe(40);
    snow.usePreset('moon');
    expect(snow.settings.gravity).toBe(0.17);
    snow.on('break', () => {})();
    snow.destroy();
    snow.destroy();
  });

  it('still refuses wrong options', () => {
    expect(codeOf(() => createSnow({ surface: '.card' } as never))).toBe('unknown-option');
    expect(codeOf(() => createSnow({ preset: 'blizard' as never }))).toBe('unknown-preset');
    expect(codeOf(() => createSnow({ settings: { wnd: 1 } as never }))).toBe('unknown-setting');
    expect(codeOf(() => createSnow({ ground: 'yes' as never }))).toBe('invalid-value');
  });

  it('lists the presets with the reference one first', () => {
    expect(PRESET_NAMES[0]).toBe('claude-style');
  });
});
