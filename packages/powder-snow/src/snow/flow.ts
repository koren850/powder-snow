/**
 * Slides with speed (architecture, section 4.10). Each edge between two columns has a speed: a face steeper than snow
 * can hang on gives way, speeds up under gravity, is braked by friction, and stops at a gentler angle than it started.
 * Slopes are read from `depth`, so snow lies on a rounded end as it grew there.
 */
import { heightOf } from '../geometry';
import { CELL, GRAVITY, SHAKEN, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { holdOf, holds } from './cohesion';
import { columnTop, columnX, shift, trim } from './field';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

// Friction coefficients, that is rise per px. Cold dry snow heaps at 30 to 45 degrees, and grains start to slide
// a few degrees above the angle at which they stop; how wide that gap is for snow was not found, so it is a choice.
const LOOSE_START = 0.97; // 44 degrees
const LOOSE_STOP = 0.79; // 38 degrees; a collapse, with its speed behind it, ends a few degrees gentler
const FIRM_START = 2.5; // pressed snow is bonded and stands as walls, so ball tracks stay
const FIRM_STOP = 2.2; // once it breaks, broken pieces still pile steeply
const FIRM_WHEN_LOOSE_BELOW = 1; // px of loose snow under which a column counts as pressed
// A fast slide runs on past the angle at which a slow one stops: by 14 % of the stopping slope at most.
const CARRY = 0.14;
const CARRIED_SPEED = 200; // px/s at which a slide carries that far
const FLOW_DEPTH = 3; // px of a face that runs at its speed: any more let the top of a column drop faster than a fall
const FIRST_SPEED = 15; // px/s as a face gives way; it gains the rest from gravity
const TOP_SPEED = 600; // px/s, a few m/s at 150 px to the metre: air and the snow below hold a sluff there
const WAKE_SHARE = 0.9; // of its neighbour's speed that a resting edge is set moving with: the front of a slide
const SUBSTEP = 1 / 240; // s; a front crosses one column per substep, so this lets it run at up to 720 px/s
const NEGLIGIBLE = 0.001; // px of depth; a slide that moves less has stopped
const TUMBLE_SPEED = 60; // px/s above which grains break from a running face and bounce down it ahead of the rest
const GRAIN_AREA = 6; // px² thrown to each side every 1/30 s at spray 1
const HOP_SHARE = 0.3; // of the slide's speed that a grain leaves with: it skips down the face rather than flying over it
const FACE_BELOW = 8; // columns, 24 px, over which the face must go on for grains to be thrown down it
const LEAST_FACE_DEPTH = 8; // px of snow there
const KNOCKED = 0.9; // of its cohesion that snow just touched still has

/** Hears of a face of frozen snow that has given way. */
export type Broke = (high: number, low: number, friction: number) => void;

/**
 * Runs the slides of one field for `dt` seconds. Returns true if any snow moved.
 *
 * Gravity only sets the clock: free motion takes 1 / sqrt(g) as long, so on the moon the same slide runs the same way,
 * slower. The sliding itself is worked out as under gravity 1.
 *
 * `broke` hears of every face of frozen snow that gives way by itself, not because a slide reached it.
 */
export function flow(field: SnowField, settings: Settings, dt: number, broke?: Broke): boolean {
  const time = dt * Math.sqrt(settings.gravity);
  const substeps = Math.ceil(time / SUBSTEP - 1e-6);
  let moved = false;
  for (let substep = 0; substep < substeps; substep++) {
    // Sweeping each way in turn keeps a symmetric heap symmetric.
    moved = sweep(field, settings.steepness, time / substeps, substep % 2 === 0 ? 1 : -1, broke) || moved;
  }
  return moved;
}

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
  const below = column + downhill * FACE_BELOW;
  if (below < 0 || below >= field.columns || height(field, below) < LEAST_FACE_DEPTH) return;
  const area = Math.min(GRAIN_AREA * settings.spray, field.depth[column]! * CELL);
  field.depth[column]! -= area / CELL;
  trim(field, column);
  const x = columnX(surface, column) + downhill * CELL;
  spill(x, columnTop(surface, column) - CELL, area, downhill * HOP_SHARE * speedAt(field, settings, edge));
  field.version++;
}

