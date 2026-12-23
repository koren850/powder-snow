/** Draws balls and snowmen. */
import { CELL, type Ball, type Bond, type Settings, type Surface } from '../model';
import { flatLine } from './ball-shape';
import { createBallSprites } from './ball-sprites';
import { findSnowmen, type Snowman } from './snowman-layout';
import { drawArms, drawFace, drawScarf, isWaving, waveAngle } from './snowman-features';
import type { Theme } from './theme';

const FOOTING_WIDTH = 0.85; // half the width of the snow over a resting ball's foot, in radii
const FOOTING_HEIGHT = 0.15; // how far up the ball it reaches, in radii
const FOOTING_DEPTH = 2; // px of snow under which there is nothing to sit in
const SETTLED_FLAT = 0.08; // the flatness of a ball that has fully settled

/** Where the ball is between its last two steps. */
function between(ball: Ball, alpha: number): { x: number; y: number; angle: number } {
  return {
    x: ball.previousX + (ball.x - ball.previousX) * alpha,
    y: ball.previousY + (ball.y - ball.previousY) * alpha,
    angle: ball.previousAngle + (ball.angle - ball.previousAngle) * alpha,
  };
}

/**
 * Snow drawn over the foot of a ball at rest, so that it sits in the snow and does not look cut off on top of it.
 * The mound comes in as the ball settles.
 */
function drawFooting(context: CanvasRenderingContext2D, ball: Ball, surface: Surface, theme: Theme): void {
  const settled = Math.min(1, ball.flat / SETTLED_FLAT);
  const field = surface.field;
  if (!field || settled <= 0 || ball.level !== 1) return;
  const half = FOOTING_WIDTH * ball.radius;
  const sole = ball.y + ball.radius * (1 - ball.flat);
  const topAt = (x: number) => {
    const column = Math.floor((x - surface.x - field.start) / CELL);
    const depth = field.depth[column] ?? 0;
    return depth < FOOTING_DEPTH ? null : surface.y + field.base[column]! - depth;
  };
  const left = topAt(ball.x - half);
  const right = topAt(ball.x + half);
  if (left === null || right === null || topAt(ball.x) === null) return;
  const height = FOOTING_HEIGHT * ball.radius * settled;
  // The top of the mound, from the snow on the left to the snow on the right.
  const top = new Path2D();
  top.moveTo(ball.x - half, left + 1);
  top.quadraticCurveTo(ball.x - 0.6 * half, sole - height * 2, ball.x, sole - height * 0.5);
  top.quadraticCurveTo(ball.x + 0.6 * half, sole - height * 1.6, ball.x + half, right + 1);
  const mound = new Path2D(top);
  mound.quadraticCurveTo(ball.x, sole + height * 2, ball.x - half, left + 1);
  context.fillStyle = theme.snow;
  context.fill(mound);
  if (theme.rim <= 0) return;
  // On a light page the mound needs the same soft edge as the snow around it, or it reads as a sticker.
  context.save();
  context.globalAlpha = theme.rim;
  context.strokeStyle = theme.shade;
  context.lineWidth = 1;
  context.stroke(top);
  context.restore();
}

export function createBallPainter(): {
  /** `time` is the world's age in seconds; without it no arm waves. */
  draw(
    context: CanvasRenderingContext2D,
    balls: readonly Ball[],
    theme: Theme,
    settings: Settings,
    alpha: number,
    surfaces: readonly Surface[],
    time?: number,
    bonds?: readonly Bond[],
  ): void;
  readonly waving: boolean;
} {
  let sprites: ReturnType<typeof createBallSprites> | null = null;
  let spriteTheme: Theme | null = null;
  const appeared = new Map<number, number>(); // head id to the time its face appeared
  let waving = false;

  function drawBall(context: CanvasRenderingContext2D, ball: Ball, settings: Settings, alpha: number): void {
    const { x, y, angle } = between(ball, alpha);
    const sprite = sprites!.spriteFor(ball, angle, context.getTransform().a, settings.shading);
    // Cutting the picture off below is what makes a resting ball flat.
    const shown = Math.min(1, (sprite.half + flatLine(ball) * ball.radius) / (2 * sprite.half));
    const size = 2 * sprite.half;
    context.drawImage(
      sprite.canvas,
      0,
      0,
      sprite.canvas.width,
      sprite.canvas.height * shown,
      x - sprite.half,
      y - sprite.half,
      size,
      size * shown,
    );
  }

  function drawSnowman(
    context: CanvasRenderingContext2D,
    snowman: Snowman,
    theme: Theme,
    alpha: number,
    time: number | undefined,
  ): void {
    const head = between(snowman.head, alpha);
    const body = between(snowman.body, alpha);
    const tilt = Math.atan2(head.x - body.x, body.y - head.y);
    if (time !== undefined && !appeared.has(snowman.head.id)) appeared.set(snowman.head.id, time);
    const age = time === undefined ? Infinity : time - appeared.get(snowman.head.id)!;
    waving ||= isWaving(age);

    context.save();
    context.translate(body.x, body.y);
    context.rotate(tilt);
    drawArms(context, snowman.body.radius, waveAngle(age));
    context.restore();

    context.save();
    context.translate(head.x, head.y);
    context.rotate(tilt);
    if (snowman.balls >= 3) drawScarf(context, snowman.head.radius, theme);
    drawFace(context, snowman.head.radius, theme);
    context.restore();
  }

  return {
    draw(context, balls, theme, settings, alpha, surfaces, time, bonds) {
      if (!sprites || spriteTheme !== theme) {
        sprites = createBallSprites(theme);
        spriteTheme = theme;
      }
      waving = false;
      const snowmen = findSnowmen(balls, bonds);
      // Lower balls first, so that a head lies over its body.
      for (const ball of [...balls].sort((a, b) => a.level - b.level)) {
        drawBall(context, ball, settings, alpha);
        const surface = surfaces.find((candidate) => candidate.id === ball.support);
        if (surface) drawFooting(context, ball, surface, theme);
      }
      if (settings.snowmanFace) {
        for (const snowman of snowmen) drawSnowman(context, snowman, theme, alpha, time);
      }
      const alive = new Set(balls.map((ball) => ball.id));
      sprites.forget(alive);
      for (const id of appeared.keys()) if (!alive.has(id)) appeared.delete(id);
    },
    get waving() {
      return waving;
    },
  };
}
