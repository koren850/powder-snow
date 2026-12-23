/** The one wind that flakes, crumbs, balls and lying snow all feel (architecture, section 4.8). */
import { noise } from '../../math';
import type { Air, Ball, Rect, Settings, Surface } from '../../model';
import { Puffs } from './puffs';
import { Shelter } from './shelter';

const STORM_WIND = 250; // px/s a full storm adds, enough to roll small balls
const BROAD_LENGTH = 600; // px across a broad swell, about half a page, so you see it cross
const BROAD_STRENGTH = 0.35; // share of the wind that the broad swells add or remove
const SHORT_LENGTH = 170; // px across a short flurry
const SHORT_STRENGTH = 0.2; // weaker than the swells, so the air stays readable

export class Wind implements Air {
  private readonly broadSeed: number;
  private readonly shortSeed: number;
  private readonly shelter = new Shelter();
  private readonly puffs = new Puffs();
  private speed = 0; // the average wind, px/s
  private gustiness = 0;
  private mouseWind = 1;
  private travelled = 0; // px the air has moved; gusts are fixed in the air and ride along with it

  constructor(seed: number) {
    this.broadSeed = seed;
    this.shortSeed = seed + 1;
  }

  // Shelter is worked out where it is asked for, so the view is not needed.
  step(dt: number, settings: Settings, _view: Rect, surfaces: readonly Surface[], balls: readonly Ball[]): void {
    const direction = settings.wind < 0 ? -1 : 1; // a storm in still air blows to the right
    this.speed = settings.wind + direction * STORM_WIND * settings.storm;
    this.gustiness = settings.gustiness;
    this.mouseWind = settings.mouseWind;
    this.travelled += this.speed * dt;
    this.shelter.update(surfaces, balls);
    this.puffs.fade(dt);
  }

  /** Horizontal speed of the air at a world position, px/s. */
  speedAt(x: number, y: number, gustShift = 0): number {
    const puff = this.puffs.speedAt(x, y);
    if (this.speed === 0) return puff;
    return this.speed * this.gustAt(x + gustShift) * this.shelter.factorAt(x, y, Math.sign(this.speed)) + puff;
  }

  /** A fast pointer passing through, moving at `vx` px/s. */
  stir(x: number, y: number, vx: number): void {
    this.puffs.add(x, y, vx, this.mouseWind);
  }

  private gustAt(x: number): number {
    const carried = x - this.travelled;
    const swell = BROAD_STRENGTH * noise(this.broadSeed, carried / BROAD_LENGTH);
    const flurry = SHORT_STRENGTH * noise(this.shortSeed, carried / SHORT_LENGTH);
    // A very gusty lull is calm, never a wind that turns around.
    return Math.max(0, 1 + this.gustiness * (swell + flurry));
  }
}
