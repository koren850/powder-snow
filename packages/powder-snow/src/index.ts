/** The public API of powder-snow (architecture, section 2). The parts are connected in api/. */
import { inertSnow } from './api/inert';
import { liveSnow } from './api/live';
import type { Snow, SnowOptions } from './api/types';
import type { BreakReason, Settings } from './model';
import type { ElementList } from './page/elements';
import { checkOptions, type OptionKind } from './page/options';
import type { PresetName } from './settings/presets';
import { resolveSettings } from './settings/resolve';

export type { BallOptions, Snow, SnowEvents, SnowmanOptions, SnowOptions } from './api/types';
export { SnowError, type SnowErrorCode } from './errors';
export { PRESET_NAMES } from './settings/presets';
export type { BreakReason, ElementList, PresetName, Settings };

const OPTIONS: Record<keyof SnowOptions, OptionKind> = {
  target: 'target',
  surfaces: 'elements',
  solids: 'elements',
  ground: 'boolean',
  preset: 'string',
  settings: 'object',
  zIndex: 'number',
  seed: 'number',
};
export function createSnow(options: SnowOptions = {}): Snow {
  checkOptions('createSnow', options, OPTIONS);
  const preset = options.preset ?? 'claude-style';
  const settings = resolveSettings(preset, options.settings);
  if (typeof document === 'undefined') return inertSnow(preset, settings);
  return liveSnow(options, preset, settings);
}
