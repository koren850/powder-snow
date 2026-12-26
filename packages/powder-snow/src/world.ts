/** Owns all state and runs one fixed step (architecture, sections 4.1 and 4.2). */
import { HANDLED_GIVE } from './geometry';
import { Hand, type HandContext } from './interaction/hand';
import { clamp, createRandom } from './math';
import {
  GRAIN,
  STEP,
  type Mote,
  type Flakes,
  type Grains,
  type Ledger,
  type Rect,
  type Scene,
  type Settings,
  type Spill,
  type Streaks,
  type Surface,
  type SurfaceSpec,
  type WorldEvent,
} from './model';
import { stepDust } from './physics/air/dust';
import { createFlakes, stepFlakes } from './physics/air/flakes';
import { createGrains, emitGrain, sprayGrains, stepGrains } from './physics/air/grains';
import { throwRubble, type Thrown } from './physics/air/rubble';
import { createStreaks, stepStreaks } from './physics/air/streaks';
import { Wind } from './physics/air/wind';
import { BallSet } from './physics/balls';
import { limitSpeed } from './physics/forces';
import { placeBall, placeSnowman, type Placing } from './physics/placing';
import { fitGround, fitSurfaces, refreshCapacity, type SurfaceWorld } from './physics/surfaces';
import { applyStartDepth } from './snow/capacity';
import { HOLD_HEIGHT } from './snow/cohesion';
import { drift, isBlowing } from './snow/drift';
import { emptyField, markChanged, remember, totalArea } from './snow/field';
import { coverWith, grow } from './snow/grow';
import { throwGrains } from './snow/tumble';
import { creep, relax, slide } from './snow/settle';

const FLAKE_CAPACITY = 3000;
const GRAIN_CAPACITY = 600;
const STREAK_CAPACITY = 600;
const LONGEST_FRAME = 0.1; // s; after a stall the world carries on rather than racing to catch up
const MOST_STEPS = 8; // per call; the rest is dropped
const TIME_TOLERANCE = 1e-9; // s of rounding, so that 30, 60 and 144 Hz frames add up to the same steps
// s that the browser's clock may be off a whole number of steps with the frame still counted as that many. Safari gives
// whole ms: taken at their word, frames at 60 Hz ran no step or two in every third one, which shows as a stutter.
const CLOCK_TOLERANCE = 0.002;
// s in store at the start: all but a step, so that at 60 Hz each frame shows the step it has just run. With an empty
// store it would show the one before, and snow would trail the hand by a frame.
const HEAD_START = STEP - 1e-6;
const SLIDE_EVERY = 2; // steps; for drifting, and for checking the ends for snow that falls off
const GROW_EVERY = 30; // steps; growth is far too slow to need more
const PILE_STEP = 5; // s per step when snow is piled ahead of time
const CATCH_UP_STEP = 30; // s, for time spent out of sight: a page with many elements must not freeze on return
export const LONGEST_PILE = 120; // minutes that `pile` adds at most
const FALLING = { piece: 8, most: 6, lift: 20, slowest: 0.5, fastest: 1 }; // snow that slides or blows over an edge

export class World implements HandContext {
  settings: Settings;
  readonly scene: Scene = { surfaces: [], width: 0, height: 0 }; // the ground is scene.surfaces[0] when on
  readonly balls: BallSet;
  readonly wind: Wind;
  readonly flakes: Flakes = createFlakes(FLAKE_CAPACITY);
  readonly grains: Grains = createGrains(GRAIN_CAPACITY);
  readonly dust: Mote[] = [];
  readonly streaks: Streaks = createStreaks(STREAK_CAPACITY);
  readonly hand: Hand;
  readonly ledger: Ledger = { created: 0, lost: 0 };
  readonly events: WorldEvent[] = []; // the caller empties it
  view: Rect = { x: 0, y: 0, width: 0, height: 0 };
  age = 0; // simulated seconds, drives growth

  private readonly seed: number;
  private readonly random: () => number;
  private readonly streakRandom: () => number; // its own, so that what is only seen changes nothing else
  private chosen: Settings; // as given; `settings` is what is in force
  private motionReduced = false;
  private steps = 0;
  private stored = HEAD_START; // s of frame time not yet simulated

  constructor(settings: Settings, seed: number) {
    this.seed = seed;
    this.random = createRandom(seed);
    this.streakRandom = createRandom(seed + 2);
    this.chosen = settings;
    this.settings = settings;
    this.balls = new BallSet(createRandom(seed + 1), { grains: this.grains, dust: this.dust });
    this.wind = new Wind(seed);
    this.hand = new Hand(this);
  }

  /** No falling flakes, gusts or spray, unless the settings say to ignore the visitor's wish. */
  get reducedMotion(): boolean {
    return this.motionReduced;
  }

