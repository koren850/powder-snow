/** Draws blowing snow: each grain as the short line it travels while the eye holds it. */
import type { Streaks } from '../model';
import { drawnAt } from './particles-layer';
import type { Theme } from './theme';

const EXPOSURE = 0.01; // s of travel a line shows: 2 or 3 px in a storm, so that it reads as a grain and not as a dash
const WIDTH = 0.8; // px; finer than a flake
const RING = 0.8; // px wider underneath on a light page, as round a flake
const FADING = 0.5; // s of life left over which a grain thins out
const SHADES = 4; // steps of that; more would not be told apart
// Hopping grains are thick by the ground and read clearly; spindrift is a fainter haze.
const HOPPING_OPACITY = 0.6;
const FLOATING_OPACITY = 0.5;

export function drawStreaks(context: CanvasRenderingContext2D, streaks: Streaks, theme: Theme, alpha: number): void {
  if (streaks.count === 0) return;
  context.save();
  context.lineCap = 'round';
  for (const hopping of [true, false]) {
    for (let shade = 1; shade <= SHADES; shade++) {
      const opacity = ((hopping ? HOPPING_OPACITY : FLOATING_OPACITY) * shade) / SHADES;
      trace(context, streaks, hopping, shade, alpha);
      if (theme.flakeEdge) stroke(context, theme.flakeEdge, WIDTH + RING, opacity);
      stroke(context, theme.flake, WIDTH, opacity);
    }
  }
  context.restore();
}

/** One path of the grains of one kind that have thinned as far as `shade`. */
function trace(
  context: CanvasRenderingContext2D,
  streaks: Streaks,
  hopping: boolean,
  shade: number,
  alpha: number,
): void {
  context.beginPath();
  for (let i = 0; i < streaks.count; i++) {
    if ((streaks.home[i] !== null) !== hopping) continue;
    if (Math.ceil(Math.min(1, streaks.life[i]! / FADING) * SHADES) !== shade) continue;
    const x = drawnAt(streaks.x[i]!, streaks.vx[i]!, alpha);
    const y = drawnAt(streaks.y[i]!, streaks.vy[i]!, alpha);
    context.moveTo(x, y);
    context.lineTo(x - streaks.vx[i]! * EXPOSURE, y - streaks.vy[i]! * EXPOSURE);
  }
}

function stroke(context: CanvasRenderingContext2D, color: string, width: number, opacity: number): void {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.globalAlpha = opacity;
  context.stroke();
}
