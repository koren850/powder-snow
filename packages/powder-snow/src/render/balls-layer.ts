/** Draws balls and snowmen. */
import { heightOf, lyingOn } from '../geometry';
import { CELL, type Ball, type Bond, type Settings, type SnowField, type Surface } from '../model';
import { createContactShadows, gapBelow, type Contact } from './ball-contact';
import { flatLine } from './ball-shape';
import { createBallSprites } from './ball-sprites';
import { findSnowmen } from './snowman-layout';
import { drawArms, drawFace, drawScarf, isWaving, waveAngle } from './snowman-features';
import type { Theme } from './theme';
import { uprightOf, Wardrobe, type Worn } from './worn';

const FOOTING_WIDTH = 0.85; // half the width of the snow over a resting ball's foot, in radii
const FOOTING_HEIGHT = 0.12; // how far up the ball it reaches, in radii
const FOOTING_EDGE = 0.3; // share of its width, at each side, over which its outline fades out towards the ball
const FOOTING_DEPTH = 2; // px of snow under which there is nothing to sit in
const TILT_SEEN = 0.03; // rad of rocking under which the flat is drawn level
const SMOOTHED = 2; // columns to each side that the drawn top of the snow takes in (snow-shape.ts)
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
  // A ball that has packed the snow under it sits in its own hollow, which holds it without a mound.
  if (field.yields > 0 && (field.firm[Math.floor((ball.x - surface.x - field.start) / CELL)] ?? 0) > 0) return;
  const topAt = (x: number) => {
    const column = Math.floor((x - surface.x - field.start) / CELL);
    const depth = column >= 0 && column < field.columns ? heightOf(field, column) : 0;
    return depth < FOOTING_DEPTH ? null : surface.y + field.base[column]! - depth;
  };
  const leftTop = topAt(ball.x - half);
  const rightTop = topAt(ball.x + half);
  if (leftTop === null || rightTop === null || topAt(ball.x) === null) return;
  // Snow standing higher beside the ball lies behind it: the mound ends at the ball's own outline.
  const outline = ball.y + Math.sqrt(1 - FOOTING_WIDTH ** 2) * ball.radius;
  const left = Math.max(leftTop, outline);
  const right = Math.max(rightTop, outline);
  const height = FOOTING_HEIGHT * ball.radius * settled;
  // The top of the mound, one low curve from the snow on the left to the snow on the right. The two handles make up
  // three quarters of a curve's middle and its ends the rest, so this lays the middle `height` above the sole.
  const crest = (sole - height - (left + right) / 8) / 0.75;
  const top = new Path2D();
  top.moveTo(ball.x - half, left + 1);
  top.bezierCurveTo(ball.x - 0.5 * half, crest, ball.x + 0.5 * half, crest, ball.x + half, right + 1);
  const mound = new Path2D(top);
  // Its underside passes just below the ball, however high the two ends are.
  mound.quadraticCurveTo(ball.x, 2 * (sole + height) - (left + right) / 2, ball.x - half, left + 1);
  context.fillStyle = theme.snow;
  context.fill(mound);
  if (theme.rim <= 0) return;
  // On a light page the mound runs out of the soft edge of the snow beside it. In front of the ball, where a line would
  // be read as part of the ball, there is none.
  const clear = `${theme.shade}00`; // the shade is always given as #rrggbb
  const edge = context.createLinearGradient(ball.x - half, 0, ball.x + half, 0);
  edge.addColorStop(0, theme.shade);
  edge.addColorStop(FOOTING_EDGE, clear);
  edge.addColorStop(1 - FOOTING_EDGE, clear);
  edge.addColorStop(1, theme.shade);
  context.save();
  context.globalAlpha = theme.rim;
  context.strokeStyle = edge;
  context.lineWidth = 1;
  context.stroke(top);
  context.restore();
}

/** World y of the lowest snow round a column: the snow is drawn smoothed, and a ball cut off at a step would leave a slit. */
function lowestNear(surface: Surface, field: SnowField, column: number): number {
  let lowest = -Infinity;
  const last = Math.min(field.columns - 1, column + SMOOTHED);
  for (let near = Math.max(0, column - SMOOTHED); near <= last; near++) {
    lowest = Math.max(lowest, surface.y + field.base[near]! - heightOf(field, near));
  }
  return lowest;
}

/**
 * Where a ball shows: above the snow that lies over it. Null when none does, which is nearly always, and for a ball in
 * the hand, which has to be seen.
 */
function outOfSnow(ball: Ball, surfaces: readonly Surface[]): Path2D | null {
  if (ball.held) return null;
  const reach = 2 * ball.radius; // well past its outline
  for (const surface of surfaces) {
    const { field } = surface;
    if (!field || ball.y > surface.y + reach) continue;
    const first = Math.max(0, Math.floor((ball.x - ball.radius - surface.x - field.start) / CELL));
    const last = Math.min(field.columns - 1, Math.floor((ball.x + ball.radius - surface.x - field.start) / CELL));
    let covered = false;
    const open = new Path2D();
    open.moveTo(ball.x - reach, ball.y - reach);
    open.lineTo(ball.x - reach, ball.y + reach);
    for (let column = first; column <= last; column++) {
      covered ||= lyingOn(field, column) > 0;
      const x = surface.x + field.start + (column + 0.5) * CELL;
      const top = lowestNear(surface, field, column);
      // A bank that the ball has run into hides it too, or it would show in slices between what lies on it.
      open.lineTo(x, top < ball.y ? top : ball.y + reach);
    }
    open.lineTo(ball.x + reach, ball.y + reach);
    open.lineTo(ball.x + reach, ball.y - reach);
    if (covered) return open;
  }
  return null;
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
  let drawShadows: ReturnType<typeof createContactShadows> | null = null;
  const wardrobe = new Wardrobe();
  let waving = false;

  function drawBall(context: CanvasRenderingContext2D, ball: Ball, settings: Settings, alpha: number): void {
    const { x, y, angle } = between(ball, alpha);
    const sprite = sprites!.spriteFor(ball, angle, context.getTransform().a, settings.shading);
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

  function drawWorn(
    context: CanvasRenderingContext2D,
    worn: Worn,
    theme: Theme,
    alpha: number,
    time: number | undefined,
  ): void {
    const { x, y } = between(worn.ball, alpha);
    const age = time === undefined ? Infinity : time - worn.appeared;
    context.save();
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
    draw(context, balls, theme, settings, alpha, surfaces, time, bonds) {
      if (!sprites || spriteTheme !== theme) {
        sprites = createBallSprites(theme);
        drawShadows = createContactShadows(theme);
        spriteTheme = theme;
      }
      waving = false;
      const worn = settings.snowmanFace ? wardrobe.dress(findSnowmen(balls, bonds), balls, bonds ?? [], time) : [];
      // Lower balls first, so that a head lies over its body.
      const ordered = [...balls].sort((a, b) => a.level - b.level);
      let contacts: Contact[] = [];
      for (const [index, ball] of ordered.entries()) {
        const open = outOfSnow(ball, surfaces);
        if (open) {
          context.save();
          context.clip(open);
          drawBall(context, ball, settings, alpha);
          context.restore();
        } else {
          contacts.push({ ...between(ball, alpha), radius: ball.radius, gap: gapBelow(ball, balls, surfaces) });
          drawBall(context, ball, settings, alpha);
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
        for (const one of worn) if (one.part === part) drawWorn(context, one, theme, alpha, time);
      }
      waving ||= settings.snowmanFace && wardrobe.changing;
      sprites.forget(new Set(balls.map((ball) => ball.id)));
    },
    get waving() {
      return waving;
    },
  };
}
