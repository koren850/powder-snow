/**
 * The large folds of lying snow. From the top of each hill a crease runs down through the snow, slanting back under the
 * side that faces the light. Left of it the snow is bright; right of it a shade begins at once and fades away slowly.
 */
import { clamp } from '../math';
import { CELL } from '../model';
import type { SnowPoint } from './snow-shape';
import type { Theme } from './theme';

const BLUR = 6; // columns to each side over which the top line is averaged, so that only real hills have a crease
const FAINT_RISE = 2; // px that a hill rises above the hollow beside it before its crease begins to show,
const FULL_RISE = 8; // and from which it shows fully
const DEEPEST = 160; // px down that a crease reaches
const SWEEP = 0.7; // of the way back to the hollow before the hill that the crease slants
const MOST_SWEEP = 2; // times its depth that it slants at most
const FADE = 170; // px over which the shade fades away
const OPACITY = 0.1; // of the shade beside the crease: 223 beside 232 in the reference

const EASING = 600; // ms in which a crease that changes at once comes most of the way
const SAME_HILL = 10; // px that a crease or its hollow moves along with the hill; further off is another crease
const UNSEEN = 0.04; // of a crease's strength: a smaller change does not show

export interface Crest {
  x: number;
  top: number;
  depth: number;
  windward: number; // px back to the hollow, or the end of the snow, on the side of the light
  strength: number; // 0..1
}

/** The tops of the hills of one stretch of snow, from the left. */
export function crestsOf(run: readonly SnowPoint[]): Crest[] {
  const height = run.map((_, index) => {
    const near = run.slice(Math.max(0, index - BLUR), index + BLUR + 1);
    return near.reduce((sum, point) => sum - point.top, 0) / near.length;
  });
  /** The lowest column on one side of a peak, before the snow rises above the peak or by `rise` out of a hollow. */
  const lowestBeside = (peak: number, step: -1 | 1, rise = Infinity): number => {
    let lowest = peak;
    for (let index = peak; height[index]! <= Math.min(height[peak]!, height[lowest]! + rise); index += step)
      if (height[index]! < height[lowest]!) lowest = index;
    return lowest;
  };
  return run.flatMap(({ x, top, bottom }, peak) => {
    if (!(height[peak]! > height[peak - 1]! && height[peak]! >= height[peak + 1]!)) return [];
    const rise = height[peak]! - Math.max(height[lowestBeside(peak, -1)]!, height[lowestBeside(peak, 1)]!);
    const strength = clamp((rise - FAINT_RISE) / (FULL_RISE - FAINT_RISE), 0, 1);
    const windward = (peak - lowestBeside(peak, -1, FAINT_RISE)) * CELL;
    return strength > 0 ? [{ x, top, depth: bottom - top, windward, strength }] : [];
  });
}

/**
 * The creases to show `ms` after `shown` was, on their way to `wanted`. The top of a broad hill
 * can pass from one place to another at once; its crease then fades out here and in there, as the whole lee of the hill
 * would blink otherwise. A crease that fades out stays on the snow: much can have fallen while the page was hidden.
 */
export function easeCrests(
  shown: readonly Crest[],
  wanted: readonly Crest[],
  runs: readonly (readonly SnowPoint[])[],
  ms: number,
): Crest[] {
  const like = (crest: Crest, others: readonly Crest[]) =>
    others.find(({ x, windward }) => Math.hypot(x - crest.x, windward - crest.windward) < SAME_HILL);
  const left = Math.exp(-ms / EASING); // of the way that was still to go
  return [
    ...wanted.map((crest) => {
      const missing = crest.strength - (like(crest, shown)?.strength ?? 0);
      return { ...crest, strength: crest.strength - (Math.abs(missing) < UNSEEN ? 0 : missing * left) };
    }),
    ...shown
      .filter((crest) => crest.strength > UNSEEN && !like(crest, wanted))
      .flatMap((crest) => {
        const at = runs.flat().find(({ x }) => x === crest.x);
        return at ? [{ ...crest, top: at.top, depth: at.bottom - at.top, strength: crest.strength * left }] : [];
      }),
  ];
}

/** Shades the lee of every hill. The caller keeps it to snow that is already there. */
export function drawCrests(
  context: CanvasRenderingContext2D,
  crests: readonly Crest[],
  theme: Theme,
  shading: number,
): void {
  context.save();
  for (const { x, top, depth, windward, strength } of crests) {
    const reach = Math.min(DEEPEST, depth);
    const sweep = Math.min(SWEEP * windward, MOST_SWEEP * reach);
    const end = x - sweep;
    // The shade fades square to the line from the top of the crease to where it ends.
    const along = Math.hypot(sweep, reach);
    const [across, down] = [(FADE * reach) / along, (FADE * sweep) / along];
    const fade = context.createLinearGradient(x, top, x + across, top + down);
    fade.addColorStop(0, theme.shade);
    fade.addColorStop(1, `${theme.shade}00`); // the shade is always given as #rrggbb
    context.fillStyle = fade;
    context.globalAlpha = Math.min(1, OPACITY * shading * strength);
    context.beginPath();
    context.moveTo(x, top - 1);
    context.bezierCurveTo(
      x + 0.3 * reach,
      top + 0.25 * reach,
      x + 0.1 * reach,
      top + 0.4 * reach,
      x - 0.4 * sweep,
      top + 0.55 * reach,
    );
    context.quadraticCurveTo(end, top + 0.75 * reach, end + 0.1 * reach, top + reach);
    context.lineTo(end + 0.1 * reach, top + depth + 4);
    context.lineTo(x + 2 * FADE, top + depth + 4);
    context.lineTo(x + 2 * FADE, top - 1);
    context.fill();
  }
  context.restore();
}
