/** The one wind that flakes, crumbs, balls and lying snow all feel (architecture, section 4.8). */
import { clamp, createRandom, smoothstep } from '../../math';
import type { Air, Ball, FlakeAir, Settings, Surface, Velocity } from '../../model';
import { Detour } from './detour';
import { createEddies, sampleEddies } from './eddies';
import { Puffs } from './puffs';
import { Shelter } from './shelter';
import { Swirls } from './swirls';

const STORM_WIND = 250; // px/s a full storm adds, enough to roll small balls
const WIND_CATCHES_UP = 0.35; // s time constant with which the wind nears a new setting,
const FASTEST_CHANGE = 500; // px/s², and no quicker than this: a storm gets up in about two seconds
const SETTLED = 1; // px/s from its setting at which the wind is there
const GUST_TILE = 1800; // px; its waves are 600 px and longer, about half a page, so you see a gust cross
const GUST_STRENGTH = 0.55; // share of the wind that the strongest gust adds or removes
const EDDY_TILE = 500; // px; curls of 170 px and more, a few on the screen at once
const EDDY_SINK = 3; // px/s; curls sink through the gusts, so the two never repeat together, and flakes fall through them
const EDDY_STRENGTH = 0.12; // share of the wind in the strongest curl; much more and neighbours part like insects
const EDDY_FLOOR = 22; // px/s; the strongest curl in a light breeze, about what a flake falls
const BREEZE = 20; // px/s of wind by which the curls of a breeze are all there, so that still air stays calm
const STILL_CURL = 5; // px/s; the strongest curl in still air, which bends a flake's path by a few px
const POINTER_REACH = 75; // px; about the width of a hand passing by
const WAKE_SPEED = 250; // px/s; a ball faster than this leaves swirls behind
const WAKE_WIDENING = 20; // px that the swirl behind a ball is wider than the ball

export class Wind implements Air, FlakeAir {
  private readonly tile: Float32Array;
  private readonly shelter = new Shelter();
  private readonly detour = new Detour();
  private readonly puffs = new Puffs();
  private readonly swirls = new Swirls();
  private readonly sample: Velocity = { x: 0, y: 0 };
  private age = 0;
  private speed = 0; // the average wind, px/s
  private begun = false;
  private gustiness = 0;
  private curls = 0; // px/s of the strongest curl in the wind as it is now
  private mouseWind = 1;
  private distance = 0; // px the air has moved; gusts are fixed in the air and ride along with it

  constructor(seed: number) {
    this.tile = createEddies(createRandom(seed));
  }

  get average(): number {
    return this.speed;
  }

  get still(): boolean {
    return this.speed === 0 && !this.puffs.alive;
  }

  get travelled(): number {
    return this.distance;
  }

  step(dt: number, settings: Settings, surfaces: readonly Surface[], balls: readonly Ball[]): void {
    this.approach(wantedSpeed(settings), dt);
    this.gustiness = settings.gustiness;
    this.curls = this.gustiness * strongestCurl(Math.abs(this.speed));
    this.mouseWind = settings.mouseWind;
    this.distance += this.speed * dt;
    this.age += dt;
    if (this.speed !== 0) {
      this.shelter.update(surfaces, balls, Math.sign(this.speed));
      this.detour.update(surfaces);
    }
    this.puffs.fade(dt);
    this.swirls.step(dt, this.speed);
    if (settings.airDrag > 0) this.stirWakes(balls);
  }

  /**
   * Horizontal speed of the air at a world position as heavy things feel it, px/s: gusts, lee and puffs. The small
   * curls pass before a ball or a drift can answer them.
   */
  speedAt(x: number, y: number): number {
    const puff = this.puffs.speedAt(x, y);
    if (this.speed === 0) return puff;
    this.gustAt(x, y);
    // A very gusty lull is calm, never a wind that turns around.
    const gust = Math.max(0, 1 + this.gustiness * GUST_STRENGTH * this.sample.x);
    return this.speed * gust * this.shelter.factorAt(x, y) + puff;
  }

  /**
   * Both speeds of the air at a world position as a flake feels it: gusts and curls, round the elements, and the
   * swirls left by whatever has passed. It gathers flakes nowhere, so the sky stays evenly filled.
   */
  velocityAt(x: number, y: number, out: Velocity): void {
    const { speed, curls } = this;
    const carried = (x - this.distance) / EDDY_TILE;
    sampleEddies(this.tile, carried, (y - EDDY_SINK * this.age) / EDDY_TILE, this.sample);
    out.x = curls * this.sample.x;
    out.y = curls * this.sample.y;
    if (speed !== 0) {
      this.gustAt(x, y);
      const gust = this.gustiness * GUST_STRENGTH;
      out.x += speed * Math.max(0, 1 + gust * this.sample.x);
      out.y += speed * gust * this.sample.y;
      this.detour.bend(x, y, speed, out);
    }
    this.swirls.addTo(x, y, out);
  }

  /** A fast pointer passing through, moving at (vx, vy) px/s. */
  stir(x: number, y: number, vx: number, vy = 0): void {
    this.puffs.add(x, y, vx, this.mouseWind);
    this.swirls.add(x, y, vx, vy, POINTER_REACH, clamp(this.mouseWind, 0, 2));
  }

  /** Whether the wind is as these settings want it, and not still getting up or dying down. */
  hasSettled(settings: Settings): boolean {
    return this.speed === wantedSpeed(settings);
  }

  /** Air has weight: a new setting is a wind getting up or dying down. A new world starts in its weather. */
  private approach(wanted: number, dt: number): void {
    const missing = wanted - this.speed;
    const most = FASTEST_CHANGE * dt;
    this.speed += clamp(missing * (1 - Math.exp(-dt / WIND_CATCHES_UP)), -most, most);
    if (!this.begun || Math.abs(wanted - this.speed) < SETTLED) this.speed = wanted;
    this.begun = true;
  }

  private stirWakes(balls: readonly Ball[]): void {
    for (const ball of balls) {
      if (ball.vx * ball.vx + ball.vy * ball.vy < WAKE_SPEED * WAKE_SPEED) continue;
      this.swirls.add(ball.x, ball.y, ball.vx, ball.vy, ball.radius + WAKE_WIDENING, 1);
    }
  }

  /** Reads the gust, fixed in the air and riding along with it, into `sample`. */
  private gustAt(x: number, y: number): void {
    sampleEddies(this.tile, (x - this.distance) / GUST_TILE, y / GUST_TILE, this.sample);
  }
}

function strongestCurl(wind: number): number {
  return STILL_CURL + EDDY_FLOOR * smoothstep(0, BREEZE, wind) + EDDY_STRENGTH * wind;
}

function wantedSpeed({ wind, storm }: Settings): number {
  const direction = wind < 0 ? -1 : 1; // a storm in still air blows to the right
  return wind + direction * STORM_WIND * storm;
}
