/** Draws one frame of a world. Reads the world and never changes it. */
import type { Rect } from '../model';
import type { World } from '../world';
import { createBallPainter } from './balls-layer';
import { createDustPainter } from './dust-layer';
import { createParticlePainter } from './particles-layer';
import { drawStreaks } from './streaks-layer';
import { createSnowPainter } from './snow-layer';
import type { Theme } from './theme';

const SHARPEN_EVERY = 200; // ms; a new pixel ratio repaints all snow, too slow for every frame of a dialog that grows open

export interface Renderer {
  resize(width: number, height: number, pixelRatio: number): void;
  setTheme(theme: Theme): void;
  draw(world: World, view: Rect, alpha: number): void;
  destroy(): void;
  readonly animating: boolean; // more frames are needed even if the world is at rest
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
      snow.draw(context, world.scene.surfaces, theme, world.settings, alpha);
      const time = world.reducedMotion ? undefined : world.age;
      const { list, bonds } = world.balls;
      balls.draw(context, list, theme, world.settings, alpha, world.scene.surfaces, time, bonds);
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
