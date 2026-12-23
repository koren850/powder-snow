/**
 * The face, arms and scarf of a snowman. They are drawn upright along the stack, not turned with the balls, so the face
 * never ends up sideways.
 */
import type { Theme } from './theme';

const EYE_COLOR = '#2b2b30';
const ARM_COLOR = '#8a6244';
const WAVE_SECONDS = 2.4; // how long one arm waves after the snowman appears
const WAVE_RATE = 10; // rad/s
const WAVE_SWING = 0.45; // rad

/** How far the waving arm is turned, `age` seconds after the snowman appeared. */
export function waveAngle(age: number): number {
  if (age < 0 || age >= WAVE_SECONDS) return 0;
  // Fades in and out, so the arm does not jump.
  return Math.sin(age * WAVE_RATE) * WAVE_SWING * Math.sin((age / WAVE_SECONDS) * Math.PI);
}

export function isWaving(age: number): boolean {
  return age < WAVE_SECONDS;
}

/** Drawn around the origin, which is the centre of the head. */
export function drawFace(context: CanvasRenderingContext2D, radius: number, theme: Theme): void {
  context.fillStyle = EYE_COLOR;
  context.beginPath();
  for (const side of [-1, 1]) {
    const x = side * 0.3 * radius;
    context.moveTo(x, -0.22 * radius);
    context.arc(x, -0.22 * radius, Math.max(0.9, 0.11 * radius), 0, 2 * Math.PI);
  }
  context.fill();
  context.fillStyle = theme.nose;
  context.beginPath();
  context.moveTo(-0.02 * radius, -0.08 * radius);
  context.quadraticCurveTo(0.45 * radius, -0.02 * radius, 0.86 * radius, 0.17 * radius);
  context.quadraticCurveTo(0.4 * radius, 0.2 * radius, -0.04 * radius, 0.18 * radius);
  context.closePath();
  context.fill();
}

/** A thin stick with a small fork, from the side of the body. `lift` turns it upwards. */
function drawArm(context: CanvasRenderingContext2D, radius: number, side: -1 | 1, lift: number): void {
  context.save();
  context.scale(side, 1);
  context.translate(0.86 * radius, -0.12 * radius);
  context.rotate(-0.5 - lift);
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(0.95 * radius, 0);
  context.moveTo(0.62 * radius, 0);
  context.lineTo(0.86 * radius, -0.24 * radius);
  context.moveTo(0.72 * radius, 0);
  context.lineTo(0.92 * radius, 0.17 * radius);
  context.stroke();
  context.restore();
}

/** Drawn around the origin, which is the centre of the body. */
export function drawArms(context: CanvasRenderingContext2D, radius: number, wave: number): void {
  context.strokeStyle = ARM_COLOR;
  context.lineCap = 'round';
  context.lineWidth = Math.max(1.2, 0.09 * radius);
  drawArm(context, radius, -1, 0);
  drawArm(context, radius, 1, wave);
}

/** Drawn around the centre of the head: a band around the neck with one end hanging. */
export function drawScarf(context: CanvasRenderingContext2D, radius: number, theme: Theme): void {
  context.strokeStyle = theme.scarf;
  context.lineCap = 'round';
  context.lineWidth = Math.max(2, 0.34 * radius);
  context.beginPath();
  context.moveTo(-0.72 * radius, 0.72 * radius);
  context.quadraticCurveTo(0, 1.14 * radius, 0.72 * radius, 0.72 * radius);
  context.stroke();
  context.lineWidth = Math.max(1.8, 0.28 * radius);
  context.beginPath();
  context.moveTo(-0.42 * radius, 0.92 * radius);
  context.quadraticCurveTo(-0.62 * radius, 1.25 * radius, -0.56 * radius, 1.65 * radius);
  context.stroke();
}
