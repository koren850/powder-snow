/**
 * A tile of turbulent air. It is the curl of a stream function, so it neither gathers nor spreads anything (air at
 * these speeds cannot be squeezed): flakes riding it curl round each other and stay evenly spread, where gusts that
 * only blow sideways, faster here than there, pile them into curtains.
 */
import type { Velocity } from '../../model';

const SIZE = 64; // cells each way; the shortest wave still has 16 of them, smooth enough between cells
const HIGHEST_WAVE = 3; // whole waves across the tile, each way
const FALLOFF = -1 / 3; // speed of an eddy grows with the cube root of its size (Kolmogorov)

/** Sideways and downward speeds in turn, cell by cell; the fastest sideways speed in the tile is 1. */
export function createEddies(random: () => number): Float32Array {
  const tile = new Float32Array(2 * SIZE * SIZE);
  // No wave is level across the tile (across = 0): carried sideways by the wind, it would never be seen to move.
  for (let across = 1; across <= HIGHEST_WAVE; across++) {
    for (let down = -HIGHEST_WAVE; down <= HIGHEST_WAVE; down++) addWave(tile, across, down, random() * 2 * Math.PI);
  }
  let fastest = 0;
  for (let i = 0; i < tile.length; i += 2) fastest = Math.max(fastest, Math.abs(tile[i]!));
  return tile.map((speed) => speed / fastest);
}

/** The stream function `sin(2π (across·x + down·y) + phase)`; air flows along its level lines. */
function addWave(tile: Float32Array, across: number, down: number, phase: number): void {
  const length = Math.hypot(across, down);
  const speed = length ** FALLOFF;
  for (let row = 0; row < SIZE; row++) {
    for (let column = 0; column < SIZE; column++) {
      const wave = speed * Math.cos((2 * Math.PI * (across * column + down * row)) / SIZE + phase);
      const at = 2 * (row * SIZE + column);
      tile[at] = tile[at]! + (wave * down) / length;
      tile[at + 1] = tile[at + 1]! - (wave * across) / length;
    }
  }
}

/** Puts into `out` the air at (x, y), both counted in tiles; it repeats from one tile to the next. */
export function sampleEddies(tile: Float32Array, x: number, y: number, out: Velocity): void {
  const column = x * SIZE;
  const row = y * SIZE;
  const left = Math.floor(column);
  const top = Math.floor(row);
  const across = column - left;
  const down = row - top;
  const west = left & (SIZE - 1);
  const east = (west + 1) & (SIZE - 1);
  const north = (top & (SIZE - 1)) * SIZE;
  const south = (((top & (SIZE - 1)) + 1) & (SIZE - 1)) * SIZE;
  const a = 2 * (north + west);
  const b = 2 * (north + east);
  const c = 2 * (south + west);
  const d = 2 * (south + east);
  const upper = tile[a]! + (tile[b]! - tile[a]!) * across;
  const lower = tile[c]! + (tile[d]! - tile[c]!) * across;
  out.x = upper + (lower - upper) * down;
  const upperDown = tile[a + 1]! + (tile[b + 1]! - tile[a + 1]!) * across;
  const lowerDown = tile[c + 1]! + (tile[d + 1]! - tile[c + 1]!) * across;
  out.y = upperDown + (lowerDown - upperDown) * down;
}
