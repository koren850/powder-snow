/** What an element does to the balls beside it when the page moves it. */
import { closestOnRounded } from '../geometry';
import { STEP, type Bond, type Rect, type Scene, type Surface } from '../model';
import type { SettledBall } from './ball';
import { shift } from './keep-inside';
import { joinedWith } from './stack';

const FASTEST = 200; // px/s that a ball gets from it: a page moves its elements far faster than snow could stand

/**
 * Pushes the balls that stood beside an element along with the side that came at them, however fast it came. A stack
 * goes in one piece. `before` is where the element was.
 */
export function shove(
  surface: Surface,
  before: Rect,
  balls: readonly SettledBall[],
  bonds: readonly Bond[],
  scene: Scene,
): void {
  const { x, y, width, height } = surface;
  for (const ball of balls) {
    if (ball.held || ball.y < y || ball.y > y + height) continue;
    const { radius } = ball;
    const toRight = ball.x >= before.x + before.width ? x + width + radius - ball.x : 0;
    const toLeft = ball.x <= before.x ? x - radius - ball.x : 0;
    const by = toRight > 0 ? toRight : Math.min(0, toLeft);
    if (by === 0) continue;
    const stack = [...joinedWith([ball], bonds)] as SettledBall[];
    // With no room between it and the side of the page the ball is caught (physics/squeezed.ts).
    const hasRoom = (one: SettledBall) => one.x + by >= one.radius && one.x + by <= scene.width - one.radius;
    if (stack.some((one) => one.held || !hasRoom(one))) continue;
    shift(stack, by);
    const speed = Math.sign(by) * Math.min(FASTEST, Math.abs(by) / STEP);
    for (const one of stack) if (one.vx * by <= 0 || Math.abs(one.vx) < Math.abs(speed)) one.vx = speed;
  }
}

/** Puts every ball that an element of the window, such as a sticky header, comes over behind it until it is clear. */
export function slipBehind(surface: Surface, balls: readonly SettledBall[]): void {
  for (const ball of balls) if (isOnto(ball, surface)) ball.behind = surface.id;
}

/** Whether the ball is behind this element. Once it has come clear of it, it is not. */
export function isBehind(ball: SettledBall, surface: Surface): boolean {
  if (ball.behind !== surface.id) return false;
  if (!isOnto(ball, surface)) ball.behind = -1;
  return ball.behind === surface.id;
}

function isOnto({ x, y, radius }: SettledBall, surface: Surface): boolean {
  return closestOnRounded(surface, surface.radius, x, y).distance < radius;
}
