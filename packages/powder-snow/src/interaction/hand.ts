/** What the pointer does to the snow (architecture, section 5). Knows nothing about browser events. */
import { clamp, createRandom } from '../math';
import {
  CELL,
  type Ball,
  GRAIN,
  type CursorHint,
  type Grains,
  type PointerSample,
  type Pusher,
  type Scene,
  type Settings,
  type Spill,
} from '../model';
import { LARGEST_SPRAY } from '../physics/air/grain-store';
import { sprayGrains } from '../physics/air/grains';
import { piecesFor, split, sum, throwRubble, type Thrown } from '../physics/air/rubble';
import type { Wind } from '../physics/air/wind';
import type { BallSet } from '../physics/balls';
import { plough } from '../snow/plough';
import { endStroke } from '../snow/stroke';
import { gather, scoop, snowAt, SNOW_REACH } from './snow-grab';

const PLOUGH_RADIUS = 9; // px at ploughSize 1: about the tip of a mouse arrow
const BALL_REACH = 4; // px of forgiveness around a ball's outline
const STILL_DISTANCE = 3; // px: a resting hand trembles less than this
const STILL_TIME = 0.1; // s without moving before the hand counts as still
const PUSH_LINGER = 0.05; // s a push outlasts the last movement: a slow screen sends one sample for several steps
const PAUSE = 0.25; // s, and
const JUMP = 40; // px: a pointer that reappears this far away after a pause did not sweep the way there
const FASTEST_HAND = 5000; // px/s; a pointer that jumps, as on a remote screen, must not shoot snow through the page
const SHORTEST_SAMPLE_TIME = 1 / 240; // s: keeps the speed finite when two samples share a time
// What the pointer throws up in a step is fine, and flies some of it far.
const POWDER = { piece: 3, slowest: 0.25, fastest: 1 };
// Upwards speed of thrown snow, px/s, as a share of its own: a blade turns part of its motion upwards.
const LIFT_SHARE = 0.15;
const LEAST_LIFT = 30;
const MOST_LIFT = 150; // px/s; higher, and a flick rains snow over the text above
const UPRIGHT = 0.25; // sideways movement per px up or down, under which a stroke counts as straight down
const CRUMB_SEED = 1; // any number; a fixed one makes the spray repeat exactly

/** What the hand, and the gathering of snow, need of the world. */
export interface HandContext {
  readonly balls: BallSet;
  readonly scene: Scene;
  readonly wind: Wind;
  readonly grains: Grains;
  settings: Settings;
}

export class Hand {
  private readonly context: HandContext;
  private readonly random = createRandom(CRUMB_SEED);
  private readonly pusher: Pusher = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  // What the plough throws up and pushes over an end, kept until the step is done.
  private readonly powder: Thrown[] = [];
  private readonly rubble: Thrown[] = [];
  private readonly spill: Spill = (x, y, area, vx, lump) => {
    (lump ? this.rubble : this.powder).push({ x, y, area, vx });
  };

  private pointer: PointerSample | null = null;
  private velocityX = 0;
  private velocityY = 0;
  private sweptX = 0; // how far the plough has come
  private sweptY = 0;
  private sinceSwept = 0; // s
  // The side a stab straight down pushes to: the way the hand is going, and neither once it has rested.
  private heading: -1 | 0 | 1 = 1;
  private hasSwept = false;
  private restX = 0; // where the pointer last came to rest, and for how long
  private restY = 0;
  private stillFor = 0;
  private released: Ball | null = null; // not pushed until the pointer has left it, or a throw would be spoiled

  constructor(context: HandContext) {
    this.context = context;
  }

  get cursor(): CursorHint {
    if (this.context.balls.grip) return 'grabbing';
    const pointer = this.pointer;
    return pointer && this.hit(pointer.x, pointer.y) ? 'grab' : 'none';
  }

  /** What a press here would take hold of. Within 6 px of snow counts. */
  hit(x: number, y: number): 'ball' | 'snow' | null {
    if (this.context.balls.under(x, y, BALL_REACH)) return 'ball';
    return snowAt(this.context.scene, x, y, this.snowReach()) ? 'snow' : null;
  }

  /** False leaves the press to the page. */
  down(sample: PointerSample): boolean {
    const { balls } = this.context;
    if (balls.grip) return false;
    this.sweep();
    this.endStrokes(); // what the ball does to the snow, the next push has to find

    const existing = balls.under(sample.x, sample.y, BALL_REACH);
    const ball = existing ?? scoop(this.context, sample.x, sample.y, this.snowReach());
    if (!ball) return false;
    // A new ball is held by its centre, so that it comes to the pointer.
    if (existing) balls.grab(ball, sample.x, sample.y);
    else balls.grab(ball, ball.x, ball.y);
    balls.pusher = null;

    this.pointer = sample;
    this.restX = sample.x;
    this.restY = sample.y;
    this.stillFor = STILL_TIME; // gathering starts with the press
    this.aim(sample);
    return true;
  }

  /** Hovering or holding. */
  move(sample: PointerSample): void {
    const last = this.pointer;
    this.pointer = sample;
    const distance = last ? Math.hypot(sample.x - last.x, sample.y - last.y) : 0;

    if (!last || (sample.time - last.time > PAUSE && distance > JUMP)) {
      this.sweptX = sample.x;
      this.sweptY = sample.y;
      this.velocityX = 0;
      this.velocityY = 0;
    } else if (distance > 0) {
      const elapsed = Math.max(sample.time - last.time, SHORTEST_SAMPLE_TIME);
      this.velocityX = (sample.x - last.x) / elapsed;
      this.velocityY = (sample.y - last.y) / elapsed;
    }

    if (Math.hypot(sample.x - this.restX, sample.y - this.restY) > STILL_DISTANCE) {
      this.restX = sample.x;
      this.restY = sample.y;
      this.stillFor = 0;
    }
    this.aim(sample);
  }

