/** Checks what was passed to createSnow, addBall and addSnowman (architecture, section 2.2). */
import { SnowError, didYouMean } from '../errors';
import { clamp } from '../math';

export type OptionKind = 'string' | 'number' | 'boolean' | 'element' | 'elements' | 'object' | 'target' | 'vector';

const EXPECTED: Record<OptionKind, string> = {
  string: 'text',
  number: 'a finite number',
  boolean: 'true or false',
  element: 'a CSS selector or an element',
  elements: 'a CSS selector, an element, or a list of them',
  object: 'an object',
  target: 'a CSS selector or an element',
  vector: 'an object with finite numbers x and y',
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** On a server there are no elements, so anything that looks like one cannot be told apart from a mistake. */
const isElement = (value: unknown) => typeof Element !== 'undefined' && value instanceof Element;
const isSelectorOrElement = (value: unknown) => typeof value === 'string' || isElement(value);

/** The page is searched again and again, so what can be looped over only once, such as `map.values()`, is no list. */
const isList = (value: unknown): value is Iterable<unknown> =>
  typeof value === 'object' && value !== null && Symbol.iterator in value && !('next' in value);

const CHECKS: Record<OptionKind, (value: unknown) => boolean> = {
  string: (value) => typeof value === 'string',
  number: (value) => Number.isFinite(value),
  boolean: (value) => typeof value === 'boolean',
  element: isSelectorOrElement,
  elements: (value) => isSelectorOrElement(value) || (isList(value) && [...value].every(isSelectorOrElement)),
  object: isObject,
  target: isSelectorOrElement,
  vector: (value) => isObject(value) && Number.isFinite(value.x) && Number.isFinite(value.y),
};

/** Throws for an unknown name or a value of the wrong kind. A key set to `undefined` counts as not there. */
export function checkOptions(label: string, options: unknown, kinds: Record<string, OptionKind>): void {
  if (options === undefined) return;
  if (!isObject(options)) throw new SnowError('invalid-value', `"${label}" expects an object.`);
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(kinds, key)) {
      throw new SnowError(
        'unknown-option',
        `there is no option "${key}" in ${label}. ${didYouMean(key, Object.keys(kinds))}`,
      );
    }
    const kind = kinds[key]!;
    if (value !== undefined && !CHECKS[kind](value)) {
      throw new SnowError('invalid-value', `"${key}" expects ${EXPECTED[kind]}.`);
    }
  }
}

/** A number outside its range is brought inside it, with a warning. */
export function inRange(key: string, value: number, min: number, max: number): number {
  const clamped = clamp(value, min, max);
  if (clamped !== value)
    console.warn(`powder-snow: "${key}" goes from ${min} to ${max}, so ${value} became ${clamped}.`);
  return clamped;
}
