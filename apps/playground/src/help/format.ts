/** A setting's value as the words shown under a demo. */
import { SETTINGS, type Settings, type SettingSpec } from 'powder-snow/settings';
import { formatValue as formatNumber } from '../scale';

export function formatValue(name: keyof Settings, value: Settings[keyof Settings]): string {
  const spec: SettingSpec = SETTINGS[name];
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (spec.type === 'number') return formatNumber(spec, value as number); // the panel writes it the same way
  if (value === '') return spec.type === 'color' ? 'Theme color' : 'None';
  return String(value);
}
