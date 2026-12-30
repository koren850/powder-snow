/**
 * Draws the lying snow. Each surface is painted to its own picture, which is redrawn only when its snow has visibly
 * changed, and not at once: painting costs too much to do in every frame. Until then the current shape is drawn over
 * the old picture, so the snow moves at the display rate.
 */
import { columnHeights, heightOf, isHollow, ownHeight } from '../geometry';
import type { Settings, SnowField, Surface } from '../model';
import { crestsOf, drawCrests, easeCrests, type Crest } from './snow-crests';
import { createSnowLight } from './snow-light';
import { paintMovedSnow, paintSnow, shapeOf, strokeRim, type SnowBrush, type SnowShape } from './snow-paint';
import { frontsOf, type Fronts } from './snow-front';
import { boundsOf, snowRuns } from './snow-shape';
import { createCanvas, createGrain } from './textures';
import type { Theme } from './theme';

// ms between repaints while snow slides: 15 a second is enough for folds and grain, as the shape is drawn live.
// Frame times wobble, so the interval stays a little short of four frames at 60 Hz, or it would often wait for a fifth.
const MOVING_INTERVAL = 1000 / 15 - 6;
const CALM_INTERVAL = 1000 / 10; // ms between repaints while it only grows
// px a column must change before the snow is painted again. Falling snow adds less than that in several seconds, and only
// the outline shows it, which is drawn as it is now.
const REPAINT_FROM = 0.25;
const UNSEEN = 0.5; // px by which the snow in front of a ball may stand higher without being drawn
const PADDING = 8; // px around the snow, for the rounded ends and the rim
// px a column may change between two repaints with the light in the picture still looking right: the light is broad and
// faint. Snow that drifts or grows stays far under it; a plough or a hit passes it many times over.
const LIGHT_HOLDS = 3;
// The reference shades its slopes little: most of the shape shows in the creases. This much is left of the slopes' own.
const SLOPE_LIGHT = 0.35;

interface Picture {
  canvas: HTMLCanvasElement;
  x: number; // where its corner goes, relative to the surface
  y: number;
  width: number; // px of the page it covers
  height: number;
  paintedAt: number; // ms
  unlit: boolean; // the light on the slopes is drawn live, as the snow moves fast enough for a painted one to lag
  crests: readonly Crest[]; // the creases as painted,
  easing: boolean; // which are still on their way to where the hills have them
  heights: Float64Array; // of the snow as painted
  shape: SnowShape;
  still: HTMLCanvasElement; // the snow as it is shown while it lies still, for a plain copy
  stillOf: number; // the version of the field that shows
  key: string; // what besides the snow decides how it looks
}

/** A surface's snow as it is drawn in one frame. */
interface Shown {
  surface: Surface;
  field: SnowField;
  picture: Picture | undefined; // unless it is of an earlier size or sharpness
  moved: number; // px by which the snow differs from that picture, where it does so most
  onItsWay: boolean; // between its last two steps
}

/** The snow between its last two steps, as everything that moves is drawn: `alpha` 0 is the earlier one. */
export function between(field: SnowField, alpha: number): SnowField {
  if (alpha >= 1 || field.version === field.versionBefore) return field;
  const depth = new Float64Array(field.columns);
  for (let column = 0; column < field.columns; column++) {
    const before = field.before[column]!;
    depth[column] = before + (heightOf(field, column) - before) * alpha + field.packed[column]! * field.give;
  }
  // These heights have any ball under the snow in them already.
  return { ...field, depth, roof: field.ceiling };
}

/** The snow as seen from the front: filled up where it closes round balls and hides them. */
function closed(shown: SnowField, front: Float64Array, now: SnowField): SnowField {
  const depth = new Float64Array(shown.columns);
  let differs = false;
  for (let column = 0; column < shown.columns; column++) {
    const whole = heightOf(shown, column);
    const height = isHollow(now, column) ? Math.min(whole, ownHeight(now, column), now.ceiling[column]!) : whole;
    differs ||= height < whole || front[column]! > height + UNSEEN;
    depth[column] = Math.max(front[column]!, height) + shown.packed[column]! * shown.give;
  }
  return differs ? { ...shown, depth, roof: shown.ceiling } : shown;
}

