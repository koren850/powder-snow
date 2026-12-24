/** Pieces of a broken ball on their way to what it hit: they go on as the ball did, and splash when they get there. */
import { roundedTop } from '../../geometry';
import { chanceOf } from '../../math';
import type { Grains, Scene } from '../../model';
import { topAt } from '../../snow/field';

const SPIN = [1, 3] as const; // rad/s: any faster, and a piece a few px across flickers instead of turning

/** Moves piece `i` on. Returns what is left of `dt` for its own flight: nothing until it has arrived. */
export function goOn(grains: Grains, i: number, dt: number, scene: Scene): number {
  const age = grains.age[i]!;
  if (age >= 0) return dt;
  const time = Math.min(-age, dt);
  const x = grains.x[i]! + grains.vx[i]! * time;
  const y = grains.y[i]! + grains.vy[i]! * time;
  // Snow that has piled up in the meantime, or a wall beside the hit, is met before that.
  const met = isInside(scene, x, y);
  if (!met) {
    grains.x[i] = x;
    grains.y[i] = y;
  }
  if (!met && time < -age) {
    grains.age[i] = age + dt;
    return 0;
  }
  grains.vx[i] = grains.splashX[i]!;
  grains.vy[i] = grains.splashY[i]!;
  grains.age[i] = 0;
  return dt - time;
}

function isInside(scene: Scene, x: number, y: number): boolean {
  if (x < 0 || x > scene.width) return true;
  return scene.surfaces.some((surface) => {
    if (!surface.active || x < surface.x || x > surface.x + surface.width) return false;
    const top = surface.field
      ? topAt(surface, x)
      : surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
    return y > top && (surface.kind === 'ground' || y < surface.y + surface.height);
  });
}

/** The slow turn of a piece in the air, rad/s: its own, and either way round. */
export function spinOf(area: number): number {
  const chance = chanceOf(area);
  return (SPIN[0] + (SPIN[1] - SPIN[0]) * chance) * (chanceOf(chance) < 0.5 ? -1 : 1);
}
