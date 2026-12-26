/** A picture of each ball, redrawn only when the ball has turned or grown enough to see. */
import type { Ball } from '../model';
import { traceBall } from './ball-shape';
import { createCanvas, createGrainPattern, createSoftDot } from './textures';
import type { Theme } from './theme';

const MARGIN = 1.12; // room around the radius for the irregular outline
const TURN_STEP = 0.08; // rad; the coarsest step a turn is drawn in
const RIM_STEP = 0.5; // px the rim may jump from one picture to the next; more and a slowly rolling ball ticks round
const SIZE_STEP = 0.5; // px of radius (architecture, section 7)
// Lumps turn with the ball, which is what makes rolling visible: [angle, distance, size], in radii.
const LUMPS = [
  [0.6, 0.5, 0.9],
  [2.9, 0.35, 0.7],
  [4.4, 0.6, 0.6],
] as const;
const LUMP_OPACITY = 0.08;
const SHADE_OPACITY = 0.12; // more and a ball looks grey beside the snow it came from

export interface Sprite {
  canvas: HTMLCanvasElement;
  pixels: number; // of the canvas, each way: asking the canvas itself is slow
  half: number; // px from the centre to each edge
  // What it was drawn with.
  radius: number;
  turn: number; // in steps
  ratio: number;
  shading: number;
}

export function createBallSprites(theme: Theme): {
  spriteFor(ball: Ball, angle: number, ratio: number, shading: number): Sprite;
  forget(alive: ReadonlySet<number>): void;
} {
  const sprites = new Map<number, Sprite>();
  const dot = createSoftDot(theme.shade);
  const grain = createGrainPattern(createCanvas(1, 1).getContext('2d')!, theme.shade);

  /** Light comes from the upper left, whichever way the ball has turned. */
  function shade(context: CanvasRenderingContext2D, radius: number, shading: number): void {
    const gradient = context.createRadialGradient(
      -0.35 * radius,
      -0.4 * radius,
      0,
      -0.1 * radius,
      -0.1 * radius,
      1.25 * radius,
    );
    // The shade is always given as #rrggbb, so its opacity can follow.
    gradient.addColorStop(0, `${theme.shade}00`);
    gradient.addColorStop(0.55, `${theme.shade}08`);
    gradient.addColorStop(1, theme.shade);
    context.globalAlpha = Math.min(1, SHADE_OPACITY * shading);
    context.fillStyle = gradient;
    context.fillRect(-radius * MARGIN, -radius * MARGIN, 2 * radius * MARGIN, 2 * radius * MARGIN);
  }

  function draw(sprite: Sprite, ball: Ball, angle: number): void {
    const { radius, ratio, shading, pixels: size } = sprite;
    sprite.canvas.width = size;
    sprite.canvas.height = size;
    const context = sprite.canvas.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, size / 2, size / 2);

    context.save();
    context.rotate(angle);
    const outline = new Path2D();
    traceBall(outline, ball.seed, radius);
    context.fillStyle = theme.snow;
    context.fill(outline);
    context.globalCompositeOperation = 'source-atop';
    context.globalAlpha = Math.min(1, LUMP_OPACITY * shading);
    for (const [direction, distance, width] of LUMPS) {
      const x = Math.cos(direction + ball.seed) * distance * radius;
      const y = Math.sin(direction + ball.seed) * distance * radius;
      context.drawImage(dot, x - (width * radius) / 2, y - (width * radius) / 2, width * radius, width * radius);
    }
    context.globalAlpha = Math.min(1, shading);
    context.fillStyle = grain;
    context.fillRect(-radius * MARGIN, -radius * MARGIN, 2 * radius * MARGIN, 2 * radius * MARGIN);
    context.restore();

    context.globalCompositeOperation = 'source-atop';
    shade(context, radius, shading);
    if (theme.rim > 0) {
      context.globalAlpha = theme.rim;
      context.rotate(angle);
      context.strokeStyle = theme.shade;
      context.lineWidth = 2;
      context.stroke(outline);
    }
  }

  return {
    spriteFor(ball, angle, ratio, shading) {
      const radius = Math.round(ball.radius / SIZE_STEP) * SIZE_STEP;
      const step = Math.min(TURN_STEP, RIM_STEP / radius);
      const turn = Math.round(angle / step);
      const last = sprites.get(ball.id);
      if (last?.turn === turn && last.radius === radius && last.ratio === ratio && last.shading === shading)
        return last;
      const half = radius * MARGIN;
      const canvas = last?.canvas ?? createCanvas(1, 1);
      const sprite = { canvas, pixels: Math.ceil(2 * half * ratio), half, radius, turn, ratio, shading };
      sprites.set(ball.id, sprite);
      draw(sprite, ball, turn * step);
      return sprite;
    },
    forget(alive) {
      for (const id of sprites.keys()) if (!alive.has(id)) sprites.delete(id);
    },
  };
}
