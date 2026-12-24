/** The one wind that flakes, crumbs, balls and lying snow all feel (architecture, section 4.8). */
import { clamp, createRandom, smoothstep } from '../../math';
import type { Air, Ball, FlakeAir, Settings, Surface, Velocity } from '../../model';
import { Detour } from './detour';
import { createEddies, sampleEddies } from './eddies';
import { Puffs } from './puffs';
import { Shelter } from './shelter';
import { Swirls } from './swirls';

const STORM_WIND = 250; // px/s a full storm adds, enough to roll small balls
const GUST_TILE = 1800; // px; its waves are 600 px and longer, about half a page, so you see a gust cross
const GUST_STRENGTH = 0.55; // share of the wind that the strongest gust adds or removes
const EDDY_TILE = 500; // px; curls of 170 px and more, a few on the screen at once
const EDDY_SINK = 14; // px/s; curls settle through the gusts, so the two never repeat together
const EDDY_STRENGTH = 0.12; // share of the wind in the strongest curl; much more and neighbours part like insects
const EDDY_FLOOR = 22; // px/s; the strongest curl in a light breeze, about what a flake falls
const BREEZE = 20; // px/s of wind by which the curls of a breeze are all there, so that still air stays still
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
  private gustiness = 0;
  private mouseWind = 1;
  private travelled = 0; // px the air has moved; gusts are fixed in the air and ride along with it

  constructor(seed: number) {
    this.tile = createEddies(createRandom(seed));
  }

  step(dt: number, settings: Settings, surfaces: readonly Surface[], balls: readonly Ball[]): void {
    const direction = settings.wind < 0 ? -1 : 1; // a storm in still air blows to the right
    this.speed = settings.wind + direction * STORM_WIND * settings.storm;
    this.gustiness = settings.gustiness;
    this.mouseWind = settings.mouseWind;
    this.travelled += this.speed * dt;
    this.age += dt;
    this.shelter.update(surfaces, balls);
    if (this.speed !== 0) this.detour.update(surfaces);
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
    return this.speed * gust * this.shelter.factorAt(x, y, Math.sign(this.speed)) + puff;
  }

  /**
   * Both speeds of the air at a world position as a flake feels it: gusts and curls, round the elements, and the
   * swirls left by whatever has passed. It gathers flakes nowhere, so the sky stays evenly filled.
   */
  velocityAt(x: number, y: number, out: Velocity): void {
    out.x = 0;
    out.y = 0;
    const speed = this.speed;
    if (speed !== 0) {
      this.gustAt(x, y);
      const gust = this.gustiness * GUST_STRENGTH;
      out.x = speed * Math.max(0, 1 + gust * this.sample.x);
      out.y = speed * gust * this.sample.y;

      const curls =
        this.gustiness * (EDDY_FLOOR * smoothstep(0, BREEZE, Math.abs(speed)) + EDDY_STRENGTH * Math.abs(speed));
      const carried = (x - this.travelled) / EDDY_TILE;
      sampleEddies(this.tile, carried, (y - EDDY_SINK * this.age) / EDDY_TILE, this.sample);
      out.x += curls * this.sample.x;
      out.y += curls * this.sample.y;
      this.detour.bend(x, y, speed, out);
    }
    this.swirls.addTo(x, y, out);
  }

  /** A fast pointer passing through, moving at (vx, vy) px/s. */
  stir(x: number, y: number, vx: number, vy = 0): void {
    this.puffs.add(x, y, vx, this.mouseWind);
    this.swirls.add(x, y, vx, vy, POINTER_REACH, clamp(this.mouseWind, 0, 2));
  }

  private stirWakes(balls: readonly Ball[]): void {
    for (const ball of balls) {
      if (ball.vx * ball.vx + ball.vy * ball.vy < WAKE_SPEED * WAKE_SPEED) continue;
      this.swirls.add(ball.x, ball.y, ball.vx, ball.vy, ball.radius + WAKE_WIDENING, 1);
    }
  }

  /** Reads the gust, fixed in the air and riding along with it, into `sample`. */
  private gustAt(x: number, y: number): void {
    sampleEddies(this.tile, (x - this.travelled) / GUST_TILE, y / GUST_TILE, this.sample);
  }
}
