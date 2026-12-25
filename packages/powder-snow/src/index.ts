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
/**
 * Adds snow to the page, or to one element of it, and starts it. Call it once the page has a `<body>`.
 *
 * ```ts
 * const snow = createSnow({ surfaces: '.card' });
 * snow.destroy(); // removes it again
 * ```
 *
 * A number outside its range is clamped with a warning. On a server, where there is no `document`, the options are
 * checked and the returned object does nothing.
 *
 * @returns The handle to change, pause or remove the snow.
 * @throws {@link SnowError} for an unknown name, a value of the wrong kind, a bad selector, a `target` that nothing
 * matches or that cannot show snow, a page with no body yet, or a browser that cannot draw on a canvas.
 */
export function createSnow(options: SnowOptions = {}): Snow {
  checkOptions('createSnow', options, OPTIONS);
  const preset = options.preset ?? 'claude-style';
  const settings = resolveSettings(preset, options.settings);
  if (typeof document === 'undefined') return inertSnow(preset, settings);
  return liveSnow(options, preset, settings);
}