  set reducedMotion(reduced: boolean) {
    this.motionReduced = reduced;
    this.applySettings();
  }

  setSettings(settings: Settings): void {
    const deeper = settings.startDepth > this.chosen.startDepth;
    this.chosen = settings;
    this.applySettings();
    refreshCapacity(this.surfaceWorld());
    this.balls.wakeAll();
    for (const surface of this.scene.surfaces) {
      if (!surface.field) continue;
      if (deeper) this.ledger.created += applyStartDepth(surface, this.settings);
      markChanged(surface.field);
    }
  }

  resize(width: number, height: number, ground: boolean): void {
    if (width <= 0) return; // the target is hidden: all stays as it was until it returns, as on a hidden element
    fitGround(this.surfaceWorld(), width, height, ground);
    this.soften();
  }

  /** Adds, moves and removes surfaces, matched by id. */
  setSurfaces(specs: readonly SurfaceSpec[]): void {
    fitSurfaces(this.surfaceWorld(), specs);
    this.soften();
  }

  /** Runs whole steps for the time passed. Returns alpha, the fraction of a step left over. */
  advance(seconds: number): number {
    if (this.settings.timeScale === 0) return 1; // standing still, all there is to see is the last step
    this.stored += clamp(steadied(seconds), 0, LONGEST_FRAME) * this.settings.timeScale;
    for (let step = 0; step < MOST_STEPS && this.stored >= STEP - TIME_TOLERANCE; step++) {
      this.step();
      this.stored -= STEP;
    }
    if (this.stored >= STEP - TIME_TOLERANCE) this.stored = HEAD_START;
    this.stored = Math.max(0, this.stored);
    return this.stored / STEP;
  }

  /** Exactly one STEP. */
  step(): void {
    this.steps++;
    this.age += STEP;
    const { scene, settings, wind } = this;
    for (const { field } of scene.surfaces) if (field) remember(field);
    wind.step(STEP, settings, scene.surfaces, this.balls.list);
    this.hand.step(STEP);
    this.balls.step(STEP, {
      scene,
      air: wind,
      settings,
      spill: this.pushOver,
      events: this.events,
      ledger: this.ledger,
    });
    throwRubble(this.grains, this.random, this.rubble, settings.spray > 0);
    stepGrains(this.grains, STEP, wind, scene, settings, this.ledger, this.balls.list);
    stepDust(this.dust, STEP, wind, scene);
    if (this.isQuiet()) this.flakes.count = this.streaks.count = 0;
    else {
      stepFlakes(this.flakes, STEP, this.view, wind, scene, settings, this.random);
      stepStreaks(this.streaks, STEP, this.view, wind, scene, settings, this.balls.list, this.streakRandom);
    }
    this.moveLyingSnow();
  }

  addBall(x: number, surfaceId: number | null, radius: number, vx: number, vy: number): boolean {
    const ball = placeBall(this.placing(), x, surfaceId, radius, vx, vy);
    if (!ball) return false;
    limitSpeed(ball); // at once, as it may break where it is put
    this.ledger.created += ball.area;
    return true;
  }

  addSnowman(x: number, surfaceId: number | null, balls: number, size: number): boolean {
    const area = placeSnowman(this.placing(), x, surfaceId, balls, size);
    this.ledger.created += area;
    return area > 0;
  }

  /**
   * Time passing while everything rests, when snow can only grow and smooth. Far cheaper than stepping, and it
   * leaves sleeping balls asleep. The next steps do the sliding.
   */
  rest(seconds: number): void {
    const chunk = GROW_EVERY * STEP;
    for (let left = seconds; left > TIME_TOLERANCE; left -= chunk) {
      const dt = Math.min(chunk, left);
      this.age += dt;
      for (const surface of this.scene.surfaces) {
        if (!surface.active) continue;
        this.growOn(surface, dt);
      }
    }
  }

  /** Lying snow as if this much time had passed. */
  pile(minutes: number): void {
    this.letPass(clamp(minutes, 0, LONGEST_PILE) * 60, PILE_STEP);
  }

  /** The same for time that passed unseen, a little less exact and several times faster. */
  catchUp(seconds: number): void {
    this.letPass(clamp(seconds, 0, LONGEST_PILE * 60), CATCH_UP_STEP);
  }

  private letPass(seconds: number, step: number): void {
    for (let done = 0; done < seconds; done += step) {
      const dt = Math.min(step, seconds - done);
      this.age += dt;
      for (const surface of this.scene.surfaces) {
        if (!surface.active) continue;
        this.growOn(surface, dt);
        relax(surface, this.settings, this.meltAway);
      }
    }
    this.balls.wakeAll();
  }

  /** Lying snow about `depth` px deep on the elements, as it gathers by itself, and a first layer on the ground. */
  cover(depth: number): void {
    for (const surface of this.scene.surfaces) {
      if (surface.active) this.ledger.created += coverWith(surface, depth, this.settings);
    }
    this.balls.wakeAll();
  }

