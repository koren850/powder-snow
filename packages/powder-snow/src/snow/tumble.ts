/** The grains that leap off a running slide and hop down it ahead of the rest (architecture, section 4.10). */
import { heightOf } from '../geometry';
import { CELL, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { columnTop, columnX, trim } from './field';
import { speedAt } from './flow';

const TUMBLE_SPEED = 60; // px/s above which grains break from a running face and bounce down it ahead of the rest
const GRAIN_AREA = 6; // px² thrown to each side every 1/30 s at spray 1
const HOP_SHARE = 0.3; // of the slide's speed that a grain leaves with: it skips down the face rather than flying over it
const FACE_BELOW = 8; // columns, 24 px, over which the face must go on for grains to be thrown down it
const LEAST_FACE_DEPTH = 8; // px of snow there

/**
 * A few grains leap off the fastest part of a slide on each side and hop on down it, which is what makes it read as
 * snow. Only where the face goes on below them, so that none land in the bare track beside a ploughed heap.
 */
export function throwGrains(surface: Surface, settings: Settings, spill: Spill): void {
  const field = surface.field;
  if (!field || !field.awake || settings.spray <= 0) return;
  // Each side for itself, or the grains of a heap that slides both ways would all fly off one of them.
  throwFrom(surface, settings, spill, -1);
  throwFrom(surface, settings, spill, 1);
}

function throwFrom(surface: Surface, settings: Settings, spill: Spill, downhill: -1 | 1): void {
  const field = surface.field!;
  const edge = fastestEdge(field, downhill);
  if (edge < 0) return;
  const column = downhill > 0 ? edge : edge + 1;
  const area = Math.min(GRAIN_AREA * settings.spray, field.depth[column]! * CELL);
  field.depth[column]! -= area / CELL;
  trim(field, column);
  const x = columnX(surface, column) + downhill * CELL;
  spill(x, columnTop(surface, column) - CELL, area, HOP_SHARE * speedAt(field, settings, edge));
  field.version++;
}

/** The edge where snow runs fastest towards `downhill` on a face that goes on, if fast enough to throw grains; or -1. */
function fastestEdge(field: SnowField, downhill: -1 | 1): number {
  const { flow: speeds, columns } = field;
  let fastest = -1;
  let speed = TUMBLE_SPEED;
  const goesOn = (below: number) => below >= 0 && below < columns && heightOf(field, below) >= LEAST_FACE_DEPTH;
  for (let edge = 0; edge < columns - 1; edge++) {
    if (speeds[edge]! * downhill <= speed || (heightOf(field, edge) - heightOf(field, edge + 1)) * downhill <= 0)
      continue;
    if (!goesOn((downhill > 0 ? edge : edge + 1) + downhill * FACE_BELOW)) continue;
    fastest = edge;
    speed = speeds[edge]! * downhill;
  }
  return fastest;
}
