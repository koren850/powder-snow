/** What the pointer does to the snow (architecture, section 5). Knows nothing about browser events. */
import { areaForRadius, radiusForArea, roundedTop } from '../geometry';
import { createRandom } from '../math';
import {
  CELL,
  type Ball,
  type CursorHint,
  type Grains,
  type PointerSample,
  type Pusher,
  type Scene,
  type Settings,
  type Spill,
  type Surface,
  type WorldEvent,
} from '../model';
import { emitGrain } from '../physics/air/grains';
import type { Wind } from '../physics/air/wind';
import { setBallArea, type BallSet } from '../physics/balls';
import { columnAt, takeNear, topAt } from '../snow/field';
import { plough } from '../snow/plough';

const PLOUGH_RADIUS = 9; // px at ploughSize 1: about the tip of a mouse arrow
const SNOW_REACH = 6; // px: a press this close to snow takes it
const BALL_REACH = 4; // px of forgiveness around a ball's outline
const MIN_DEPTH = 0.5; // px: thinner snow looks like bare surface
const SEED_RADIUS = 3; // px: the smallest ball, which a press starts with
const GATHER_RATE = 900; // px² of snow a second into a ball that is held still
const GATHER_REACH = 8; // px around the ball that it gathers from
const STILL_DISTANCE = 3; // px: a resting hand trembles less than this
const STILL_TIME = 0.1; // s without moving before the hand counts as still
const PUSH_LINGER = 0.05; // s a push outlasts the last movement: a slow screen sends one sample for several steps
const PAUSE = 0.25; // s, and
const JUMP = 40; // px: a pointer that reappears this far away after a pause did not sweep the way there
const SHORTEST_SAMPLE_TIME = 1 / 240; // s: keeps the speed finite when two samples share a time
const CRUMB_LIFT = 120; // px/s: sprayed crumbs hop about 5 px before they fall
const CRUMB_SEED = 1; // any number; a fixed one makes the spray repeat exactly

export interface HandContext {
  readonly balls: BallSet;
  readonly scene: Scene;
  readonly wind: Wind;
  readonly grains: Grains;
  readonly events: WorldEvent[];
  settings: Settings;
}

export class Hand {
  private readonly context: HandContext;
  private readonly random = createRandom(CRUMB_SEED);
  private readonly pusher: Pusher = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  private readonly spill: Spill = (x, y, area, vx) => {
    const lift = CRUMB_LIFT * (0.5 + this.random());
    emitGrain(this.context.grains, x, y, vx, -lift, area);
  };

  private pointer: PointerSample | null = null;
  private velocityX = 0;
  private velocityY = 0;
  private sweptX = 0; // how far the plough has come
  private sweptY = 0;
  private direction: -1 | 1 = 1;
  private sinceSwept = 0; // s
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
    return this.snowAt(x, y) ? 'snow' : null;
  }

  /** False leaves the press to the page. */
  down(sample: PointerSample): boolean {
    const { balls } = this.context;
    if (balls.grip) return false;
    this.sweep();

    const existing = balls.under(sample.x, sample.y, BALL_REACH);
    const ball = existing ?? this.scoop(sample.x, sample.y);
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
      return this.sweep();
    }
    this.stillFor += dt;
    if (this.stillFor >= STILL_TIME) this.gather(grip.ball, dt);
  }

  private forget(): void {
    this.pointer = null;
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

  private snowAt(x: number, y: number): Surface | null {
    const reach = this.snowReach();
    for (const surface of this.context.scene.surfaces) {
      const field = surface.field;
      if (!surface.active || !field) continue;
      for (let at = x - reach; at <= x + reach; at += CELL) {
        const column = columnAt(surface, at);
        if (column < 0 || field.depth[column]! < MIN_DEPTH) continue;
        const bare = surface.y + field.base[column]!;
        if (y >= topAt(surface, at) - reach && y <= bare + SNOW_REACH) return surface;
      }
    }
    return null;
  }

  /** Starts a small ball from the snow at (x, y). */
  private scoop(x: number, y: number): Ball | null {
    const surface = this.snowAt(x, y);
    if (!surface) return null;
    const area = takeNear(surface, x, this.snowReach(), areaForRadius(SEED_RADIUS));
    if (area <= 0) return null;
    const bare = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
    return this.context.balls.add(x, Math.min(y, bare - radiusForArea(area)), area);
  }

  private gather(ball: Ball, dt: number): void {
    // Holding still must never make a ball so big that it collapses.
    let wanted = Math.min(GATHER_RATE * dt, areaForRadius(this.context.settings.maxRadius) - ball.area);
    const reach = ball.radius + GATHER_REACH;
    let gathered = 0;
    for (const surface of this.context.scene.surfaces) {
      if (wanted <= 0) break;
      if (!isNear(surface, ball)) continue;
      const taken = takeNear(surface, ball.x, reach, wanted);
      wanted -= taken;
      gathered += taken;
    }
    if (gathered > 0) setBallArea(ball, ball.area + gathered);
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
    balls.pusher = null;

    this.ploughPath(this.sweptX, this.sweptY, pointer.x, pointer.y);
    this.sweptX = pointer.x;
    this.sweptY = pointer.y;
    wind.stir(pointer.x, pointer.y, this.velocityX);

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
    if (toX !== fromX) this.direction = toX > fromX ? 1 : -1;
    // One disc per snow column leaves no ridges behind.
    const discs = Math.ceil(Math.hypot(toX - fromX, toY - fromY) / CELL);
    for (let disc = 1; disc <= discs; disc++) {
      const x = fromX + ((toX - fromX) * disc) / discs;
      const y = fromY + ((toY - fromY) * disc) / discs;
      for (const surface of this.context.scene.surfaces) {
        if (surface.active) plough(surface, x, y, radius, this.direction, this.context.settings.spray, this.spill);
      }
    }
  }
}

/** Whether a held ball is down among this surface's snow, or just above it. */
function isNear(surface: Surface, ball: Ball): boolean {
  if (!surface.active || !surface.field) return false;
  const bare = surface.y + roundedTop(surface.width, surface.radius, ball.x - surface.x);
  if (ball.y - ball.radius > bare + GATHER_REACH) return false;
  // Any snow beside the ball counts: it may already have emptied the spot right under itself.
  const reach = ball.radius + GATHER_REACH;
  for (let x = ball.x - reach; x <= ball.x + reach; x += CELL) {
    if (ball.y + ball.radius >= topAt(surface, x) - GATHER_REACH) return true;
  }
  return false;
}
