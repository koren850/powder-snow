/** Small scenes the physics tests share. */
import { areaForRadius } from '../../src/geometry';
import type { Ball, Surface } from '../../src/model';
import type { World } from '../../src/world';

export const BOX_TOP = 400;
export const GROUND = 900;

/** Adds a ball and books its snow, so that conservation still adds up. */
export function ball(world: World, x: number, y: number, radius: number, vx = 0, vy = 0): Ball {
  const added = world.balls.add(x, y, areaForRadius(radius), vx, vy);
  world.ledger.created += added.area;
  return added;
}

export function surface(world: World, id: number): Surface {
  return world.scene.surfaces.find((candidate) => candidate.id === id)!;
}

/**
 * Snow on a surface with a depth given for every x. `firm` is how much of it is pressed; by default all of it.
 */
export function laySnow(
  world: World,
  id: number,
  depth: (x: number) => number,
  firm: (depth: number) => number = (all) => all,
): void {
  const target = surface(world, id);
  const field = target.field!;
  for (let column = 0; column < field.columns; column++) {
    const x = target.x + field.start + (column + 0.5) * 3;
    const value = Math.max(0, depth(x));
    world.ledger.created += (value - field.depth[column]!) * 3;
    field.depth[column] = value;
    field.firm[column] = firm(value);
  }
  field.version++;
}

export function speed(one: Ball): number {
  return Math.hypot(one.vx, one.vy);
}
