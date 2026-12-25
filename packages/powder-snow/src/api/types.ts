/** The types a user of the library sees (architecture, section 2.1). */
import type { BreakReason, Settings } from '../model';
import type { ElementList } from '../page/elements';
import type { PresetName } from '../settings/presets';

/** What `createSnow` accepts. All of it is optional. */
export interface SnowOptions {
  /**
   * Where the snow lives: an element, or a selector for the first element it finds. It needs a size of its own, and snow
   * never rises above its top edge. Default: the whole page.
   */
  target?: string | HTMLElement;
  /** Snow lands on these and balls hit them. Selectors are looked up inside the target. Default: none. */
  surfaces?: ElementList;
  /** Balls hit these, but no snow gathers. An element that is also a surface counts as a surface. Default: none. */
  solids?: ElementList;
  /** Whether snow gathers at the bottom of the target. Without it, what reaches the bottom is gone. Default true. */
  ground?: boolean;
  /** The mood to start from. Default 'claude-style'. */
  preset?: PresetName;
  /** Changes on top of the preset. */
  settings?: Partial<Settings>;
  /** The canvas's CSS `z-index`, a whole number. Default 9999 for a page, 1 inside an element. */
  zIndex?: number;
  /** The same number gives the same swells, gusts and flakes each time. Default: random. */
  seed?: number;
}

/** A running snow. After `destroy` every call does nothing. */
export interface Snow {
  /** A frozen copy of the settings as they are now; change them with `set`. */
  readonly settings: Readonly<Settings>;
  /** The last preset applied. */
  readonly preset: PresetName;
  /** False when paused, destroyed or on a server. Stays true while the snow rests or is out of sight. */
  readonly running: boolean;
  /** Changes some settings, and keeps the snow and the balls. Throws like `createSnow`, and then changes nothing. */
  set(changes: Partial<Settings>): void;
  /** Starts again from the defaults plus this preset; earlier changes are dropped. Lying snow and balls stay. */
  usePreset(name: PresetName): void;
  /**
   * Drops a ball.
   *
   * @returns False when there is no room for it, or when `on` is none of the surfaces.
   */
  addBall(options?: BallOptions): boolean;
  /**
   * Stands a snowman on a surface or on the ground.
   *
   * @returns False when there is no room for it, when `on` is none of the surfaces, or when `maxStack` or `maxBalls`
   * does not allow that many balls.
   */
  addSnowman(options?: SnowmanOptions): boolean;
  /** Adds lying snow as if this many minutes had passed, 0 to 120. */
  pile(minutes: number): void;
  /**
   * Lays snow about this many px deep, 0 to 200, on the elements, at most what they hold (some 90 at surfaceDepth 1),
   * and a first layer on the ground.
   */
  cover(depth: number): void;
  /** Removes lying snow, balls and crumbs. */
  clear(): void;
  /** Reads elements and sizes again now, if the page changed in a way that was not noticed. */
  refresh(): void;
  /** Stops time and drawing until `resume`; what lies there stays in sight. */
  pause(): void;
  /** Goes on after `pause`. The time spent paused is not made up. */
  resume(): void;
  /** Removes canvas, listeners, observers and style changes. */
  destroy(): void;
  /**
   * Calls `handler` each time the event happens. A handler that throws is reported, and the snow goes on.
   *
   * @returns A function that stops listening.
   */
  on<K extends keyof SnowEvents>(name: K, handler: (event: SnowEvents[K]) => void): () => void;
}

/** A ball for `addBall`. Positions are px inside the target (for a page: document coordinates). */
export interface BallOptions {
  /** Px from the target's left edge. Default: the middle of what is visible of `on`, or of the view. */
  x?: number;
  /** Surface to drop onto. Default: the highest surface below the top of the view at `x`, or else the ground. */
  on?: string | Element;
  /** Px, from 3 to the setting `maxRadius`. Default 14, or `maxRadius` if that is less. */
  radius?: number;
  /** Px/s, y pointing down. Default: none. */
  velocity?: { x: number; y: number };
}

/** A snowman for `addSnowman`. It arrives already frozen together. */
export interface SnowmanOptions {
  /** As for a ball. */
  x?: number;
  /** As for a ball. */
  on?: string | Element;
  /** How many, from 2 to the setting `maxStack`. Default 3, or `maxStack` if that is less. */
  balls?: number;
  /** A multiplier, 0.4 to 1.5. At 1 the lowest ball has a radius of 18 px. Default 1. */
  size?: number;
}

/** The events `on` can listen to, and what each passes to its handler. Positions are px inside the target. */
export interface SnowEvents {
  /** A stack of three or more first formed. `x`, `y` is the middle of its bottom ball, `balls` its height. */
  snowman: { x: number; y: number; balls: number };
  /** A ball broke. `x`, `y` is its middle and `radius` is in px. */
  break: { x: number; y: number; radius: number; reason: BreakReason };
}
