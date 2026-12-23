/** Draws the lying snow. Each surface is painted to its own picture, which is redrawn only when its snow changes. */
import type { Settings, Surface } from '../model';
import { paintSnow, type SnowBrush } from './snow-paint';
import { boundsOf, snowRuns } from './snow-shape';
import { createCanvas, createGrainPattern, createSoftDot } from './textures';
import type { Theme } from './theme';

const MOVING_INTERVAL = 1000 / 30; // ms between repaints while snow slides
const CALM_INTERVAL = 1000 / 10; // ms between repaints while it only grows
const PADDING = 8; // px around the snow, for the rounded ends and the rim

interface Picture {
  canvas: HTMLCanvasElement;
  x: number; // where its corner goes, relative to the surface
  y: number;
  width: number; // px of the page it covers
  height: number;
  version: number;
  paintedAt: number; // ms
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
    brush = { theme, shading, dot: createSoftDot(theme.shade), light: createSoftDot('#ffffff'), grain };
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
    paintSnow(context, runs, using, surface.id, { x, y, width, height });
    return {
      canvas,
      x,
      y,
      width: canvas.width / ratio,
      height: canvas.height / ratio,
      version: field.version,
      paintedAt: performance.now(),
      key,
    };
  }

  function current(surface: Surface, using: SnowBrush, ratio: number): Picture | undefined {
    const field = surface.field!;
    const key = `${surface.width}/${surface.radius}/${field.columns}/${ratio}`;
    const old = pictures.get(surface.id);
    if (old && old.key === key && old.version === field.version) return old;
    const interval = field.awake ? MOVING_INTERVAL : CALM_INTERVAL;
    if (old && old.key === key && performance.now() - old.paintedAt < interval) {
      pending = true;
      return old;
    }
    const picture = paint(surface, using, ratio, key);
    if (picture) pictures.set(surface.id, picture);
    else pictures.delete(surface.id);
    return picture ?? undefined;
  }

  return {
    draw(context, surfaces, theme, settings) {
      const using = brushFor(context, theme, settings.shading);
      const ratio = context.getTransform().a;
      pending = false;
      for (const surface of surfaces) {
        if (!surface.field || !surface.active) continue;
        const picture = current(surface, using, ratio);
        if (picture)
          context.drawImage(
            picture.canvas,
            surface.x + picture.x,
            surface.y + picture.y,
            picture.width,
            picture.height,
          );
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
