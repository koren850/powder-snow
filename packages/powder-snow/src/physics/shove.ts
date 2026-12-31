/** What an element does to the balls in its way when the page moves it, or them. */
import { closestOnRounded, roundedTop } from '../geometry';
import { STEP, type Ball, type Bond, type Rect, type Scene, type Surface } from '../model';
import { topAt } from '../snow/field';
import type { SettledBall } from './ball';
import { pushAlong } from './keep-inside';
import { joinedWith } from './stack';

const FASTEST = 200; // px/s that a ball gets from it: a page moves its elements far faster than snow could stand

/**
 * What happens to the balls of `group`, all of which an element has come at, or which were carried at it: `before` is
 * where it was, seen from where they are now. However fast it came, its side pushes them along, its top takes them up,
 * and one whose underside they met passes over them. What is in the way of those goes with them.
 */
export function meetElement(
  surface: Surface,
  before: Rect,
  group: readonly SettledBall[],
  balls: readonly SettledBall[],
  bonds: readonly Bond[],
  scene: Scene,
): void {
  const { x, y, width, height } = surface;
  const meets = new Set<Ball>(group.filter((ball) => ball.behind !== surface.id));
  if (meets.size === 0) return;
  const inHand = joinedWith(
    balls.filter((ball) => ball.held),
    bonds,
  );
  const free = balls.filter((ball) => !inHand.has(ball));
  const isLevel = (ball: Ball) => meets.has(ball) && ball.y >= y && ball.y <= y + height;
  const toRight = (ball: Ball) =>
    isLevel(ball) && ball.x >= before.x + before.width ? x + width + ball.radius - ball.x : 0;
  const toLeft = (ball: Ball) => (isLevel(ball) && ball.x <= before.x ? ball.x + ball.radius - x : 0);
  for (const [way, past] of [[1, toRight] as const, [-1, toLeft] as const]) {
    const pushed = pushAlong(free, bonds, 'x', way, past, scene.width);
    for (const [ball, by] of pushed) {
      const speed = Math.min(FASTEST, by / STEP);
      if (ball.vx * way < speed) ball.vx = way * speed;
    }
    // The side of the page holds some up, and they those that follow, which would all be squeezed: it passes over them.
    const heldUp = joinedWith(
      [...pushed.keys()].filter((ball) => (way > 0 ? scene.width - ball.x : ball.x) < ball.radius + 0.1),
      bonds,
    );
    const following = free.filter((ball) => !heldUp.has(ball));
    pushAlong(following, bonds, 'x', -way as 1 | -1, () => 0, scene.width, heldUp);
    slipBehind(
      surface,
      free.filter((ball) => past(ball) > ball.radius / 4),
    );
  }
  const isWithin = (ball: Ball) => meets.has(ball) && ball.x > x && ball.x < x + width;
  const riding = joinedWith(
    balls.filter((ball) => ball.support === surface.id),
    bonds,
  );
  const above = (ball: Ball) => {
    if (!isWithin(ball) || ball.y >= before.y) return 0;
    const bare = y + roundedTop(width, surface.radius, ball.x - x);
    return ball.y + ball.radius - Math.min(bare, topAt(surface, ball.x));
  };
  // One that comes from the side pushes the rest aside with what it carries, or they would hop onto its heads.
  const isFromSide = Math.abs(x - before.x) > Math.abs(y - before.y);
  const lifted = free.filter((ball) => !riding.has(ball) && (!isFromSide || meets.has(ball)));
  pushAlong(lifted, bonds, 'y', -1, above, Infinity, isFromSide ? [] : riding);
  const isUnder = (ball: Ball) => isWithin(ball) && ball.y > before.y + before.height && ball.support > 0;
  slipBehind(surface, free.filter(isUnder));
}

/** Puts every ball that an element of the window, such as a sticky header, comes over behind it until it is clear. */
export function slipBehind(surface: Surface, balls: readonly SettledBall[]): void {
  for (const ball of balls) if (isOnto(ball, surface)) ball.behind = surface.id;
}

/** Puts all balls behind the elements that have come to lie over them, but for what they rest on. */
export function slipUnder(surfaces: readonly Surface[], balls: readonly SettledBall[]): void {
  for (const surface of surfaces) {
    if (surface.active && surface.kind !== 'ground') {
      slipBehind(
        surface,
        balls.filter((ball) => ball.support !== surface.id && !ball.held),
      );
    }
  }
}

/**
 * Lets out what has come clear of the element it was behind. A stack is behind it in one piece until all of it is
 * clear, or its head would come to stand on what its base still goes by.
 */
export function comeOut(balls: readonly SettledBall[], bonds: readonly Bond[], surfaces: readonly Surface[]): void {
  const hidden = balls.filter((ball) => ball.behind >= 0);
  for (const ball of hidden) {
    const surface = surfaces.find(({ id }) => id === ball.behind);
    const stack = [...joinedWith([ball], bonds)] as SettledBall[];
    const behind = surface?.active && stack.some((one) => isOnto(one, surface)) ? surface.id : -1;
    for (const one of stack) one.behind = behind;
  }
}

/** Whether any of the ball is over the element or the snow on it. */
function isOnto({ x, y, radius }: SettledBall, surface: Surface): boolean {
  const isInSnow = y < surface.y && y + radius > topAt(surface, x);
  return isInSnow || closestOnRounded(surface, surface.radius, x, y).distance < radius;
}
