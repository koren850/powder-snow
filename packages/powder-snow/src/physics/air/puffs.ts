/** Short gusts left in the air by a fast pointer (architecture, section 4.8). */
import { clamp, smoothstep } from '../../math';

const PUFF_RADIUS = 64; // px; about the width of a hand passing by
const PUFF_FADE = 0.13; // s time constant; a puff is all but gone after 0.4 s
const PUFF_LIMIT = 300; // px/s at mouseWind 1; a whiff moves small balls but never flings them
const SLOW_POINTER = 100; // px/s; below this the air is not disturbed
const FAST_POINTER = 400; // px/s; from here on the pointer's whole speed counts
const MERGE_DISTANCE = 32; // px; samples closer than this feed the same puff
const MAX_PUFFS = 32; // a kilometre-a-second swipe still leaves no gaps

interface Puff {
  x: number;
  y: number;
  speed: number; // px/s, horizontal
}

export class Puffs {
  // A fixed ring, so that stirring and stepping allocate nothing.
  private readonly ring: Puff[] = Array.from({ length: MAX_PUFFS }, () => ({ x: 0, y: 0, speed: 0 }));
  private newest = 0;
  alive = false; // some puff still blows

  add(x: number, y: number, pointerSpeed: number, strength: number): void {
    const fastness = smoothstep(SLOW_POINTER, FAST_POINTER, Math.abs(pointerSpeed));
    const speed = clamp(pointerSpeed * fastness, -PUFF_LIMIT, PUFF_LIMIT) * strength;
    if (speed === 0) return;
    let puff = this.ring[this.newest]!;
    if (puff.speed === 0 || Math.hypot(x - puff.x, y - puff.y) > MERGE_DISTANCE) {
      this.newest = (this.newest + 1) % MAX_PUFFS;
      puff = this.ring[this.newest]!;
      puff.x = x;
      puff.y = y;
    }
    puff.speed = speed;
    this.alive = true;
  }

  fade(dt: number): void {
    if (!this.alive) return;
    const kept = Math.exp(-dt / PUFF_FADE);
    this.alive = false;
    for (const puff of this.ring) {
      puff.speed *= kept;
      if (Math.abs(puff.speed) < 1) puff.speed = 0;
      else this.alive = true;
    }
  }

  /** The strongest puff here. Puffs do not add up, so a slow drag cannot build a hurricane. */
  speedAt(x: number, y: number): number {
    if (!this.alive) return 0;
    let strongest = 0;
    for (const puff of this.ring) {
      if (puff.speed === 0) continue;
      const share = 1 - ((x - puff.x) ** 2 + (y - puff.y) ** 2) / PUFF_RADIUS ** 2;
      if (share > 0 && Math.abs(puff.speed * share) > Math.abs(strongest)) strongest = puff.speed * share;
    }
    return strongest;
  }
}
