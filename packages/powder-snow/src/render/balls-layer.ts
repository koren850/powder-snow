/** Draws balls and snowmen. */
import type { Ball, Settings } from '../model';
import { flatLine } from './ball-shape';
import { createBallSprites } from './ball-sprites';
import { findSnowmen, type Snowman } from './snowman-layout';
import { drawArms, drawFace, drawScarf, isWaving, waveAngle } from './snowman-features';
import type { Theme } from './theme';

/** Where the ball is between its last two steps. */
function between(ball: Ball, alpha: number): { x: number; y: number; angle: number } {
  return {
    x: ball.previousX + (ball.x - ball.previousX) * alpha,
    y: ball.previousY + (ball.y - ball.previousY) * alpha,
    angle: ball.previousAngle + (ball.angle - ball.previousAngle) * alpha,
  };
}

export function createBallPainter(): {
  /** `time` is the world's age in seconds; without it no arm waves. */
  draw(
    context: CanvasRenderingContext2D,
    balls: readonly Ball[],
    theme: Theme,
    settings: Settings,
    alpha: number,
    time?: number,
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
    draw(context, balls, theme, settings, alpha, time) {
      if (!sprites || spriteTheme !== theme) {
        sprites = createBallSprites(theme);
        spriteTheme = theme;
      }
      waving = false;
      const snowmen = findSnowmen(balls);
      // Lower balls first, so that a head lies over its body.
      for (const ball of [...balls].sort((a, b) => a.level - b.level)) {
        drawBall(context, ball, settings, alpha);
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