  /** Removes lying snow, balls and crumbs. */
  clear(): void {
    this.hand.cancel();
    for (const { id, field } of this.scene.surfaces) {
      this.balls.show(id); // so that those waiting out of sight go too
      if (!field) continue;
      this.ledger.lost += totalArea(field);
      emptyField(field);
    }
    for (const ball of [...this.balls.list]) {
      this.ledger.lost += ball.area;
      this.balls.remove(ball);
    }
    for (let i = 0; i < this.grains.count; i++) this.ledger.lost += this.grains.area[i]!;
    this.grains.count = 0;
    this.dust.length = 0;
    this.streaks.count = 0;
  }

  /** No flakes, crumbs, blowing snow, awake balls, sliding or drifting, and no press. */
  get resting(): boolean {
    if (this.flakes.count > 0 || this.grains.count > 0 || this.dust.length > 0 || this.streaks.count > 0) return false;
    if (this.balls.grip || this.balls.pusher || this.balls.list.some((ball) => !ball.asleep)) return false;
    if (!this.wind.hasSettled(this.settings)) return false;
    const blowing = isBlowing(this.wind, this.settings);
    // Snow that has just moved is given the few seconds it takes to freeze, or it would be loose for ever.
    return this.scene.surfaces.every(
      ({ active, field }) => !active || !field || (!field.awake && !(field.hold > 0 && field.freezing) && !blowing),
    );
  }

  /** Loose snow leaving a field becomes a spray of small crumbs. */
  private readonly spill: Spill = (x, y, area, vx, lump) => {
    // With spray off, as for a visitor who asks for less motion, a broken block goes as plain crumbs.
    if (lump && this.settings.spray > 0) emitGrain(this.grains, x, y, vx, 0, area, GRAIN.lump);
    else sprayGrains(this.grains, this.random, x, y, area, vx, FALLING);
  };

  /** What a ball pushes over an end in a step is kept until the step is done, and then falls as uneven rubble. */
  private readonly rubble: Thrown[] = [];
  private readonly pushOver: Spill = (x, y, area, vx, lump) => {
    if (lump) this.rubble.push({ x, y, area, vx });
    else this.spill(x, y, area, vx);
  };

  /** While minutes pass at once there is no time to fall: what drops off an end is gone. */
  private readonly meltAway: Spill = (_x, _y, area) => {
    this.ledger.lost += area;
  };

  private isQuiet(): boolean {
    return this.motionReduced && this.chosen.reducedMotion === 'respect';
  }

  private applySettings(): void {
    this.settings = this.isQuiet() ? { ...this.chosen, gustiness: 0, spray: 0 } : this.chosen;
    this.balls.steady = this.isQuiet();
    this.soften();
  }

  /**
   * Tells every field how far its snow gives way under balls (`compaction` 1: to twice as dense) and how well it holds.
   * Snow that gives way further than handling packs it is that much fluffier, and handling packs it as far.
   */
  private soften(): void {
    const { compaction, cling } = this.settings;
    for (const { field } of this.scene.surfaces) {
      if (!field) continue;
      field.yields = compaction / (1 + compaction);
      field.give = Math.max(HANDLED_GIVE, field.yields);
      field.hold = cling * HOLD_HEIGHT;
    }
  }

  private moveLyingSnow(): void {
    const { scene, settings, wind } = this;
    for (const surface of scene.surfaces) {
      if (!surface.active) continue;
      slide(surface, settings, this.spill, 1 / SLIDE_EVERY, this.steps % SLIDE_EVERY === 0);
      if (this.steps % SLIDE_EVERY === 0) {
        throwGrains(surface, settings, this.spill);
        drift(surface, SLIDE_EVERY * STEP, wind, settings, this.spill, this.ledger);
      }
      if (this.steps % GROW_EVERY === 0) {
        this.growOn(surface, GROW_EVERY * STEP);
      }
    }
  }

  /** What time does to lying snow by itself: it grows, smooths and freezes. */
  private growOn(surface: Surface, dt: number): void {
    this.ledger.created += grow(surface, dt, this.age, this.settings);
    creep(surface, dt);
  }

  private surfaceWorld(): SurfaceWorld {
    const { scene, balls, settings, ledger, seed, age, spill } = this;
    return { scene, balls, settings, ledger, seed, age, spill };
  }

  private placing(): Placing {
    const { scene, balls, settings } = this;
    return { scene, balls, settings, viewTop: this.view.y };
  }
}

/** The time of a frame as whole steps when it is as good as that. */
function steadied(seconds: number): number {
  const whole = Math.round(seconds / STEP) * STEP;
  return whole > 0 && Math.abs(seconds - whole) <= CLOCK_TOLERANCE ? whole : seconds;
}
