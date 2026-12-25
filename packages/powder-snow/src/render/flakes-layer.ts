/** Draws falling flakes, as dots, as short streaks when they are fast, or as the visitor's own symbol. */
import { STEP, type Flakes, type Settings } from '../model';
import { createCanvas } from './textures';
import type { Theme } from './theme';

// Flakes are drawn in three groups; larger ones look nearer, so they are more solid.
const GROUPS = [
  { from: 1, opacity: 0.55 },
  { from: 1.5, opacity: 0.72 },
  { from: 2, opacity: 0.86 },
] as const;
const ROUND_FROM = 1.6; // px across; a smaller square cannot be told from a dot
// A flake is a stroke too short to see with caps on its ends, and all of like width are one path: that takes the browser
// a quarter of the time of filling a circle for each.
const DOT_LENGTH = 0.01; // px; a stroke of no length at all draws nothing
// A fast flake is seen as the short way it goes in this time, as the eye and a camera do. At the default fall
// speed none is as fast as BLURS_FROM in calm air, and all stay dots.
const EXPOSURE = 0.01; // s
const BLURS_FROM = 100; // px/s
const WIDTH_STEP = 0.1; // px, before the flakeSize setting, between the widths they are drawn in
const EDGE_WIDTH = 0.6; // px of ring around a flake on a light page: under a device px it fades into the page
const EDGE_OPACITY = 0.75; // of the flake's own, so that the ring stays softer than the flake
const RINGED_BOOST = 1.25; // a ringed flake needs to be more solid: a light page gives it less to stand out from
const EMOJI_SCALE = 6; // an emoji is this many times wider than the flake it replaces
const EMOJI_PICTURE = 64; // px

/** Where a flake is between steps: a little behind its position, along its speed. */
export function drawnAt(position: number, speed: number, alpha: number): number {
  return position - speed * STEP * (1 - alpha);
}

export function drawnText(text: string, color: string): HTMLCanvasElement {
  const canvas = createCanvas(EMOJI_PICTURE, EMOJI_PICTURE);
  const context = canvas.getContext('2d')!;
  context.font = `${EMOJI_PICTURE * 0.8}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  // Letters and plain symbols take this colour, or they would be black and unseen on a dark page.
  context.fillStyle = color;
  context.fillText(text, EMOJI_PICTURE / 2, EMOJI_PICTURE / 2, EMOJI_PICTURE);
  return canvas;
}

/** The flakes of one group as paths, indexed by their width in steps of WIDTH_STEP. */
interface Dots {
  still: Path2D[];
  blurred: Path2D[]; // the fast ones, as streaks
}

function dotsByGroup(flakes: Flakes, alpha: number): Dots[] {
  const groups: Dots[] = GROUPS.map(() => ({ still: [], blurred: [] }));
  const { x, y, vx, vy, size, fullSize, hidden } = flakes;
  for (let index = 0; index < flakes.count; index++) {
    if (hidden[index]) continue;
    const full = fullSize[index]!;
    const group = groups[full < GROUPS[1].from ? 0 : full < GROUPS[2].from ? 1 : 2]!;
    const step = Math.max(1, Math.round(size[index]! / WIDTH_STEP));
    const speed = Math.hypot(vx[index]!, vy[index]!);
    const path = (group[speed > BLURS_FROM ? 'blurred' : 'still'][step] ??= new Path2D());
    const left = drawnAt(x[index]!, vx[index]!, alpha);
    const middle = drawnAt(y[index]!, vy[index]!, alpha);
    path.moveTo(left, middle);
    if (speed <= BLURS_FROM) path.lineTo(left + DOT_LENGTH, middle);
    else {
      const seconds = (EXPOSURE * (speed - BLURS_FROM)) / speed;
      path.lineTo(left - vx[index]! * seconds, middle - vy[index]! * seconds);
    }
  }
  return groups;
}

export function drawDots(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  theme: Theme,
  settings: Settings,
  alpha: number,
): void {
  dotsByGroup(flakes, alpha).forEach((dots, group) => {
    const { from, opacity } = GROUPS[group]!;
    const solid = Math.min(1, opacity * settings.flakeOpacity * (theme.flakeEdge ? RINGED_BOOST : 1));
    /** Strokes them all, those of full size `grow` px wider than they are and those still growing in proportion. */
    const strokeDots = (color: string, grow: number) => {
      context.strokeStyle = color;
      for (const paths of [dots.still, dots.blurred]) {
        paths.forEach((path, step) => {
          const size = step * WIDTH_STEP;
          context.lineWidth = size * settings.flakeSize + grow * Math.min(1, size / from);
          // The ends of a streak are not looked at, and round ones take a fifth longer to draw.
          const isRound = paths === dots.still && context.lineWidth >= ROUND_FROM;
          context.lineCap = isRound ? 'round' : 'square';
          context.stroke(path);
        });
      }
    };
    if (theme.flakeEdge) {
      context.globalAlpha = solid * EDGE_OPACITY;
      strokeDots(theme.flakeEdge, 2 * EDGE_WIDTH);
    }
    context.globalAlpha = solid;
    strokeDots(theme.flake, 0);
  });
}

export function drawEmoji(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  picture: HTMLCanvasElement,
  settings: Settings,
  alpha: number,
): void {
  context.globalAlpha = Math.min(1, settings.flakeOpacity);
  for (let index = 0; index < flakes.count; index++) {
    if (flakes.hidden[index]) continue;
    const size = flakes.size[index]! * settings.flakeSize * EMOJI_SCALE;
    const x = drawnAt(flakes.x[index]!, flakes.vx[index]!, alpha);
    const y = drawnAt(flakes.y[index]!, flakes.vy[index]!, alpha);
    context.drawImage(picture, x - size / 2, y - size / 2, size, size);
  }
}
