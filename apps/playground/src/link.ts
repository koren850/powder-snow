/** Puts a preset and the changed settings into a link, and reads them back. */
import { PRESET_NAMES, SETTINGS, validateChanges, type PresetName, type Settings } from 'powder-snow/settings';

export interface SharedState {
  preset: PresetName;
  settings: Partial<Settings>;
}

/** The part of the address after "#". Empty for untouched Claude-style. */
export function writeLink({ preset, settings }: SharedState): string {
  const parameters = new URLSearchParams();
  if (preset !== PRESET_NAMES[0]) parameters.set('preset', preset);
  for (const [name, value] of Object.entries(settings)) parameters.set(name, String(value));
  return parameters.toString();
}

/** A link may be old or edited by hand, so anything unreadable is left out instead of breaking the page. */
export function readLink(hash: string): SharedState {
  const parameters = new URLSearchParams(hash.replace(/^#/, ''));
  const preset = PRESET_NAMES.find((name) => name === parameters.get('preset')) ?? PRESET_NAMES[0]!;
  const settings: Partial<Settings> = {};
  for (const [name, text] of parameters) {
    if (!Object.hasOwn(SETTINGS, name)) continue;
    try {
      Object.assign(settings, validateChanges({ [name]: parseValue(name as keyof Settings, text) }));
    } catch {
      // Not a value this setting accepts.
    }
  }
  return { preset, settings };
}

function parseValue(name: keyof Settings, text: string): unknown {
  const { type } = SETTINGS[name];
  if (type === 'number') return text.trim() === '' ? Number.NaN : Number(text);
  if (type === 'boolean') return text === 'true' ? true : text === 'false' ? false : text;
  return text;
}
