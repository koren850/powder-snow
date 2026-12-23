import { describe, expect, it } from 'vitest';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';

const settings = (changes = {}) => resolveSettings('claude-style', changes);

describe('theme', () => {
  it('draws the measured off-white on a dark page, with no rim', () => {
    expect(themeFor(settings(), true)).toMatchObject({ snow: '#e8e8e6', flake: '#e8e8e6', rim: 0 });
  });

  it('gives snow a soft edge and darker flakes on a light page, so it can be seen', () => {
    const theme = themeFor(settings(), false);
    expect(theme.rim).toBeGreaterThan(0);
    expect(theme.flake).not.toBe(theme.snow);
  });

  it('lets the theme setting overrule the page', () => {
    expect(themeFor(settings({ theme: 'light' }), true)).toEqual(themeFor(settings(), false));
    expect(themeFor(settings({ theme: 'dark' }), false)).toEqual(themeFor(settings(), true));
  });

  it('uses the chosen colours', () => {
    const chosen = { snowColor: '#ff0000', flakeColor: 'blue', scarfColor: '#00ff00', noseColor: 'purple' };
    expect(themeFor(settings(chosen), true)).toMatchObject({
      snow: '#ff0000',
      flake: 'blue',
      scarf: '#00ff00',
      nose: 'purple',
    });
  });
});
