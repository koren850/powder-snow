/** A setting's value as the words shown under a demo. */
import { SETTINGS, type Settings, type SettingSpec } from 'powder-snow/settings';

export function formatValue(name: keyof Settings, value: Settings[keyof Settings]): string {
  const spec: SettingSpec = SETTINGS[name];
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (spec.type === 'number') {
    const number = Number(Number(value).toFixed(2));
    if (spec.unit === '×') return `${number}×`;
    return spec.unit ? `${number} ${spec.unit}` : String(number);
  }
  if (value === '') return spec.type === 'color' ? 'Theme color' : 'None';
  return String(value);
}
