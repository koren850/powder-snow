/** Draws the powder of a burst as one soft, spreading, fading cloud. */
import { STEP, type Mote } from '../model';
import { createSoftDot } from './textures';
import type { Theme } from './theme';

const OPACITY = 0.11; // of a new mote; several overlap into one cloud, and one alone is hardly seen
const ON_LIGHT = 0.08; // the grey needed on a light page reads as smoke if it is any stronger
const SPREAD = 0.8; // times its first width that a mote has grown by when it is gone

export function createDustPainter() {
  let dot: { color: string; picture: HTMLCanvasElement } | null = null;
  return (context: CanvasRenderingContext2D, dust: readonly Mote[], theme: Theme, alpha: number): void => {
    if (dust.length === 0) return;
    const light = theme.rim > 0;
    const color = light ? theme.shade : theme.snow;
    if (dot?.color !== color) dot = { color, picture: createSoftDot(color) };
    const behind = STEP * (1 - alpha);
    context.save();
    for (const { x, y, vx, vy, size, age } of dust) {
      const width = size * (1 + SPREAD * age);
      context.globalAlpha = (light ? ON_LIGHT : OPACITY) * (1 - age) ** 2;
      context.drawImage(dot.picture, x - vx * behind - width / 2, y - vy * behind - width / 2, width, width);
    }
    context.restore();
  };
}
