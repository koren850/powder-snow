/** The forces of a holding or a pushing pointer (architecture, sections 4.5 and 5). */
import { closestOnRounded, roundedTop } from '../geometry';
import { GRAVITY } from '../model';
import type { Ball, Grip, Pusher, Scene, Settings } from '../model';

const GRIP_STIFFNESS = 3600; // 1/s² for a tiny ball; with GRIP_RADIUS it gives the measured follow times
const GRIP_RADIUS = 8.6; // px; the radius at which weight has halved the stiffness
const SCRAPE_REACH = 6; // px above a surface within which a held ball scrapes down to it
const SPIN_FADE = 5; // 1/s at which a lifted ball stops spinning
const PUSH_SPEED = 600; // px/s, the fastest a shove can send a ball
const PUSH_STRENGTH = 3 * GRAVITY; // px/s²

/** Pulls the held ball towards the pointer: a critically damped spring, which cannot overshoot or tremble. */
export function applyGrip(grip: Grip, scene: Scene, settings: Settings, h: number): void {
  const { ball } = grip;
  const goal = reachableGoal(grip, scene);
  const stiffness = (GRIP_STIFFNESS * settings.gripStrength) / (1 + (ball.radius / GRIP_RADIUS) ** 2);
  const damping = 2 * Math.sqrt(stiffness);
  const divisor = 1 + h * damping + h * h * stiffness; // implicit, so no setting can make it oscillate
  ball.vx = (ball.vx + h * stiffness * (goal.x - ball.x)) / divisor;
  ball.vy = (ball.vy + h * stiffness * (goal.y - ball.y)) / divisor;
  // Down on a surface it rolls under the hand; in the air its spin dies away.
  ball.spin = goal.scraping ? ball.vx / ball.radius : ball.spin * (1 - SPIN_FADE * h);
}

/**
 * The pointer minus the grab offset, moved out of anything solid first, so the hand never pulls into it. Close above
 * a surface it goes right down, which leaves a bare track behind the ball.
 */
function reachableGoal(grip: Grip, scene: Scene): { x: number; y: number; scraping: boolean } {
  const { radius } = grip.ball;
  let x = grip.goalX;
  let y = grip.goalY;
  let scraping = false;
  for (const surface of scene.surfaces) {
    if (!surface.active) continue;
    const { normalX, normalY, distance } = closestOnRounded(surface, surface.radius, x, y);
    if (distance < radius) {
      x += normalX * (radius - distance);
      y += normalY * (radius - distance);
    }
    if (!surface.field || x < surface.x || x > surface.x + surface.width) continue;
    const face = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
    const clearance = face - (y + radius);
    if (clearance > -0.5 && clearance < SCRAPE_REACH) {
      y = face - radius;
      scraping = true;
    }
  }
  return { x: Math.min(Math.max(x, radius), scene.width - radius), y, scraping };
}

/** A moving pointer shoves the balls it runs into, and never pulls or bounces them. */
export function applyPusher(balls: readonly Ball[], pusher: Pusher, h: number): void {
  for (const ball of balls) {
    if (ball.held) continue;
    const dx = ball.x - pusher.x;
    const dy = ball.y - pusher.y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0 || distance > ball.radius + pusher.radius) continue;

    // A resting ball is only pushed sideways: pressing down on it must not launch it.
    const resting = ball.support >= 0;
    const normalX = resting ? Math.sign(dx) : dx / distance;
    const normalY = resting ? 0 : dy / distance;
    const wanted = Math.min(pusher.vx * normalX + pusher.vy * normalY, PUSH_SPEED);
    const missing = wanted - (ball.vx * normalX + ball.vy * normalY);
    if (wanted <= 0 || missing <= 0) continue;

    const change = Math.min(missing, PUSH_STRENGTH * h);
    ball.vx += normalX * change;
    ball.vy += normalY * change;
    ball.calmFor = 0; // tells a sleeping ball's owner to wake it
  }
}
