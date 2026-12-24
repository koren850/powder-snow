/** Draws balls and snowmen. */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, type Ball, type Bond, type Rect, type Settings, type SnowField, type Surface } from '../model';
import { createContactShadows, gapBelow, type Contact } from './ball-contact';
import { flatLine } from './ball-shape';
import { createBallSprites } from './ball-sprites';
import { findSnowmen } from './snowman-layout';
import { drawArms, drawFace, drawScarf, isWaving, waveAngle } from './snowman-features';
import type { Fronts } from './snow-front';
import type { Theme } from './theme';
import { uprightOf, Wardrobe, type Worn } from './worn';

const FOOTING_WIDTH = 0.85; // half the width of the snow over a resting ball's foot, in radii
const FOOTING_HEIGHT = 0.12; // how far up the ball it reaches, in radii
const FOOTING_EDGE = 0.3; // share of its width, at each side, over which its outline fades out towards the ball
const FOOTING_DEPTH = 2; // px of snow under which there is nothing to sit in
const TILT_SEEN = 0.03; // rad of rocking under which the flat is drawn level
const HIDDEN = 2; // px of a ball behind the snow that are not worth cutting off
const OVERLAP = 1; // px that a ball goes on behind the edge of the snow, as that is drawn smoothed
const ROOM_FOR_ARMS = 2.5; // radii to each side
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

/**
 * Where a ball shows: above the snow in front of it. Null when none hides any of it, which is nearly always, and for a
 * ball in the hand, which has to be seen.
 */
function outOfSnow(ball: Ball, fronts: Fronts): Path2D | null {
  if (ball.held) return null;
  for (const [surface, heights] of fronts)
    if (isHiding(ball, surface, heights)) return openAbove(ball, surface, heights);
  return null;
}

/** All that is above the snow in front, round the ball. */
function openAbove(ball: Ball, surface: Surface, heights: Float64Array): Path2D {
  const field = surface.field!;
  // Wide enough for the arms, and past the outline on all sides.
  const reach = ROOM_FOR_ARMS * ball.radius;
  const open = new Path2D();
  open.moveTo(ball.x - reach, ball.y - reach);
  const [first, last] = columnsWithin(ball.x - reach, ball.x + reach, surface, field);
  open.lineTo(ball.x - reach, edgeOf(surface, heights, first));
  for (let column = first; column <= last; column++) {
    open.lineTo(
      surface.x + field.start + (column + 0.5) * CELL,
      Math.min(ball.y + reach, edgeOf(surface, heights, column)),
    );
  }
  open.lineTo(ball.x + reach, edgeOf(surface, heights, last));
  open.lineTo(ball.x + reach, ball.y - reach);
  return open;
}

/** World y down to which a ball is drawn in a column. */
function edgeOf(surface: Surface, heights: Float64Array, column: number): number {
  return surface.y + surface.field!.base[column]! - heights[column]! + OVERLAP;
}

function columnsWithin(from: number, to: number, surface: Surface, field: SnowField): [number, number] {
  const columnAt = (x: number) => clamp(Math.floor((x - surface.x - field.start) / CELL), 0, field.columns - 1);
  return [columnAt(from), columnAt(to)];
}

/** Whether the snow in front stands higher than the underside of the ball anywhere. */
function isHiding(ball: Ball, surface: Surface, heights: Float64Array): boolean {
  const field = surface.field!;
  const [middle] = columnsWithin(ball.x, ball.x, surface, field);
  if (ball.y > surface.y + field.base[middle]!) return false; // it is below this surface, or beside it
  const [first, last] = columnsWithin(ball.x - ball.radius, ball.x + ball.radius, surface, field);
  for (let column = first; column <= last; column++) {
    const across = surface.x + field.start + (column + 0.5) * CELL - ball.x;
    if (field.ceiling[column] === Infinity || Math.abs(across) >= ball.radius) continue;
    const underside = ball.y + Math.sqrt(ball.radius ** 2 - across ** 2);
    if (surface.y + field.base[column]! - heights[column]! < underside - HIDDEN) return true;
  }
  return false;
}

/** With all that is drawn round a ball: its arms reach furthest. */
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
    const shown = Math.min(1, (sprite.half + flatLine(ball) * ball.radius) / (2 * sprite.half));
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
        for (const one of worn)
          if (one.part === part) drawWorn(context, one, theme, alpha, time, outOfSnow(one.ball, fronts));
      }
      waving ||= settings.snowmanFace && wardrobe.changing;
      sprites.forget(new Set(balls.map((ball) => ball.id)));
    },
    get waving() {
      return waving;
    },
  };
}
