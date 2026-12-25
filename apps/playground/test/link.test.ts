import { PRESET_NAMES, SETTINGS, resolveSettings } from 'powder-snow/settings';
import { describe, expect, it } from 'vitest';
import { ARRIVAL_DEPTH, writeCode } from '../src/code';
import { formatValue as formatInHelp } from '../src/help/format';
import { readLink, writeLink } from '../src/link';
import { formatValue, type NumberSpec } from '../src/scale';

describe('share links', () => {
  it('holds nothing for untouched Claude-style', () => {
    expect(writeLink({ preset: 'claude-style', settings: {} })).toBe('');
  });

  it('gives every kind of setting back as it was', () => {
    const state = {
      preset: 'blizzard',
      settings: { wind: -40, snowmanFace: false, emoji: '& =#', snowColor: '#aabbcc', theme: 'light' },
    } as const;
    expect(readLink(`#${writeLink(state)}`)).toEqual(state);
  });

  it('leaves out what it cannot read', () => {
    const link = '#preset=lava&wind=fast&gravity=&nope=1&__proto__=1&amount=2&snowmanFace=yes';
    expect(readLink(link)).toEqual({ preset: PRESET_NAMES[0], settings: { amount: 2 } });
  });

  it('reads every preset', () => {
    for (const preset of PRESET_NAMES) {
      const settings = readLink(writeLink({ preset, settings: {} })).settings;
      expect(resolveSettings(preset, settings)).toEqual(resolveSettings(preset));
    }
  });
});

describe('copied code', () => {
  it('names only what is in use', () => {
    const code = writeCode({ preset: 'claude-style', settings: {}, hasSurfaces: false, hasSolids: false });
    expect(code).toContain("preset: 'claude-style'");
    expect(code).not.toMatch(/surfaces|solids|settings/);
  });

  it('is code that runs, even with awkward text', () => {
    const code = writeCode({
      preset: 'moon',
      settings: { emoji: `'\\\n"`, wind: 40 },
      hasSurfaces: true,
      hasSolids: true,
    });
    const call = code.slice(code.indexOf('createSnow({'));
    const options = new Function('createSnow', `return ${call}`)((value: unknown) => value);
    expect(options).toEqual({
      surfaces: '.snow-surface',
      solids: '.snow-solid',
      preset: 'moon',
      settings: { emoji: `'\\\n"`, wind: 40 },
    });
  });
});

describe('copied code, on an empty page', () => {
  const code = (preset: 'claude-style' | 'bouncy' | 'quiet') =>
    writeCode({ preset, settings: {}, hasSurfaces: true, hasSolids: false });

  it('says how to install and starts as the playground does', () => {
    expect(code('claude-style')).toContain('https://github.com/koren850/powder-snow#install');
    expect(code('claude-style')).toContain(`snow.cover(${ARRIVAL_DEPTH});`);
    expect(code('claude-style')).toContain('snow.addSnowman(');
  });

  it('builds no snowman where one could not be touched or would not stand', () => {
    for (const preset of ['bouncy', 'quiet'] as const) {
      expect(code(preset)).toContain('snow.cover(');
      expect(code(preset)).not.toContain('addSnowman');
    }
  });
});

describe('copied code, where a snowman cannot stand', () => {
  for (const settings of [{ maxStack: 1 }, { maxBalls: 2 }]) {
    it(`promises none with ${JSON.stringify(settings)}`, () => {
      const code = writeCode({ preset: 'claude-style', settings, hasSurfaces: true, hasSolids: false });
      expect(code).toContain('snow.cover(');
      expect(code).not.toMatch(/snowman/i);
    });
  }
});

describe('a value', () => {
  it('is written the same in the panel and in the help popup', () => {
    const amount = SETTINGS.amount as NumberSpec;
    expect(formatInHelp('amount', 1)).toBe(formatValue(amount, 1));
  });
});