  up(sample: PointerSample): void {
    this.move(sample);
    const { balls } = this.context;
    if (balls.grip) {
      this.released = balls.grip.ball;
      balls.release();
      this.sweptX = sample.x;
      this.sweptY = sample.y;
    } else {
      this.sweep();
    }
    // A lifted finger is gone; a mouse or pen stays and goes on hovering.
    if (sample.kind === 'touch') this.forget();
  }

  /** Puts a held ball down without a throw. Also called when a hovering pointer leaves. */
  cancel(): void {
    const { balls } = this.context;
    if (balls.grip) {
      const { ball } = balls.grip;
      ball.vx = 0;
      ball.vy = 0;
      ball.spin = 0;
      balls.release();
    }
    this.forget();
  }

  /** Ploughing and gathering. */
  step(dt: number): void {
    const grip = this.context.balls.grip;
    if (!grip) {
      this.sinceSwept += dt;
      // After a rest the snow has changed, and the next push starts on it as it is then.
      if (this.hasSwept && this.sinceSwept > PAUSE) this.rest();
      return this.sweep();
    }
    this.stillFor += dt;
    if (this.stillFor >= STILL_TIME) gather(this.context, grip.ball, dt);
  }

  private rest(): void {
    this.heading = 0;
    this.hasSwept = false;
    this.endStrokes();
  }

  private endStrokes(): void {
    this.context.scene.surfaces.forEach(endStroke);
  }

  private forget(): void {
    this.pointer = null;
    this.endStrokes();
    this.context.balls.pusher = null;
  }

  private aim(sample: PointerSample): void {
    const grip = this.context.balls.grip;
    if (!grip) return;
    grip.goalX = sample.x - grip.offsetX;
    grip.goalY = sample.y - grip.offsetY;
  }

  private ploughRadius(): number {
    return PLOUGH_RADIUS * this.context.settings.ploughSize;
  }

  /** A hovering pointer has just ploughed the snow under it down by its radius, so it reaches that much further. */
  private snowReach(): number {
    const hovering = this.pointer !== null && this.pointer.kind !== 'touch';
    return hovering ? SNOW_REACH + this.ploughRadius() : SNOW_REACH;
  }

  /** Ploughs, pushes and stirs along the way the pointer has come since the last step. */
  private sweep(): void {
    const pointer = this.pointer;
    const { balls, wind } = this.context;
    if (!pointer || (pointer.x === this.sweptX && pointer.y === this.sweptY)) {
      if (this.sinceSwept > PUSH_LINGER) balls.pusher = null;
      return;
    }
    this.sinceSwept = 0;
    this.hasSwept = true;
    balls.pusher = null;

    this.ploughPath(this.sweptX, this.sweptY, pointer.x, pointer.y);
    this.sweptX = pointer.x;
    this.sweptY = pointer.y;
    wind.stir(pointer.x, pointer.y, this.velocityX, this.velocityY);

    if (this.released && balls.under(pointer.x, pointer.y, this.ploughRadius()) === this.released) return;
    this.released = null;
    this.pusher.x = pointer.x;
    this.pusher.y = pointer.y;
    this.pusher.vx = this.velocityX;
    this.pusher.vy = this.velocityY;
    this.pusher.radius = this.ploughRadius();
    balls.pusher = this.pusher;
  }

  private ploughPath(fromX: number, fromY: number, toX: number, toY: number): void {
    const radius = this.ploughRadius();
    if (radius <= 0) return;
    // Straight up or down has no side to push to, so it parts the snow both ways.
    const upright = Math.abs(toX - fromX) <= UPRIGHT * Math.abs(toY - fromY);
    if (!upright) this.heading = toX > fromX ? 1 : -1;
    const { spray, steepness } = this.context.settings;
    // Only sideways movement casts snow: a stab downwards only parts it.
    const motion = { speed: Math.min(Math.abs(this.velocityX), FASTEST_HAND), steepness };
    // One disc per snow column leaves no ridges behind.
    const discs = Math.ceil(Math.hypot(toX - fromX, toY - fromY) / CELL);
    for (let disc = 1; disc <= discs; disc++) {
      const x = fromX + ((toX - fromX) * disc) / discs;
      const y = fromY + ((toY - fromY) * disc) / discs;
      for (const surface of this.context.scene.surfaces) {
        if (surface.active) plough(surface, x, y, radius, this.heading, spray, this.spill, motion);
      }
    }
    this.throwPowder();
    throwRubble(this.context.grains, this.random, this.rubble, this.context.settings.spray > 0);
  }

  /** Throws all that a step sends flying, from all along its way, in so many pieces that each is as large as it looks. */
  private throwPowder(): void {
    const { grains } = this.context;
    const total = sum(this.powder);
    const pieces = piecesFor(grains, total, POWDER.piece);
    const kind = total / pieces > LARGEST_SPRAY / 2 ? GRAIN.fine : GRAIN.spray;
    for (const { x, y, area, vx } of split(this.powder, total / pieces, this.random)) {
      const lift = clamp(LIFT_SHARE * Math.abs(vx), LEAST_LIFT, MOST_LIFT);
      sprayGrains(grains, this.random, x, y, area, vx, { ...POWDER, most: 1, lift, kind });
    }
    this.powder.length = 0;
  }
}
