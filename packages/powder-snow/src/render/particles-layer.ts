/** Draws flakes, crumbs and lumps, and keeps the pictures that are stamped for them. */
import type { Flakes, Grains, Settings } from '../model';
import { drawDots, drawEmoji, drawnText } from './flakes-layer';
import { drawGrains, drawLumps } from './grains-layer';
import { createCanvas, createGrainPattern, createSoftDot } from './textures';
import type { Theme } from './theme';

/** A picture that is slow to make and stamped many times: made again only when what it shows changes. */
function keptPicture<Picture>(make: (...of: string[]) => Picture) {
  let kept: { of: string; picture: Picture } | null = null;
  return (...of: string[]): Picture => {
    const key = of.join('\n');
    if (kept?.of !== key) kept = { of: key, picture: make(...of) };
    return kept.picture;
  };
}

export interface ParticlePainter {
  /** The part of the lumps that is in the snow; call it before the snow is drawn. */
  drawLumps(context: CanvasRenderingContext2D, grains: Grains, theme: Theme, alpha: number): void;
  draw(
    context: CanvasRenderingContext2D,
    flakes: Flakes,
    grains: Grains,
    theme: Theme,
    settings: Settings,
    alpha: number,
  ): void;
}

export function createParticlePainter(): ParticlePainter {
  const textPicture = keptPicture((text, color) => drawnText(text!, color!));
  const shadePicture = keptPicture((color) => createSoftDot(color!));
  const grainPicture = keptPicture((shade) => createGrainPattern(createCanvas(1, 1).getContext('2d')!, shade!));
  return {
    drawLumps(context, grains, theme, alpha) {
      const dot = () => shadePicture(theme.shade);
      drawLumps(context, grains, theme, dot, () => grainPicture(theme.shade), alpha);
    },
    draw(context, flakes, grains, theme, settings, alpha) {
      context.save();
      if (grains.count > 0) drawGrains(context, grains, theme, alpha);
      // A plain symbol has no ring, so on a light page it takes the ring's colour.
      if (settings.emoji) {
        drawEmoji(context, flakes, textPicture(settings.emoji, theme.flakeEdge || theme.flake), settings, alpha);
      } else {
        drawDots(context, flakes, theme, settings, alpha);
      }
      context.restore();
    },
  };
}
