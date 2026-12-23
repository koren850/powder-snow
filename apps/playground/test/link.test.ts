import { PRESET_NAMES, resolveSettings } from 'powder-snow/settings';
import { describe, expect, it } from 'vitest';
import { writeCode } from '../src/code';
import { readLink, writeLink } from '../src/link';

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
