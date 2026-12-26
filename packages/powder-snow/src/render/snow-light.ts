/**
 * Light on the shape of lying snow: flanks that face the light are lighter, flanks that face away and the floors of
 * hollows darker, fading with depth. The map has one texel per column and is stretched over the snow, so it is soft of
 * itself and cheap enough to make again in every frame in which the snow moves.
 */
import { channelsIn } from '../color';
import { CELL } from '../model';
import type { SnowPoint } from './snow-shape';
import { createCanvas } from './textures';
import type { Theme } from './theme';

// The light comes from the upper left, as on the balls: half way between straight up and level, so that the steep face
// of pushed snow that looks into it still shows as lit.
const TOWARD_LEFT = Math.SQRT1_2;
const UPWARD = Math.SQRT1_2;
const STEEPEST = 2; // slope beyond which a face is lit no differently, so that a sheer cut does not turn black
// Snow has little room to get lighter, being nearly white, and a face turned away loses much more light than a face
// turned to it gains. These give about the same step in brightness to both sides of a heap.
const LIT_OPACITY = 3.6; // of white, per unit of light gained over level snow
const SHADED_OPACITY = 0.36; // of the shade colour, per unit of light lost
const MOST_LIT = 0.75;
const MOST_SHADED = 0.23; // with the other shading, the darkest snow stays near 0.87 of level snow
// Sky light reaches less of the floor of a hollow than of open snow.
const HOLLOW_OPACITY = 0.12;
const HOLLOW_DEPTH = 14; // px below its surroundings at which a floor is as dark as it gets
const HOLLOW_REACH = 10; // columns to each side that count as surroundings
// Light goes several centimetres into snow and spreads there (e-folding 3 to 33 cm in Perovich 2007, at about 150 px
// to the metre), so the shading is smooth, and smoother and fainter the deeper it is.
const SHARP = 2; // columns to each side over which the height is averaged, twice over, for the slope at the surface,
const BROAD = 9; // and deep down
const BLUR_DEPTH = 6; // px of depth at which the two count equally
const SLANT = 0.6; // px to the right that the shading moves for each px of depth, away from the light
const FADE_DEPTH = 40; // px of depth over which the light would fall to 1/e,
const DEEPEST = 48; // px, were it not also brought evenly to nothing here: drawing deeper costs more than it shows
const ROW = 4; // px of height per texel
// Level snow has no light of its own, and drawing nothing over it still costs, so only the lit parts are drawn.
const FAINTEST = 1.5 / 255; // light too weak to see
const NOSE = 4; // columns past each end of a stretch, for its rounded end, that take the light of the end
const BRIDGED = 8; // columns without light that are drawn with their neighbours rather than apart from them

// How deep light fades and how broad the shading under it is, for each whole px of depth: looked up once per texel.
const FADE = Float32Array.from({ length: DEEPEST + ROW }, (_, depth) =>
  Math.max(0, Math.exp(-depth / FADE_DEPTH) * (1 - depth / DEEPEST)),
);
// Squared, so that the surface's detail is soon gone: carried straight down it would show as a streak.
const BROADNESS = FADE.map((_, depth) => depth ** 2 / (depth ** 2 + BLUR_DEPTH ** 2));

/** Each value averaged over `reach` neighbours to each side; fewer near an end, which keeps a straight slope straight. */
function smoothed(values: Float32Array, reach: number): Float32Array {
  const sums = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) sums[i + 1] = sums[i]! + values[i]!;
  return values.map((_, i) => {
    const span = Math.min(reach, i, values.length - 1 - i);
    return (sums[i + span + 1]! - sums[i - span]!) / (2 * span + 1);
  });
}

/** What the slope at column `i` adds to the light of level snow (positive) or takes from it (negative). */
function slopeLight(heights: Float32Array, i: number): number {
  const left = Math.max(0, i - 1);
  const right = Math.min(heights.length - 1, i + 1);
  if (right === left) return 0;
  const rise = (heights[right]! - heights[left]!) / ((right - left) * CELL);
  const slope = Math.max(-STEEPEST, Math.min(STEEPEST, rise));
  // The surface's normal is (-slope, 1); this is how squarely it faces the light.
  const change = (TOWARD_LEFT * slope + UPWARD) / Math.sqrt(1 + slope * slope) - UPWARD;
  return change > 0 ? Math.min(MOST_LIT, change * LIT_OPACITY) : Math.max(-MOST_SHADED, change * SHADED_OPACITY);
}

/** For each column of a stretch, the light at the surface and deep down: opacity of white, or negative of shade. */
export function lightOf(run: readonly SnowPoint[]): { surface: Float32Array; deep: Float32Array } {
  const heights = Float32Array.from(run, (point) => -point.top);
  // Averaging twice leaves no hard edges to either side of a narrow knob or slot.
  const sharp = smoothed(smoothed(heights, SHARP), SHARP);
  const broad = smoothed(smoothed(heights, BROAD), BROAD);
  const around = smoothed(heights, HOLLOW_REACH);
  const surface = new Float32Array(run.length);
  const deep = new Float32Array(run.length);
  for (let i = 0; i < run.length; i++) {
    const hollow = HOLLOW_OPACITY * Math.max(0, Math.min(1, (around[i]! - heights[i]!) / HOLLOW_DEPTH));
    surface[i] = slopeLight(sharp, i) - hollow;
    // Half as much deep down, or a narrow slot would trail a dark streak under itself.
    deep[i] = slopeLight(broad, i) - hollow / 2;
  }
  return { surface, deep };
}

