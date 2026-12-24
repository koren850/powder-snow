/** What is under a ball: the surface it rests on, that surface's columns, and whether it is in their snow. */
import { clamp } from '../math';
import { CELL, type Ball, type Scene, type Surface } from '../model';
import { nearestColumn, standsAbove } from '../snow/field';

/** The surface that a ball's `support`, or a contact, names. */
export function surfaceById(scene: Scene, id: number): Surface | undefined {
  return scene.surfaces.find((surface) => surface.id === id);
}

/** Whether the ball is in the space above this surface where its snow lies. */
export function isOver(ball: Ball, surface: Surface): boolean {
  const field = surface.field;
  if (!field) return false;
  const from = surface.x + field.start;
  if (ball.x + ball.radius < from || ball.x - ball.radius > from + field.columns * CELL) return false;
  const column = clamp(Math.floor((ball.x - from) / CELL), 0, field.columns - 1);
  return ball.y <= surface.y + field.base[column]!;
}

/** The first and the last column under a ball, or the nearest ones where it reaches past an end. */
export function columnsUnder(ball: Ball, surface: Surface): [number, number] {
  return [nearestColumn(surface, ball.x - ball.radius), nearestColumn(surface, ball.x + ball.radius)];
}

/** Whether any snow stands as high as the ball: a diameter below its middle, no slope can bring the two together. */
export function reachesSnow(ball: Ball, surface: Surface): boolean {
  return isInSnow(ball, surface, ball.y + 2 * ball.radius);
}

/** Whether the snow from one side of the ball to the other stands higher than world `y` anywhere. */
export function isInSnow(ball: Ball, surface: Surface, y: number): boolean {
  return standsAbove(
    surface,
    y,
    nearestColumn(surface, ball.x - ball.radius),
    nearestColumn(surface, ball.x + ball.radius),
  );
}
