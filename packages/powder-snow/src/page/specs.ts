/** Small facts about measured elements. */
import type { SurfaceSpec } from '../model';

/** A computed corner radius ("12px", "50%" or "20px 10px") in px, never more than half the box. */
export function cornerRadius(values: readonly string[], width: number, height: number): number {
  const radii = values.map((value) => {
    const size = parseFloat(value) || 0;
    return value.split(' ')[0]!.endsWith('%') ? (size / 100) * width : size;
  });
  return Math.min(Math.max(0, ...radii), width / 2, height / 2);
}

const KEYS = ['id', 'x', 'y', 'width', 'height', 'radius', 'kind', 'active', 'pinned'] as const;
const NOISE = 0.01; // px; differences this small come from rounding, not from movement

export function sameSpecs(before: readonly SurfaceSpec[], after: readonly SurfaceSpec[]): boolean {
  if (before.length !== after.length) return false;
  return before.every((old, index) =>
    KEYS.every((key) => {
      const value = after[index]![key];
      return typeof value === 'number' ? Math.abs(value - (old[key] as number)) < NOISE : value === old[key];
    }),
  );
}
