/** The snow of a server, where there is no page. */
import type { Settings } from '../model';
import type { PresetName } from '../settings/presets';
import { resolveSettings, validateChanges } from '../settings/resolve';
import type { Snow } from './types';

/** What a server gets: the options are checked, and nothing happens. */
export function inertSnow(preset: PresetName, settings: Settings): Snow {
  let current = { preset, settings };
  return {
    get settings() {
      return Object.freeze({ ...current.settings });
    },
    get preset() {
      return current.preset;
    },
    running: false,
    set: (changes) => void (current = { ...current, settings: { ...current.settings, ...validateChanges(changes) } }),
    usePreset: (name) => void (current = { preset: name, settings: resolveSettings(name) }),
    addBall: () => false,
    addSnowman: () => false,
    pile: () => {},
    cover: () => {},
    clear: () => {},
    refresh: () => {},
    pause: () => {},
    resume: () => {},
    destroy: () => {},
    on: () => () => {},
  };
}
