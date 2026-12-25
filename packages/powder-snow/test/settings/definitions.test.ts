import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { SETTINGS, type SettingSpec } from '../../src/settings/definitions';
import { PRESET_HELP, SETTING_HELP } from '../../src/settings/help';
import { PRESETS, PRESET_NAMES } from '../../src/settings/presets';
import { resolveSettings, validateChanges } from '../../src/settings/resolve';

const specs = Object.entries(SETTINGS) as [keyof typeof SETTINGS, SettingSpec][];

describe('definitions', () => {
  it('has a valid default for every setting', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const defaults = Object.fromEntries(specs.map(([key, spec]) => [key, spec.default]));
    expect(validateChanges(defaults)).toEqual(defaults);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('states the range and the default of every setting in the comment an editor shows', () => {
    const source = readFileSync(new URL('../../src/settings/definitions.ts', import.meta.url), 'utf8');
    for (const [key, spec] of specs) {
      const found = source.match(new RegExp(`/\\*\\*((?:(?!\\*/)[^])*)\\*/\n  ${key}: \\{`));
      const comment = (found?.[1] ?? '')
        .replace(/\n\s*\*/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const fallback = typeof spec.default === 'string' && spec.type !== 'choice' ? `'${spec.default}'` : spec.default;
      expect(comment, key).toContain(spec.type === 'choice' ? `default '${spec.default}'` : `efault ${fallback}.`);
      if (spec.type === 'number') expect(comment, key).toContain(`${spec.min} to ${spec.max}, default`);
    }
  });

  it('marks the six basic controls', () => {
    const basic = specs.filter(([, spec]) => spec.basic).map(([key]) => key);
    expect(basic.sort()).toEqual(['amount', 'gravity', 'growth', 'stickiness', 'storm', 'wind']);
  });
});

describe('presets', () => {
  it('lists the recommended preset first', () => {
    expect(PRESET_NAMES).toEqual([
      'claude-style',
      'realistic',
      'blizzard',
      'dry-powder',
      'wet-snow',
      'moon',
      'bouncy',
      'quiet',
      'ice',
      'heavy',
      'slow-motion',
      'sand',
      'blossom',
      'embers',
    ]);
  });

  it.each(PRESET_NAMES)('%s stays inside every range and repeats no default', (name) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(validateChanges(PRESETS[name])).toEqual(PRESETS[name]);
    expect(warn).not.toHaveBeenCalled();
    for (const [key, value] of Object.entries(PRESETS[name])) {
      expect(value, key).not.toBe(SETTINGS[key as keyof typeof SETTINGS].default);
    }
    warn.mockRestore();
  });

  it('keeps the recommended preset at the defaults', () => {
    const defaults = Object.fromEntries(specs.map(([key, spec]) => [key, spec.default]));
    expect(resolveSettings('claude-style')).toEqual(defaults);
  });
});

describe('help', () => {
  it('describes every setting and preset', () => {
    expect(Object.keys(SETTING_HELP)).toEqual(Object.keys(SETTINGS));
    expect(Object.keys(PRESET_HELP)).toEqual(PRESET_NAMES);
  });

  it('shows demo values that the setting accepts', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const [key, help] of Object.entries(SETTING_HELP)) {
      if (help.low === undefined) continue;
      expect(validateChanges({ [key]: help.low }), key).toEqual({ [key]: help.low });
      expect(validateChanges({ [key]: help.high }), key).toEqual({ [key]: help.high });
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('numbers', () => {
  const offStep = (key: keyof typeof SETTINGS, value: unknown): boolean => {
    const spec: SettingSpec = SETTINGS[key];
    if (spec.type !== 'number') return false;
    const steps = ((value as number) - spec.min) / spec.step;
    return Math.abs(steps - Math.round(steps)) > 1e-6;
  };

  it.each(PRESET_NAMES)('%s uses only values a slider can show', (name) => {
    const entries = Object.entries(PRESETS[name]) as [keyof typeof SETTINGS, unknown][];
    expect(entries.filter(([key, value]) => offStep(key, value))).toEqual([]);
  });
});
