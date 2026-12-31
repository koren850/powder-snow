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
import { SWIPE_PACE, trailTime } from '../physics/hand-forces';
import { plough } from '../snow/plough';
import { endStroke } from '../snow/stroke';
import { gather, scoop, snowAt, SNOW_REACH } from './snow-grab';

const PLOUGH_RADIUS = 9; // px at ploughSize 1: about the tip of a mouse arrow
const BALL_REACH = 4; // px of forgiveness around a ball's outline
// A slow sweep through snow rolls it up into a ball, and a quick one only pushes it.
const ROLL_PACE = 450; // px/s, the quickest sweep that rolls a ball up
const PACE_SHARE = 0.2; // of the difference that the pace takes up in a step: pointer events come unevenly
const ROLL_START = 45; // px of slow sweeping before a ball forms
const ROLL_GAP = 3; // px from the pointer to the ball that it rolls
const TURNED_BACK = 6; // px back after which the hand leaves the ball where it is
const PARKED_SPEED = 15; // px/s under which a ball that the hand has left is let go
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

/** A ball that the pointer rolls before it with no button down. It is held softly: it stops with the hand. */
interface Rolling {
  ball: Ball;
  side: number; // -1 or 1: the way it is rolled
  furthest: number; // how far that way the pointer has come
  parking: boolean; // the hand has left it, or passed it: it is brought to rest
}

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
  private readonly spill: Spill = (x, y, area, vx, off) => {
    (off ? this.rubble : this.powder).push({ x, y, area, vx, off });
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
  private pace = 0; // px/s sideways, evened out
  private pushed = 0; // px of slow sweeping through snow, one way
  private rolling: Rolling | null = null;
  private released: Ball | null = null; // not pushed until the pointer has left it, or a throw would be spoiled

  constructor(context: HandContext) {
    this.context = context;
  }

  get cursor(): CursorHint {
    if (this.context.balls.grip && !this.rolling) return 'grabbing';
    const pointer = this.pointer;
    return pointer && this.hit(pointer.x, pointer.y) ? 'grab' : 'none';
  }

  /** What a press here would take hold of. Within 6 px of snow counts. */
  hit(x: number, y: number): 'ball' | 'snow' | null {
    const { balls } = this.context;
    if (balls.under(x, y, BALL_REACH)) return 'ball';
    // Beside a ball a press takes it too, but not from a link or a button.
    return balls.under(x, y, this.ballReach()) || snowAt(this.context.scene, x, y, this.snowReach()) ? 'snow' : null;
  }

  /** False leaves the press to the page. */
  down(sample: PointerSample): boolean {
    const { balls } = this.context;
    this.stopRolling();
    if (balls.grip) return false;
    this.sweep();
    this.endStrokes(); // what the ball does to the snow, the next push has to find

    const existing = balls.under(sample.x, sample.y, this.ballReach());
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
    this.stopRolling();
    if (balls.grip) {
      this.released = balls.grip.ball;
      balls.release();
      this.sweptX = sample.x;
      this.sweptY = sample.y;
    } else {
      this.sweep();
    }
    // A lifted finger is gone, also from a ball that it has only just met; a mouse or pen stays and goes on hovering.
    if (sample.kind !== 'touch') return;
    this.stopRolling();
    this.forget();
  }

  /** Puts a held ball down without a throw. Also called when a hovering pointer leaves. */
  cancel(): void {
    const { balls } = this.context;
    this.rolling = null;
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
    if (this.rolling?.ball !== grip?.ball) this.rolling = null; // it broke
    if (!grip || this.rolling) {
      this.sinceSwept += dt;
      this.keepPace(dt);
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
    if (!grip || this.rolling) return;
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

  private ballReach(): number {
    return BALL_REACH + (this.pointer?.kind === 'touch' ? 0 : this.ploughRadius());
  }

  /** The pace as the hand has it: where time runs slower than the clock, the snow sees it hurry. */
  private get seenPace(): number {
    return Math.abs(this.pace) * this.context.settings.timeScale;
  }

  /** Measures how quickly, and for how long, the hand has been sweeping one way. */
  private keepPace(dt: number): void {
    const step = (this.pointer?.x ?? this.sweptX) - this.sweptX;
    this.pace += (step / dt - this.pace) * PACE_SHARE;
    const isSideways = Math.abs(step) >= Math.abs((this.pointer?.y ?? this.sweptY) - this.sweptY);
    const isSlow = isSideways && step * this.pace >= 0 && this.seenPace < ROLL_PACE;
    this.pushed = isSlow && this.sinceSwept < PAUSE ? this.pushed + Math.abs(step) : 0;
  }

  /** Takes a ball in front of the pointer along, or rolls one up from the snow there. */
  private startRolling(pointer: PointerSample): void {
    const { balls, scene, settings } = this.context;
    const stepX = pointer.x - this.sweptX;
    if (this.ploughRadius() <= 0 || Math.abs(stepX) <= Math.abs(pointer.y - this.sweptY)) return;
    const side = Math.sign(stepX);
    let ball: Ball | null = balls.besideOf(pointer.x, pointer.y, side, this.ploughRadius());
    // A hand that circles round a ball, comes down onto it or leaves it is reaching for it, and does not push.
    const isPushing = this.pushed > ROLL_START || this.seenPace > SWIPE_PACE;
    if (ball && (ball === this.released || !isPushing)) return;
    const canStart = settings.pickup > 0 && balls.list.length < settings.maxBalls;
    if (!ball && canStart && this.pushed > ROLL_START) {
      const x = pointer.x + side * this.ploughRadius();
      if (x > 0 && x < scene.width && !balls.under(x, pointer.y, BALL_REACH))
        ball = scoop(this.context, x, pointer.y, SNOW_REACH);
      if (ball) ball.vx = this.pace; // of the snow that was being pushed
    }
    if (!ball) return;
    balls.grab(ball, ball.x, ball.y);
    this.rolling = { ball, side, furthest: pointer.x, parking: false };
    this.pushed = 0;
    this.roll(this.rolling, pointer);
  }

  /** Keeps the ball just in front of the pointer, and lets go of it once it lies still or the hand has gone. */
  private roll(rolling: Rolling, pointer: PointerSample): void {
    const { ball, side } = rolling;
    const grip = this.context.balls.grip!;
    // It may run into the ball a little: one that takes up snow trails a quick hand for a moment.
    const isPast = (ball.x - pointer.x) * side < -ball.radius;
    const isBeyond = Math.abs(pointer.y - ball.y) > ball.radius + 2 * this.ploughRadius();
    // Deep snow lifts the ball off a hand that sweeps through it low down, and that hand still rolls it.
    const isInSnow = pointer.y > ball.y && snowAt(this.context.scene, ball.x, pointer.y, SNOW_REACH) !== null;
    const isAway = isBeyond && !isInSnow;
    if ((pointer.x - rolling.furthest) * side > 0) rolling.furthest = pointer.x;
    const hasTurned = (rolling.furthest - pointer.x) * side > TURNED_BACK;
    if (!rolling.parking && (isPast || isAway || hasTurned)) {
      rolling.parking = true;
      grip.goalX = ball.x;
    }
    // The outline is nearer its middle at the height of the pointer than at that of the middle.
    const halfWidth = Math.sqrt(Math.max(0, ball.radius ** 2 - (pointer.y - ball.y) ** 2));
    // Ahead by as much as a ball trails what it follows, or the pointer would run over it.
    const lead = this.pace * trailTime(ball, this.context.settings);
    if (!rolling.parking) grip.goalX = pointer.x + side * (halfWidth + ROLL_GAP) + lead;
    grip.goalY = ball.y;
    const isStill = Math.abs(ball.vx) < PARKED_SPEED;
    if (isStill && (rolling.parking || this.sinceSwept > PAUSE)) this.stopRolling();
  }

  private stopRolling(): void {
    if (!this.rolling) return;
    const { ball } = this.rolling;
    this.rolling = null;
    ball.vx = ball.vy = ball.spin = 0;
    this.context.balls.release();
    this.released = ball;
  }

  /** Ploughs, pushes and stirs along the way the pointer has come since the last step. */
  private sweep(): void {
    const pointer = this.pointer;
    const { balls, wind } = this.context;
    if (this.rolling && pointer) this.roll(this.rolling, pointer);
    if (!pointer || (pointer.x === this.sweptX && pointer.y === this.sweptY)) {
      if (this.sinceSwept > PUSH_LINGER) balls.pusher = null;
      return;
    }
    this.sinceSwept = 0;
    this.hasSwept = true;
    balls.pusher = null;

    if (this.released && !balls.under(pointer.x, pointer.y, this.ploughRadius() + ROLL_GAP)) this.released = null;
    if (!this.rolling) this.startRolling(pointer);
    // The ball clears the way itself, and leaves a track.
    if (!this.rolling) this.ploughPath(this.sweptX, this.sweptY, pointer.x, pointer.y);
    this.sweptX = pointer.x;
    this.sweptY = pointer.y;
    wind.stir(pointer.x, pointer.y, this.velocityX, this.velocityY);

    if (this.rolling || this.released) return;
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
