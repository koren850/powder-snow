/**
 * Draws the lying snow. Each surface is painted to its own picture, which is redrawn only when its snow changes, and
 * not at once: painting costs too much to do in every frame. Until then the current shape is drawn over the old picture,
 * so the snow moves at the display rate.
 */
import { heightOf } from '../geometry';
import type { Settings, SnowField, Surface } from '../model';
import { createSnowLight } from './snow-light';
import { paintMovedSnow, paintSnow, type SnowBrush } from './snow-paint';
import { boundsOf, snowRuns } from './snow-shape';
import { createCanvas, createGrainPattern, createSoftDot } from './textures';
import type { Theme } from './theme';

// ms between repaints while snow slides: 15 a second is enough for folds and grain, as the shape is drawn live.
// Frame times wobble, so the interval stays a little short of four frames at 60 Hz, or it would often wait for a fifth.
const MOVING_INTERVAL = 1000 / 15 - 6;
const CALM_INTERVAL = 1000 / 10; // ms between repaints while it only grows
const PADDING = 8; // px around the snow, for the rounded ends and the rim
// px a column may change between two repaints with the light in the picture still looking right: the light is broad and
// faint. Snow that drifts or grows stays far under it; a plough or a hit passes it many times over.
const LIGHT_HOLDS = 3;

interface Picture {
  canvas: HTMLCanvasElement;
  x: number; // where its corner goes, relative to the surface
  y: number;
  width: number; // px of the page it covers
  height: number;
  version: number;
  paintedAt: number; // ms
  rimless: boolean; // painted to be moved: the rim is then drawn live
  unlit: boolean; // and so is the light on the slopes, while the snow moves fast enough for a painted one to lag
  heights: Float64Array; // of the snow as painted
  key: string; // what besides the snow decides how it looks
}

export function createSnowPainter(): {
  draw(context: CanvasRenderingContext2D, surfaces: readonly Surface[], theme: Theme, settings: Settings): void;
  readonly pending: boolean; // a change is waiting for its turn to be painted
} {
  const pictures = new Map<number, Picture>();
  let brush: SnowBrush | null = null;
  let pending = false;

  function brushFor(context: CanvasRenderingContext2D, theme: Theme, shading: number): SnowBrush {
    if (brush && brush.theme === theme && brush.shading === shading) return brush;
    const grain = createGrainPattern(context, theme.shade);
    pictures.clear();
    const light = createSnowLight(theme, shading);
    brush = { theme, shading, dot: createSoftDot(theme.shade), white: createSoftDot('#ffffff'), grain, light };
    return brush;
  }

  function paint(surface: Surface, using: SnowBrush, ratio: number, key: string): Picture | null {
    const field = surface.field!;
    const runs = snowRuns(field, surface.id, surface.kind);
    const bounds = boundsOf(runs);
    if (!bounds) return null;
    const x = Math.floor(bounds.left) - PADDING;
    const y = Math.floor(bounds.top) - PADDING;
    const width = Math.ceil(bounds.right) + PADDING - x;
    const height = Math.ceil(bounds.bottom) + PADDING - y;
    const canvas = pictures.get(surface.id)?.canvas ?? createCanvas(1, 1);
    // Setting a size also wipes the canvas.
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    const context = canvas.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, -x * ratio, -y * ratio);
    const rimless = field.awake && using.theme.rim > 0;
    const before = fitting(surface, ratio);
    const unlit = field.awake && using.shading > 0 && before !== undefined && hasMoved(field, before);
    paintSnow(context, runs, using, surface.id, { x, y, width, height }, { rimless, unlit });
    return {
      canvas,
      x,
      y,
      width: canvas.width / ratio,
      height: canvas.height / ratio,
      version: field.version,
      paintedAt: performance.now(),
      rimless,
      unlit,
      heights: field.depth.map((_, column) => heightOf(field, column)),
      key,
    };
  }

  function keyOf(surface: Surface, ratio: number): string {
    return `${surface.width}/${surface.radius}/${surface.field!.columns}/${ratio}`;
  }

  /** The surface's picture if it still fits: not one of an earlier size or sharpness. */
  function fitting(surface: Surface, ratio: number): Picture | undefined {
    const picture = pictures.get(surface.id);
    return picture?.key === keyOf(surface, ratio) ? picture : undefined;
  }

  function hasMoved(field: SnowField, { heights }: Picture): boolean {
    return heights.some((then, column) => Math.abs(heightOf(field, column) - then) > LIGHT_HOLDS);
  }

  /** Whether a picture is out of date and has waited long enough to be painted again. */
  function isDue(field: SnowField, picture: Picture): boolean {
    if (picture.version === field.version && !((picture.rimless || picture.unlit) && !field.awake)) return false;
    return performance.now() - picture.paintedAt >= (field.awake ? MOVING_INTERVAL : CALM_INTERVAL);
  }

  /**
   * Of the sliding surfaces due a repaint, the one that has waited longest. Only one of them is painted per frame, so
   * that their painting never piles into the same frame; the others are shown moved meanwhile. Snow that has stopped
   * is not queued: an idle page must be finished in one frame.
   */
  function nextInTurn(surfaces: readonly Surface[], ratio: number): number | null {
    let id: number | null = null;
    let oldest = Infinity;
    for (const surface of surfaces) {
      if (!surface.field?.awake || !surface.active) continue;
      const picture = fitting(surface, ratio);
      if (picture && picture.paintedAt < oldest && isDue(surface.field, picture)) {
        oldest = picture.paintedAt;
        id = surface.id;
      }
    }
    return id;
  }

  /** A surface with no fitting picture has nothing to show, so it is painted at once. */
  function current(surface: Surface, using: SnowBrush, ratio: number, turn: number | null): Picture | undefined {
    const field = surface.field!;
    const old = fitting(surface, ratio);
    if (old && !(isDue(field, old) && (!field.awake || surface.id === turn))) return old;
    const picture = paint(surface, using, ratio, keyOf(surface, ratio));
    if (picture) pictures.set(surface.id, picture);
    else pictures.delete(surface.id);
    return picture ?? undefined;
  }

  function show(context: CanvasRenderingContext2D, surface: Surface, using: SnowBrush, picture: Picture): void {
    const field = surface.field!;
    const moved = picture.version !== field.version || picture.rimless || picture.unlit;
    context.save();
    context.translate(surface.x, surface.y);
    if (moved) {
      paintMovedSnow(context, snowRuns(field, surface.id, surface.kind), using, picture);
      // Snow still sliding keeps the frames coming by itself; snow that has stopped must still be painted in.
      pending ||= picture.version !== field.version || !field.awake;
    } else {
      context.drawImage(picture.canvas, picture.x, picture.y, picture.width, picture.height);
    }
    context.restore();
  }

  return {
    draw(context, surfaces, theme, settings) {
      const using = brushFor(context, theme, settings.shading);
      const ratio = context.getTransform().a;
      pending = false;
      const turn = nextInTurn(surfaces, ratio);
      for (const surface of surfaces) {
        if (!surface.field || !surface.active) continue;
        const picture = current(surface, using, ratio, turn);
        if (picture) show(context, surface, using, picture);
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
