/** Small number helpers. All randomness in the simulation comes from here, so that a seed repeats it exactly. */

export function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** 0 below `low`, 1 above `high`, and a gentle S-curve between them. */
export function smoothstep(low: number, high: number, value: number): number {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}

/** A fixed number 0..1 that goes with `value`: the same each time, and unlike that of its neighbours. */
export function chanceOf(value: number): number {
  return Math.abs(value * 7919.37) % 1;
}

/** A repeatable stream of numbers from 0 up to, but not including, 1 (the "mulberry32" generator). */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The fixed random value, -1..1, at one whole number. */
function valueAt(seed: number, index: number): number {
  let hash = Math.imul(index ^ Math.imul(seed, 0x9e3779b1), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (((hash ^ (hash >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
}

/** Smooth randomness along a line, -1..1. It changes over a distance of about 1 in `x`. */
export function noise(seed: number, x: number): number {
  const index = Math.floor(x);
  const from = valueAt(seed, index);
  const to = valueAt(seed, index + 1);
  return from + (to - from) * smoothstep(0, 1, x - index);
}

/** The same angle between -π and π. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