function greatestMove(field: SnowField, heights: Float64Array): number {
  let greatest = 0;
  for (let column = 0; column < field.columns; column++) {
    greatest = Math.max(greatest, Math.abs(heightOf(field, column) - heights[column]!));
  }
  return greatest;
}

/** What decides how a surface's snow looks, besides its heights. */
function keyOf({ width, radius, field }: Surface, ratio: number): string {
  return [width, radius, field!.columns, field!.give, field!.hold, ratio].join('/');
}

/** Whether the picture must be painted again, now or later. */
function isOutdated({ field, picture, moved }: Shown): boolean {
  return moved > REPAINT_FROM || picture!.easing || (picture!.unlit && !field.awake);
}

function isDue(shown: Shown): boolean {
  const waited = performance.now() - shown.picture!.paintedAt;
  return isOutdated(shown) && waited >= (shown.field.awake ? MOVING_INTERVAL : CALM_INTERVAL);
}

/**
 * Of the sliding surfaces due a repaint, the one that has waited longest. Only one of them is painted per frame, so
 * that their painting never piles into the same frame; the others are shown moved meanwhile. Snow that has stopped is
 * not queued: an idle page must be finished in one frame.
 */
function nextInTurn(seen: readonly Shown[]): Shown | undefined {
  let next: Shown | undefined;
  for (const shown of seen) {
    if (!shown.picture || !shown.field.awake || !isDue(shown)) continue;
    if (!next || shown.picture.paintedAt < next.picture!.paintedAt) next = shown;
  }
  return next;
}

/** The creases a little after the picture was painted; however late it is, no more than one repaint further. */
function crestsNow(
  { crests, paintedAt }: Picture,
  runs: SnowShape['runs'],
  wanted: readonly Crest[] = runs.flatMap(crestsOf),
): Crest[] {
  return easeCrests(crests, wanted, runs, Math.min(CALM_INTERVAL, performance.now() - paintedAt));
}

