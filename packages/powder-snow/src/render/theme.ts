/** The colours to draw with, from the settings and the page's background. */
import type { Settings } from '../model';
import { SETTINGS } from '../settings/definitions';

export interface Theme {
  snow: string;
  shade: string; // drawn over the snow at low opacity, so it also works with a custom snow colour
  flake: string;
  flakeEdge: string; // a darker ring around each flake; '' for none
  scarf: string;
  nose: string;
  rim: number; // opacity of a soft inner edge; only snow on a light page needs one to be seen
}

// The off-white measured in the reference, and a neutral grey for its soft shadows.
const ON_DARK = { snow: '#e8e8e6', shade: '#84878f', flake: '#e8e8e6', flakeEdge: '', rim: 0 };
// White snow vanishes on a white page, so shadows turn blue-grey and flakes get a blue-grey ring: the pale middle
// shows on a mid-tone sky and the ring on white.
const ON_LIGHT = { snow: '#f3f6fa', shade: '#7f96b8', flake: '#dbe6f6', flakeEdge: '#637da9', rim: 0.3 };

export function themeFor(settings: Settings, darkBackground: boolean): Theme {
  const dark = settings.theme === 'auto' ? darkBackground : settings.theme === 'dark';
  const base = dark ? ON_DARK : ON_LIGHT;
  return {
    snow: settings.snowColor || base.snow,
    shade: base.shade,
    flake: settings.flakeColor || base.flake,
    // A chosen colour is drawn as it is.
    flakeEdge: settings.flakeColor ? '' : base.flakeEdge,
    scarf: settings.scarfColor || SETTINGS.scarfColor.default,
    nose: settings.noseColor || SETTINGS.noseColor.default,
    rim: base.rim,
  };
}
