/**
 * The face, arms and scarf of a snowman. They are drawn upright along the stack, not turned with the balls, so the face
 * never ends up sideways.
 */
import type { Theme } from './theme';

const EYE_COLOR = '#2b2b30';
const ARM_COLOR = '#4c4d50';
const TAIL_SHADE = 0.15; // opacity of the shade on the hanging end of the scarf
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

/**
 * Drawn around the origin, which is the centre of the head. The face looks a little up and to the left, into the light,
 * so its middle lies off that of the head and the carrot points that way.
 */
export function drawFace(context: CanvasRenderingContext2D, radius: number, theme: Theme): void {
  context.fillStyle = theme.nose;
  context.beginPath();
  context.moveTo(-0.08 * radius, -0.2 * radius);
  context.lineTo(-0.66 * radius, -0.27 * radius);
  context.lineTo(-0.1 * radius, 0.04 * radius);
  context.arc(-0.09 * radius, -0.08 * radius, 0.12 * radius, 0.5 * Math.PI, -0.5 * Math.PI, true);
  context.fill();
  context.fillStyle = EYE_COLOR;
  context.beginPath();
  for (const x of [-0.5 * radius, 0.14 * radius]) {
    context.moveTo(x, -0.44 * radius);
    context.arc(x, -0.44 * radius, Math.max(0.8, 0.09 * radius), 0, 2 * Math.PI);
  }
  context.fill();
}

/** A thin twig with a small fork, from the side of the body. `lift` turns it upwards. */
function drawArm(context: CanvasRenderingContext2D, radius: number, side: -1 | 1, lift: number): void {
  context.save();
  context.scale(side, 1);
  context.translate(0.84 * radius, -0.32 * radius);
  context.rotate(-0.6 - lift);
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(0.72 * radius, 0);
  context.moveTo(0.42 * radius, 0);
  context.lineTo(0.6 * radius, -0.2 * radius);
  context.moveTo(0.46 * radius, 0);
  context.lineTo(0.66 * radius, 0.16 * radius);
  context.stroke();
  context.restore();
}

/** Drawn around the origin, which is the centre of the body. */
export function drawArms(context: CanvasRenderingContext2D, radius: number, wave: number): void {
  context.strokeStyle = ARM_COLOR;
  context.lineCap = 'round';
  context.lineWidth = Math.max(1, 0.07 * radius);
  drawArm(context, radius, -1, 0);
  drawArm(context, radius, 1, wave);
}

/** Drawn around the centre of the head: a flat band round the neck, and one end that hangs down its right side. */
export function drawScarf(context: CanvasRenderingContext2D, radius: number, theme: Theme): void {
  context.fillStyle = theme.scarf;
  context.beginPath();
  // The hanging end is part of the same cloth, and in the shade of the head.
  context.moveTo(0.16 * radius, 0.8 * radius);
  context.lineTo(0.64 * radius, 0.8 * radius);
  context.lineTo(0.8 * radius, 2 * radius);
  context.lineTo(0.28 * radius, 2.03 * radius);
  context.fill();
  // Firefox keeps the opacity in single precision, so dividing it again would leave it off, or above 1 and ignored.
  const opacity = context.globalAlpha;
  context.globalAlpha = opacity * TAIL_SHADE;
  context.fillStyle = EYE_COLOR;
  context.fill();
  context.globalAlpha = opacity;
  context.fillStyle = theme.scarf;
  context.beginPath();
  context.moveTo(-0.84 * radius, 0.62 * radius);
  context.quadraticCurveTo(0, 0.76 * radius, 0.84 * radius, 0.62 * radius);
  context.lineTo(0.9 * radius, 0.96 * radius);
  context.quadraticCurveTo(0, 1.14 * radius, -0.9 * radius, 0.96 * radius);
  context.fill();
}
