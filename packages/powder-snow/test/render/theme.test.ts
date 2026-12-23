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

  it('keeps light-theme flakes apart from white, pale and mid-tone pages', () => {
    const luminance = (color: string) =>
      [1, 3, 5]
        .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
        .reduce((sum, value, channel) => sum + value * [0.2126, 0.7152, 0.0722][channel]!, 0);
    const contrast = (a: string, b: string) => {
      const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (high! + 0.05) / (low! + 0.05);
    };
    const { flake, flakeEdge } = themeFor(settings(), false);
    for (const page of ['#ffffff', '#f5f3ee', '#a9bdd6']) {
      expect(Math.max(contrast(flake, page), contrast(flakeEdge, page)), page).toBeGreaterThan(1.8);
    }
  });

  it('draws a chosen flake colour as it is, with no ring', () => {
    expect(themeFor(settings({ flakeColor: '#ff0000' }), false).flakeEdge).toBe('');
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