/** The edge where snow is running fastest towards `downhill`, if fast enough to throw off grains; otherwise -1. */
function fastestEdge(field: SnowField, downhill: -1 | 1): number {
  const { flow: speeds, columns } = field;
  let fastest = -1;
  let speed = TUMBLE_SPEED;
  for (let edge = 0; edge < columns - 1; edge++) {
    if (speeds[edge]! <= speed || (height(field, edge) - height(field, edge + 1)) * downhill <= 0) continue;
    fastest = edge;
    speed = speeds[edge]!;
  }
  return fastest;
}

/** The speed, px/s, with which snow is running across the edge after `column`. */
export function speedAt(field: SnowField, settings: Settings, column: number): number {
  // Kept as under gravity 1, so the gravity of the world has still to be applied.
  return Math.max(0, field.flow[column] ?? 0) * Math.sqrt(settings.gravity);
}

function sweep(field: SnowField, steepness: number, dt: number, direction: -1 | 1, broke?: Broke): boolean {
  const { flow: speeds, depth } = field;
  const edges = field.columns - 1;
  let behind = 0; // the speed the edge just done had before this sweep, so that a front moves one edge at a time
  let moved = false;

  for (let step = 0; step < edges; step++) {
    const edge = direction > 0 ? step : edges - 1 - step;
    const before = speeds[edge]!;
    const neighbour = Math.max(behind, step + 1 < edges ? speeds[edge + direction]! : 0);
    behind = before;

    const difference = height(field, edge) - height(field, edge + 1);
    // Bare and level ground, which is most of a page.
    if (difference === 0) {
      speeds[edge] = 0;
      continue;
    }
    const high = difference > 0 ? edge : edge + 1;
    const low = edge + edge + 1 - high;
    const slope = Math.abs(difference) / CELL;
    const pressed = depth[high]! - field.firm[high]! < FIRM_WHEN_LOOSE_BELOW;
    const stop = (pressed ? FIRM_STOP : LOOSE_STOP) * steepness;

    let speed = before;
    let breaks = false;
    if (speed <= 0) {
      const start = (pressed ? FIRM_START : LOOSE_START) * steepness;
      // Between the two angles a face hangs until something touches it or a slide reaches it.
      if (slope <= stop || (slope <= start && before !== SHAKEN && neighbour <= 0)) {
        speeds[edge] = 0;
        continue;
      }
      // Frozen snow stands until it is too tall to; a slide that reaches it takes it along all the same.
      if (field.hold > 0 && neighbour <= 0) {
        if (holds(field, high, low, start, before === SHAKEN ? KNOCKED : 1)) {
          speeds[edge] = 0;
          continue;
        }
        // Only a wall of set, unpressed snow that is too tall for itself, with somewhere to fall: a knock, a ball's
        // pressed wall and snow that leans on a ball just slide or stay.
        breaks = !pressed && slope > start && holdOf(field, high) > field.hold / 2;
      }
      speed = Math.max(FIRST_SPEED, neighbour * WAKE_SHARE);
    }

    // Gravity along the slope less friction: a gain on a steep face, braking on a gentle one.
    speed = Math.min(TOP_SPEED, speed + ((GRAVITY * (slope - stop)) / Math.sqrt(1 + slope * slope)) * dt);
    const rest = stop * (1 - CARRY * Math.min(1, speed / CARRIED_SPEED));
    const amount = Math.min(
      (FLOW_DEPTH * speed * dt) / CELL,
      ((slope - rest) * CELL) / 2, // what levels it that far, so snow never sloshes back
      depth[high]!,
      field.ceiling[low]! - height(field, low),
    );
    if (speed <= 0 || amount < NEGLIGIBLE) {
      speeds[edge] = 0;
      continue;
    }
    speeds[edge] = speed;
    shift(field, high, low, amount);
    if (breaks && field.ceiling[low]! === Infinity) broke?.(high, low, stop);
    moved = true;
  }
  return moved;
}
