/** Turns a preset name and a user's changes into a complete, valid set of settings. */
import { SnowError, didYouMean } from '../errors';
import { checkValue } from './check-value';
import { SETTINGS, type SettingSpec, type Settings } from './definitions';
import { PRESETS, PRESET_NAMES, type PresetName } from './presets';

const KEYS = Object.keys(SETTINGS) as (keyof Settings)[];

function defaults(): Settings {
  return Object.fromEntries(KEYS.map((key) => [key, SETTINGS[key].default])) as Settings;
}

function checkPreset(preset: unknown): PresetName {
  if (typeof preset === 'string' && Object.hasOwn(PRESETS, preset)) return preset as PresetName;
  const hint = didYouMean(String(preset), PRESET_NAMES);
  throw new SnowError('unknown-preset', `there is no preset "${String(preset)}". ${hint}`);
}

/**
 * Checks a user's changes and returns a clean copy. A key set to `undefined` is left out, as if it were not there. A
 * number outside its range is clamped with a warning.
 *
 * @throws SnowError with code 'unknown-setting' or 'invalid-value'.
 */
export function validateChanges(changes: unknown): Partial<Settings> {
  if (changes === undefined) return {};
  if (typeof changes !== 'object' || changes === null || Array.isArray(changes)) {
    throw new SnowError('invalid-value', '"settings" expects an object of setting names and values.');
  }
  const checked = Object.entries(changes)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      if (!Object.hasOwn(SETTINGS, key)) {
        throw new SnowError('unknown-setting', `there is no setting "${key}". ${didYouMean(key, KEYS)}`);
      }
      const spec: SettingSpec = SETTINGS[key as keyof Settings];
      return [key, checkValue(key, spec, value)];
    });
  return Object.fromEntries(checked) as Partial<Settings>;
}

/**
 * The complete settings of a preset with `changes` on top: the defaults, then the preset, then the changes.
 *
 * @throws SnowError with code 'unknown-preset', 'unknown-setting' or 'invalid-value'.
 */
export function resolveSettings(preset: PresetName, changes?: unknown): Settings {
  const name = checkPreset(preset);
  return { ...defaults(), ...PRESETS[name], ...validateChanges(changes) };
}

/** The smallest set of changes that turns `preset` into `settings`: what "copy code" needs to write. */
export function changesFrom(preset: PresetName, settings: Settings): Partial<Settings> {
  const base = resolveSettings(preset);
  const different = KEYS.filter((key) => settings[key] !== base[key]);
  return Object.fromEntries(different.map((key) => [key, settings[key]])) as Partial<Settings>;
}
