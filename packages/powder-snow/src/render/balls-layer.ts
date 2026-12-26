/** Draws balls and snowmen. */
import type { Ball, Bond, Rect, Settings, Surface } from '../model';
import { createContactShadows, gapBelow, type Contact } from './ball-contact';
import { flatLine } from './ball-shape';
import { createBallSprites } from './ball-sprites';
import { drawFooting } from './footing';
import { outOfSnow, ROOM_FOR_ARMS } from './out-of-snow';
import { findSnowmen } from './snowman-layout';
import { drawArms, drawFace, drawScarf, isWaving, waveAngle } from './snowman-features';
import type { Fronts } from './snow-front';
import type { Theme } from './theme';
import { uprightOf, Wardrobe, type Worn } from './worn';

const OVERLAP = 0.5; // px that a flat foot is drawn into what holds it: edge to edge, a dark line showed between them
const TILT_SEEN = 0.03; // rad of rocking under which the flat is drawn level

/** Where the ball is between its last two steps. */
function between(ball: Ball, alpha: number): { x: number; y: number; angle: number } {
  return {
    x: ball.previousX + (ball.x - ball.previousX) * alpha,
    y: ball.previousY + (ball.y - ball.previousY) * alpha,
    angle: ball.previousAngle + (ball.angle - ball.previousAngle) * alpha,
  };
}

function isInView({ y, radius }: Ball, view: Rect): boolean {
  const reach = ROOM_FOR_ARMS * radius;
  return y + reach > view.y && y - reach < view.y + view.height;
}

export function createBallPainter(): {
  /** `time` is the world's age in seconds; without it no arm waves. */
  draw(
    context: CanvasRenderingContext2D,
    balls: readonly Ball[],
    theme: Theme,
    settings: Settings,
    alpha: number,
    view: Rect,
    surfaces: readonly Surface[], // those that show
    fronts: Fronts,
    time?: number,
    bonds?: readonly Bond[],
  ): void;
  readonly waving: boolean;
} {
  let sprites: ReturnType<typeof createBallSprites> | null = null;
  let spriteTheme: Theme | null = null;
  let drawShadows: ReturnType<typeof createContactShadows> | null = null;
  const wardrobe = new Wardrobe();
  let waving = false;

  function drawBall(
    context: CanvasRenderingContext2D,
    ball: Ball,
    ratio: number,
    settings: Settings,
    alpha: number,
  ): void {
    const { x, y, angle } = between(ball, alpha);
    const sprite = sprites!.spriteFor(ball, angle, ratio, settings.shading);
    // A stack that rocks takes the flat under it along: the cut turns about the ball's middle.
    const tilted = Math.abs(ball.flatTurn) > TILT_SEEN && ball.flat > 0;
    if (tilted) {
      context.save();
      context.translate(x, y);
      context.rotate(ball.flatTurn);
      const below = flatLine(ball) * ball.radius;
      const clip = new Path2D();
      clip.rect(-sprite.half, -sprite.half, 2 * sprite.half, sprite.half + below);
      context.clip(clip);
      context.rotate(-ball.flatTurn);
      context.drawImage(sprite.canvas, -sprite.half, -sprite.half, 2 * sprite.half, 2 * sprite.half);
      context.restore();
      return;
    }
    // Cutting the picture off below is what makes a resting ball flat.
    const shown = Math.min(1, (sprite.half + flatLine(ball) * ball.radius + OVERLAP) / (2 * sprite.half));
    const size = 2 * sprite.half;
    context.drawImage(
      sprite.canvas,
      0,
      0,
      sprite.pixels,
      sprite.pixels * shown,
      x - sprite.half,
      y - sprite.half,
      size,
      size * shown,
    );
  }

  function drawWorn(
    context: CanvasRenderingContext2D,
    worn: Worn,
    theme: Theme,
    alpha: number,
    time: number | undefined,
    open: Path2D | null,
  ): void {
    const { x, y } = between(worn.ball, alpha);
    const age = time === undefined ? Infinity : time - worn.appeared;
    context.save();
    if (open) context.clip(open);
    context.globalAlpha = worn.opacity;
    context.translate(x, y);
    context.rotate(uprightOf(worn));
    if (worn.part === 'arms') {
      waving ||= isWaving(age);
      drawArms(context, worn.ball.radius, waveAngle(age));
    } else {
      if (worn.scarf) drawScarf(context, worn.ball.radius, theme);
      drawFace(context, worn.ball.radius, theme);
    }
    context.restore();
  }

  return {
    draw(context, balls, theme, settings, alpha, view, surfaces, fronts, time, bonds) {
      if (!sprites || spriteTheme !== theme) {
        sprites = createBallSprites(theme);
        drawShadows = createContactShadows(theme);
        spriteTheme = theme;
      }
      waving = false;
      const worn = settings.snowmanFace ? wardrobe.dress(findSnowmen(balls, bonds), balls, bonds ?? [], time) : [];
      // Lower balls first, so that a head lies over its body.
      const ordered = balls.filter((ball) => isInView(ball, view)).sort((a, b) => a.level - b.level);
      let contacts: Contact[] = [];
      const ratio = context.getTransform().a;
      for (const [index, ball] of ordered.entries()) {
        const open = outOfSnow(ball, fronts);
        if (open) {
          context.save();
          context.clip(open);
          drawBall(context, ball, ratio, settings, alpha);
          context.restore();
        } else {
          contacts.push({ ...between(ball, alpha), radius: ball.radius, gap: gapBelow(ball, balls, surfaces) });
          drawBall(context, ball, ratio, settings, alpha);
          const surface = surfaces.find((candidate) => candidate.id === ball.support);
          if (surface) drawFooting(context, ball, surface, theme);
        }
        // Over balls, mounds and snow alike: the underside of a ball and what lies close below are both in its shade.
        // One level at a time, so that a head shades its body and the body does not paint over that shade.
        if (ordered[index + 1]?.level !== ball.level) {
          drawShadows!(context, contacts, settings.shading);
          contacts = [];
        }
      }
      // All the arms first, so that a face is never behind one.
      for (const part of ['arms', 'face'] as const) {
        for (const one of worn) {
          if (one.part === part) drawWorn(context, one, theme, alpha, time, outOfSnow(one.ball, fronts));
        }
      }
      waving ||= settings.snowmanFace && wardrobe.changing;
      sprites.forget(new Set(balls.map((ball) => ball.id)));
    },
    get waving() {
      return waving;
    },
  };
}
