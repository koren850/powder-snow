/** Checks one value against its setting. Wrong kinds throw; numbers out of range are clamped with a warning. */
import { SnowError } from '../errors';
import { clamp } from '../math';
import type { SettingSpec } from './definitions';

// The colour notations a canvas understands: #hex, a colour name, or a colour function.
const COLOR =
  /^(?!(inherit|initial|unset|revert|revert-layer)$)(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]+|(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(.*\))$/i;

const UNRESOLVED = /\b(var|env|attr)\(/i; // a browser accepts these before it knows their value, but a canvas cannot look it up

/** The pattern alone lets any word through, and a browser then paints a misspelled colour black. */
function isColor(value: string): boolean {
  // Looked up this way because a server has no `CSS`, and there the pattern has to do.
  const { CSS } = globalThis as { CSS?: { supports(property: string, value: string): boolean } };
  return COLOR.test(value) && (CSS?.supports('color', value) ?? true);
}

function describe(value: unknown): string {
  if (typeof value === 'string') return `"${value}"`;
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'object' && value !== null) return 'an object';
  return String(value);
}

function invalid(key: string, expected: string, value: unknown): SnowError {
  return new SnowError('invalid-value', `"${key}" expects ${expected}, not ${describe(value)}.`);
}

function checkNumber(key: string, spec: SettingSpec & { type: 'number' }, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(key, 'a finite number', value);
  const clamped = clamp(value, spec.min, spec.max);
  if (clamped !== value) {
    console.warn(`powder-snow: "${key}" goes from ${spec.min} to ${spec.max}, so ${value} became ${clamped}.`);
  }
  return clamped;
}

export function checkValue(key: string, spec: SettingSpec, value: unknown): number | boolean | string {
  switch (spec.type) {
    case 'number':
      return checkNumber(key, spec, value);
    case 'boolean':
      if (typeof value !== 'boolean') throw invalid(key, 'true or false', value);
      return value;
    case 'color':
      if (typeof value === 'string' && UNRESOLVED.test(value)) {
        throw invalid(
          key,
          `a finished colour (read a variable with getComputedStyle(element).getPropertyValue('--name'))`,
          value,
        );
      }
      if (typeof value !== 'string' || (value !== '' && !isColor(value))) {
        throw invalid(key, 'a CSS colour such as "#ffffff", or \'\' to follow the theme', value);
      }
      return value;
    case 'text':
      // Counted in code points, so that one emoji does not count as two characters.
      if (typeof value !== 'string' || [...value].length > spec.maxLength) {
        throw invalid(key, `text of at most ${spec.maxLength} characters`, value);
      }
      return value;
    case 'choice':
      if (typeof value !== 'string' || !spec.choices.includes(value)) {
        throw invalid(key, `one of "${spec.choices.join('", "')}"`, value);
      }
      return value;
  }
}
