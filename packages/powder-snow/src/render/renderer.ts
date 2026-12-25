/** Draws one frame of a world. Reads the world and never changes it. */
import { highestOf } from '../geometry';
import type { Rect, Surface } from '../model';
import type { World } from '../world';
import { createBallPainter } from './balls-layer';
import { createDustPainter } from './dust-layer';
import { createParticlePainter } from './particles-layer';
import { frontsOf } from './snow-front';
import { drawStreaks } from './streaks-layer';
import { createSnowPainter } from './snow-layer';
import type { Theme } from './theme';

const SHARPEN_EVERY = 200; // ms; a new pixel ratio repaints all snow, too slow for every frame of a dialog that grows open

const TALLEST = 600; // px, far above what lies on any element with its balls
const PAST_THE_SNOW = 20; // px at most that its rounded ends and their shade go on

export interface Renderer {
  resize(width: number, height: number, pixelRatio: number): void;
  setTheme(theme: Theme): void;
  draw(world: World, view: Rect, alpha: number): void;
  destroy(): void;
  readonly animating: boolean; // more frames are needed even if the world is at rest
}

/** Whether any snow of a surface can be in view: a long page has hundreds of elements that are not. */
export function shows(surface: Surface, view: Rect): boolean {
  if (!surface.active || surface.y + surface.radius + PAST_THE_SNOW < view.y) return false;
  if (surface.x - PAST_THE_SNOW > view.x + view.width || surface.x + surface.width + PAST_THE_SNOW < view.x)
    return false;
  // No snow on an element is that tall, so one further down need not be measured. The ground's can be.
  if (surface.kind !== 'ground' && surface.y - TALLEST > view.y + view.height) return false;
  return highestOf(surface) - PAST_THE_SNOW < view.y + view.height;
}

/** Returns null when the browser cannot give a 2d canvas. */
export function createRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const snow = createSnowPainter();
  const balls = createBallPainter();
  const particles = createParticlePainter();
  const drawDust = createDustPainter();
  let theme: Theme | null = null;
  let ratio = 1;
  let wantedRatio = 1;
  let sharpenedAt = -Infinity;

  return {
    resize(width, height, pixelRatio) {
      wantedRatio = pixelRatio;
      if (ratio !== wantedRatio && performance.now() - sharpenedAt >= SHARPEN_EVERY) {
        ratio = wantedRatio;
        sharpenedAt = performance.now();
      }
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      // Setting a canvas size clears it and reallocates, so only do it when it changed.
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
    },
    setTheme(next) {
      theme = next;
    },
    draw(world, view, alpha) {
      if (!theme) return;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(ratio, 0, 0, ratio, -view.x * ratio, -view.y * ratio);
      particles.drawLumps(context, world.grains, theme, alpha);
      const surfaces = world.scene.surfaces.filter((surface) => shows(surface, view));
      const fronts = frontsOf(surfaces);
      snow.draw(context, surfaces, theme, world.settings, alpha, fronts);
      const time = world.reducedMotion ? undefined : world.age;
      const { list, bonds } = world.balls;
      balls.draw(context, list, theme, world.settings, alpha, view, surfaces, fronts, time, bonds);
      drawStreaks(context, world.streaks, theme, alpha);
      particles.draw(context, world.flakes, world.grains, theme, world.settings, alpha);
      drawDust(context, world.dust, theme, alpha);
    },
    destroy() {
      canvas.width = 0;
      canvas.height = 0;
    },
    get animating() {
      return snow.pending || balls.waving || ratio !== wantedRatio;
    },
  };
}
