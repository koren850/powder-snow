/** Balls that an element has come down on, and that have nowhere to go. */
import { closestOnRounded } from '../geometry';
import type { Scene } from '../model';
import type { SettledBall } from './ball';
import { isBehind } from './shove';

const DEEP = { px: 3, share: 0.3 }; // of its radius, that a ball is inside an element before it counts as caught
const GIVES_AFTER = 0.25; // s; one that is only pushed aside is out sooner

/** The balls that have been caught too long to come out by themselves. */
export function findSqueezed(balls: readonly SettledBall[], scene: Scene, dt: number): SettledBall[] {
  return balls.filter((ball) => {
    if (ball.asleep) return false;
    if (ball.held || !isCaught(ball, scene)) {
      ball.squeezedFor = 0;
      return false;
    }
    ball.calmFor = 0; // or it would fall asleep in there
    ball.squeezedFor += dt;
    return ball.squeezedFor > GIVES_AFTER;
  });
}

function isCaught(ball: SettledBall, scene: Scene): boolean {
  const { x, y, radius } = ball;
  const deep = Math.max(DEEP.px, DEEP.share * radius);
  return scene.surfaces.some((surface) => {
    if (!surface.active || isBehind(ball, surface)) return false;
    if (surface.kind === 'ground') return y > surface.y; // pressed into the bottom of the page
    // Most elements are nowhere near, which is cheap to tell.
    if (x + radius < surface.x || x - radius > surface.x + surface.width) return false;
    if (y + radius < surface.y || y - radius > surface.y + surface.height) return false;
    return radius - closestOnRounded(surface, surface.radius, x, y).distance > deep;
  });
}
