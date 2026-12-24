/** The powder a burst leaves hanging: it slows at once, sinks a little, drifts with the air and is gone. */
import type { Air, Mote, Scene } from '../../model';
import { columnAt, topAt } from '../../snow/field';

const MOST_MOTES = 40; // four full bursts; drawing more would cost more than it shows
const MOTES_PER_BURST = 10;
const SLOWS_IN = 0.14; // s: powder has almost no weight for its face, so the air stops it within a few cm
const SINKS_AT = 22; // px/s, about 15 cm/s as powder clouds settle
const RESTS_AT = 0.3; // of its size above the snow that a mote stops sinking
const SHORTEST_LIFE = 0.45; // s
const LIFE_SPREAD = 0.5;

/**
 * Raises powder where a ball of `radius` broke against a face with the normal (normalX, normalY), at `speed` px/s.
 * `spray` is the setting: at 0 there is none. Few, wide, overlapping motes, so that it reads as one cloud.
 */
export function raiseDust(
  dust: Mote[],
  x: number,
  y: number,
  radius: number,
  normalX: number,
  normalY: number,
  speed: number,
  spray: number,
  random: () => number,
): void {
  const motes = Math.round(MOTES_PER_BURST * Math.min(spray, 2));
  for (let mote = 0; mote < motes && dust.length < MOST_MOTES; mote++) {
    const along = 2 * random() - 1;
    const rush = speed * (0.04 + 0.08 * random());
    const out = (0.4 + 0.5 * random()) * radius;
    dust.push({
      x: x - normalY * along * radius + normalX * out,
      y: y + normalX * along * radius + normalY * out,
      vx: (normalX * 0.6 - normalY * along) * rush,
      vy: (normalY * 0.6 + normalX * along) * rush,
      size: radius * (1.6 + random()),
      age: 0,
      life: SHORTEST_LIFE + LIFE_SPREAD * random(),
    });
  }
}

export function stepDust(dust: Mote[], dt: number, air: Air, scene: Scene): void {
  const blend = 1 - Math.exp(-dt / SLOWS_IN);
  for (let i = dust.length - 1; i >= 0; i--) {
    const mote = dust[i]!;
    mote.age += dt / mote.life;
    mote.vx += (air.speedAt(mote.x, mote.y) - mote.vx) * blend;
    mote.vy += (SINKS_AT - mote.vy) * blend;
    mote.x += mote.vx * dt;
    mote.y = Math.min(mote.y + mote.vy * dt, Math.max(mote.y, floorUnder(mote, scene)));
    if (mote.age >= 1) dust.splice(i, 1);
  }
}

/** World y at which powder comes to hang over the lying snow below it: air cannot carry it down into that. */
function floorUnder({ x, y, size }: Mote, scene: Scene): number {
  let floor = Infinity;
  for (const surface of scene.surfaces) {
    if (!surface.active || !surface.field || columnAt(surface, x) < 0) continue;
    const top = topAt(surface, x);
    if (y <= top) floor = Math.min(floor, top - RESTS_AT * size);
  }
  return floor;
}