/** A part of the map worth drawing: columns `from` to `to`, and the rows that reach below their tops. */
interface Patch {
  from: number;
  to: number;
  highest: number; // px, of the tops in it
  lowest: number;
}

/** Adds a lit column to the patches, which are in order from the left. */
function addColumn(patches: Patch[], column: number, top: number): void {
  const last = patches[patches.length - 1];
  if (last && column - last.to <= BRIDGED) {
    last.to = Math.max(last.to, column);
    last.highest = Math.min(last.highest, top);
    last.lowest = Math.max(last.lowest, top);
  } else {
    patches.push({ from: column, to: column, highest: top, lowest: top });
  }
}

/** How high and how low the snow of all the runs reaches, and its top where that is lowest. */
function extentOf(runs: readonly SnowPoint[][]): { top: number; lowestTop: number; bottom: number } {
  const extent = { top: Infinity, lowestTop: -Infinity, bottom: -Infinity };
  for (const run of runs) {
    for (const point of run) {
      extent.top = Math.min(extent.top, point.top);
      extent.lowestTop = Math.max(extent.lowestTop, point.top);
      extent.bottom = Math.max(extent.bottom, point.bottom);
    }
  }
  return extent;
}

/** Returns a function that lays the light over the snow of the runs; the caller keeps it to snow already there. */
export function createSnowLight(theme: Theme, shading: number) {
  const map = createCanvas(1, 1);
  const mapContext = map.getContext('2d')!;
  const shade = channelsIn(theme.shade)!; // the theme always gives it as #rrggbb

  return function drawLight(context: CanvasRenderingContext2D, runs: readonly SnowPoint[][]): void {
    if (runs.length === 0 || shading <= 0) return;
    const { top, lowestTop, bottom } = extentOf(runs);
    const last = runs[runs.length - 1]!;
    // An end can lie between two columns; the map keeps to the columns, so that it does not swim as the end moves.
    const { column, x: endX } = runs[0]![0]!;
    const firstColumn = Math.round(column) - NOSE;
    const left = endX + (firstColumn - column) * CELL;
    const columns = Math.round(last[last.length - 1]!.column) + NOSE - firstColumn + 1;
    const rows = Math.max(1, Math.ceil((Math.min(bottom, lowestTop + DEEPEST) - top) / ROW));
    // One empty column and row more, so that the blend at the far edges cannot pick up what an earlier map left there.
    const across = columns + 1;
    const image = mapContext.createImageData(across, rows + 1);
    const texels = image.data;
    const patches: Patch[] = [];
    for (const run of runs) {
      const { surface, deep } = lightOf(run);
      for (let place = -NOSE; place < run.length + NOSE; place++) {
        const i = Math.max(0, Math.min(run.length - 1, place));
        const texel = Math.round(run[i]!.column) + place - i - firstColumn;
        // Level snow is skipped, and most snow is level.
        if (Math.max(Math.abs(surface[i]!), Math.abs(deep[i]!)) * shading <= FAINTEST) continue;
        addColumn(patches, texel, run[i]!.top);
        const above = run[i]!.top - top - ROW / 2; // of the column's top, past the middle of the first row
        // One texel above the snow takes the surface's light, so that the blend at the edge is not thinned.
        const start = Math.max(0, Math.floor(above / ROW));
        for (let row = start; row < rows; row++) {
          const depth = Math.max(0, (row * ROW - above) | 0);
          if (depth >= FADE.length) break;
          // Deep down, the shading is that of the surface up and to the left, which the light came through.
          const from = Math.max(0, (i - (depth * SLANT) / CELL) | 0);
          const light = (surface[i]! + (deep[from]! - surface[i]!) * BROADNESS[depth]!) * FADE[depth]! * shading;
          const at = 4 * (row * across + texel);
          // Close by, another stretch has its own light there.
          if (i !== place && texels[at + 3]! > 0) continue;
          if (light > 0) {
            texels[at] = texels[at + 1] = texels[at + 2] = 255;
            texels[at + 3] = 255 * light;
          } else {
            texels[at] = shade[0]!;
            texels[at + 1] = shade[1]!;
            texels[at + 2] = shade[2]!;
            texels[at + 3] = -255 * light;
          }
        }
      }
    }
    // Sizing a canvas allocates it anew, too slow for every frame, so it only ever grows.
    if (map.width < across) map.width = across;
    if (map.height < rows + 1) map.height = rows + 1;
    mapContext.putImageData(image, 0, 0);
    context.save();
    context.globalAlpha = 1; // the strengths are in the map, and the caller may be in the middle of something faint
    for (const { from, to, highest, lowest } of patches) {
      // A column of room on each side, over which the light fades out.
      const x = Math.max(0, from - 1);
      const width = Math.min(columns, to + 2) - x;
      const y = Math.max(0, Math.floor((highest - top) / ROW) - 1);
      const height = Math.min(rows, Math.ceil((lowest + DEEPEST - top) / ROW)) - y;
      if (height <= 0) continue;
      const dx = left - CELL / 2 + x * CELL;
      context.drawImage(map, x, y, width, height, dx, top + y * ROW, width * CELL, height * ROW);
    }
    context.restore();
  };
}
