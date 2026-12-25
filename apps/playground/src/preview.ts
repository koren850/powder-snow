/** A small drawing of a preset, made from its own settings so that it cannot fall out of date. */
import type { Settings } from 'powder-snow/settings';

const WIDTH = 72;
const HEIGHT = 40;
const MOST_FLAKES = 34;
const EMOJI_SIZE = 7; // of the drawing's own units, at flakeSize 1; below its true scale, to fit

function shape(name: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

/** Evenly scattered without randomness: multiples of the golden ratio never clump. */
function scatter(index: number, ratio: number): number {
  return (index * ratio) % 1;
}

function emoji(settings: Settings, x: number, y: number): SVGElement {
  const size = EMOJI_SIZE * Math.sqrt(settings.flakeSize);
  const text = shape('text', { x, y, 'font-size': size, 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
  text.textContent = settings.emoji;
  return text;
}

function flakes(settings: Settings): SVGElement[] {
  const count = Math.min(MOST_FLAKES, Math.round(10 * settings.amount));
  const slant = settings.wind / 30 + settings.storm * 5;
  return Array.from({ length: count }, (_, index) => {
    const x = 3 + scatter(index + 1, 0.618) * (WIDTH - 6);
    const y = 3 + scatter(index + 1, 0.381 * 1.93) * (HEIGHT - 16);
    if (settings.emoji) return emoji(settings, x, y);
    const radius = (0.6 + (index % 3) * 0.3) * Math.sqrt(settings.flakeSize);
    return shape('line', { x1: x, y1: y, x2: x - slant, y2: y - slant / 4, 'stroke-width': radius * 2 });
  });
}

/** Deeper for presets that start with snow, pointed for snow that holds a steep heap. */
function ground(settings: Settings): SVGElement {
  const depth = 5 + settings.startDepth / 2.5;
  const rise = Math.min(1.8, settings.steepness) * 6;
  const top = HEIGHT - depth;
  const curve = `M0 ${top} C16 ${top - rise} 26 ${top - rise} 38 ${top} S60 ${top + rise / 2} ${WIDTH} ${top - rise / 2}`;
  return shape('path', { d: `${curve} V${HEIGHT} H0 Z`, class: 'preview-ground' });
}

function balls(settings: Settings): SVGElement[] {
  const ball = (cx: number, cy: number, r: number) => shape('circle', { cx, cy, r, class: 'preview-ball' });
  if (settings.bounce > 0.5) return [ball(52, 12, 5), ball(24, 24, 4)];
  if (settings.stickiness > 2) return [ball(52, 26, 7), ball(52, 16, 5), ball(52, 9, 3.5)];
  if (settings.gravity < 0.5) return [ball(56, 14, 6)];
  return [];
}

function pageText(): SVGElement[] {
  return [46, 34, 40].map((width, index) =>
    shape('rect', { x: 10, y: 12 + index * 8, width, height: 3, rx: 1.5, class: 'preview-text' }),
  );
}

export function drawPreview(settings: Settings): SVGElement {
  const svg = shape('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'preview', 'aria-hidden': 'true' });
  // Snow that cannot be touched is a background: it is drawn behind lines of page text, with nothing on the ground.
  const front = settings.interactive ? [ground(settings), ...balls(settings)] : pageText();
  // A preset without colours of its own keeps those of the style sheet.
  if (settings.snowColor) svg.style.setProperty('--preview-snow', settings.snowColor);
  if (settings.flakeColor) svg.style.setProperty('--preview-flake', settings.flakeColor);
  svg.append(...flakes(settings), ...front);
  return svg;
}