export function createSnowPainter(): {
  /** `alpha` is how far the time is from the last step but one to the last. */
  draw(
    context: CanvasRenderingContext2D,
    surfaces: readonly Surface[],
    theme: Theme,
    settings: Settings,
    alpha?: number,
    fronts?: Fronts,
  ): void;
  readonly pending: boolean; // a change is waiting for its turn to be painted
} {
  const pictures = new Map<number, Picture>();
  let brush: SnowBrush | null = null;
  let pending = false;

  function brushFor(theme: Theme, shading: number): SnowBrush {
    if (brush && brush.theme === theme && brush.shading === shading) return brush;
    pictures.clear();
    const lightSlopes = createSnowLight(theme, SLOPE_LIGHT * shading);
    brush = {
      theme,
      shading,
      grain: createGrain(theme.shade),
      light(context, runs, crests) {
        lightSlopes(context, runs);
        drawCrests(context, crests, theme, shading);
      },
    };
    return brush;
  }

  function paint(
    { surface, field, moved, picture }: Shown,
    using: SnowBrush,
    { a: ratio, e, f }: DOMMatrix,
  ): Picture | undefined {
    const runs = snowRuns(field, surface.id, surface.kind);
    const bounds = boundsOf(runs);
    if (!bounds) return undefined;
    // Its corner is a corner of a pixel of the screen, or its edge would blur, and twitch at each change.
    const snap = (at: number, from: number) => (Math.floor(at * ratio + from) - from) / ratio;
    const x = snap(bounds.left - PADDING, surface.x * ratio + e);
    const y = snap(bounds.top - PADDING, surface.y * ratio + f);
    const canvas = pictures.get(surface.id)?.canvas ?? createCanvas(1, 1);
    // Setting a size also wipes the canvas.
    canvas.width = Math.ceil((bounds.right + PADDING - x) * ratio);
    canvas.height = Math.ceil((bounds.bottom + PADDING - y) * ratio);
    const context = canvas.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, -x * ratio, -y * ratio);
    const shape = shapeOf(runs);
    const unlit = field.awake && using.shading > 0 && moved > LIGHT_HOLDS;
    const wanted = runs.flatMap(crestsOf);
    const crests = picture ? crestsNow(picture, runs, wanted) : wanted;
    paintSnow(context, shape, using, unlit, crests);
    return {
      canvas,
      x,
      y,
      width: canvas.width / ratio,
      height: canvas.height / ratio,
      paintedAt: performance.now(),
      unlit,
      crests,
      easing: crests.some(({ strength }, i) => strength !== wanted[i]?.strength),
      heights: columnHeights(field),
      shape,
      still: pictures.get(surface.id)?.still ?? createCanvas(1, 1),
      stillOf: NaN,
      key: keyOf(surface, ratio),
    };
  }

  function look(surface: Surface, front: Float64Array | undefined, alpha: number, ratio: number): Shown {
    const now = between(surface.field!, alpha);
    const field = front ? closed(now, front, surface.field!) : now;
    const last = pictures.get(surface.id);
    const picture = last?.key === keyOf(surface, ratio) ? last : undefined;
    return {
      surface,
      field,
      picture,
      moved: picture ? greatestMove(field, picture.heights) : 0,
      onItsWay: now !== surface.field,
    };
  }

  function show(context: CanvasRenderingContext2D, shown: Shown, using: SnowBrush, ratio: number): void {
    const { surface, field, moved } = shown;
    const picture = pictures.get(surface.id)!;
    const { x, y, width, height, still } = picture;
    context.save();
    context.translate(surface.x, surface.y);
    // Snow at rest changes twice a second, as it grows, and is put together only then.
    const isStill = field === surface.field && !field.awake && !picture.unlit && moved <= REPAINT_FROM;
    if (isStill && picture.stillOf !== field.version) {
      picture.stillOf = field.version;
      still.width = picture.canvas.width;
      still.height = picture.canvas.height;
      const own = still.getContext('2d')!;
      own.setTransform(ratio, 0, 0, ratio, -x * ratio, -y * ratio);
      drawLive(own, shown, picture, using);
    }
    if (isStill) context.drawImage(still, x, y, width, height);
    else drawLive(context, shown, picture, using);
    context.restore();
  }

  function drawLive(
    context: CanvasRenderingContext2D,
    { surface, field, moved }: Shown,
    picture: Picture,
    using: SnowBrush,
  ): void {
    const shape = moved > 0 ? shapeOf(snowRuns(field, surface.id, surface.kind)) : picture.shape;
    const distance = moved === 0 ? 'none' : moved > REPAINT_FROM ? 'far' : 'little';
    const crests = picture.unlit ? crestsNow(picture, shape.runs) : [];
    paintMovedSnow(context, shape, using, picture, distance, crests);
    strokeRim(context, shape, using.theme);
  }

  return {
    draw(context, surfaces, theme, settings, alpha = 1, fronts = frontsOf(surfaces)) {
      const using = brushFor(theme, settings.shading);
      const transform = context.getTransform();
      const ratio = transform.a;
      const seen = surfaces
        .filter(({ field, active }) => field && active)
        .map((surface) => look(surface, fronts.get(surface), alpha, ratio));
      const turn = nextInTurn(seen);
      pending = false;
      for (const shown of seen) {
        const { surface, field, picture } = shown;
        // Without a picture that fits there is nothing to show, so it is painted at once.
        if (!picture || (isDue(shown) && (!field.awake || shown === turn))) {
          const painted = paint(shown, using, transform);
          if (painted) pictures.set(surface.id, painted);
          else pictures.delete(surface.id);
          shown.picture = painted;
          shown.moved = 0;
        }
        if (!shown.picture) continue;
        show(context, shown, using, ratio);
        pending ||= isOutdated(shown) || shown.onItsWay;
      }
      for (const id of pictures.keys()) {
        if (!surfaces.some((surface) => surface.id === id)) pictures.delete(id);
      }
    },
    get pending() {
      return pending;
    },
  };
}
