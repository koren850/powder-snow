/** The `powder-snow/settings` entry: what a settings panel needs. */
export { SETTINGS, type Group, type SettingSpec, type Settings } from './definitions';
export { SETTING_HELP, PRESET_HELP, type SettingHelp } from './help';
export { PRESETS, PRESET_NAMES, type PresetName } from './presets';
export { resolveSettings, validateChanges, changesFrom } from './resolve';
