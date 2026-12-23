/** Which values a slider stops at, and how a value is written. */
import type { SettingSpec } from 'powder-snow/settings';

export type NumberSpec = Extract<SettingSpec, { type: 'number' }>;

const LOW_DEFAULT = 0.1; // a default this close to the bottom would be impossible to hit on an even slider
const GROWTH_PER_STOP = 0.1; // each stop is about a tenth further from the bottom than the one before

function decimals(step: number): number {
  return String(step).split('.')[1]?.length ?? 0;
}

/** Every value the slider can take. Wide ranges with a low default get finer stops at the low end. */
export function sliderStops({ min, max, step, default: normal }: NumberSpec): number[] {
  const fineAtTheBottom = (normal - min) / (max - min) < LOW_DEFAULT;
  const stops: number[] = [];
  let value = min;
  while (value < max - step / 2) {
    stops.push(value);
    const stride = fineAtTheBottom ? Math.round(((value - min) * GROWTH_PER_STOP) / step) : 1;
    value = Number((value + Math.max(1, stride) * step).toFixed(decimals(step)));
  }
  stops.push(max);
  return stops;
}

export function nearestStop(stops: readonly number[], value: number): number {
  let best = 0;
  stops.forEach((stop, index) => {
    if (Math.abs(stop - value) < Math.abs(stops[best]! - value)) best = index;
  });
  return best;
}

export function formatValue(spec: NumberSpec, value: number): string {
  const text = value.toFixed(decimals(spec.step));
  if (!spec.unit) return text;
  return spec.unit === '×' ? `${text}×` : `${text} ${spec.unit}`;
}
