/** The types a user of the library sees (architecture, section 2.1). */
import type { BreakReason, Settings } from '../model';
import type { ElementList } from '../page/elements';
import type { PresetName } from '../settings/presets';

export interface SnowOptions {
  /** Where the snow lives. Default: the whole page. */
  target?: string | HTMLElement;
  /** Snow lands on these and balls hit them. */
  surfaces?: ElementList;
  /** Balls hit these, no snow gathers. */
  solids?: ElementList;
  /** Snow at the bottom of the target. Default true. */
  ground?: boolean;
  /** The mood to start from. Default 'claude-style'. */
  preset?: PresetName;
  /** Changes on top of the preset. */
  settings?: Partial<Settings>;
  /** Of the canvas: whether snow covers your menus and dialogs. Default 9999 for a page, 1 inside an element. */
  zIndex?: number;
  /** The same number gives the same swells, gusts and flakes each time. Default random. */
  seed?: number;
}

export interface Snow {
  readonly settings: Readonly<Settings>;
  /** The last preset applied. */
  readonly preset: PresetName;
  /** False when paused, destroyed or on a server. */
  readonly running: boolean;
  /** Changes some settings, and keeps the snow and the balls. */
  set(changes: Partial<Settings>): void;
  /** Starts again from the defaults plus this preset; earlier changes are dropped. */
  usePreset(name: PresetName): void;
  /** Returns false when there is no room for it, or when `on` is none of the surfaces. */
  addBall(options?: BallOptions): boolean;
  /** Returns false when there is no room for it, or when `on` is none of the surfaces. */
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
  resume(): void;
  /** Removes canvas, listeners, observers and style changes. */
  destroy(): void;
  /** Returns the function that stops listening. */
  on<K extends keyof SnowEvents>(name: K, handler: (event: SnowEvents[K]) => void): () => void;
}

/** Positions are px inside the target (for a page: document coordinates). */
export interface BallOptions {
  /** From the target's left edge. Default: middle of what is visible. */
  x?: number;
  /** Surface to drop onto. Default: whatever is below the top of the view. */
  on?: string | Element;
  /** Px, from 3 to the setting `maxRadius`. Default 14. */
  radius?: number;
  /** Px/s, y pointing down. */
  velocity?: { x: number; y: number };
}

export interface SnowmanOptions {
  /** As for a ball. */
  x?: number;
  /** As for a ball. */
  on?: string | Element;
  /** How many, from 2 to the setting `maxStack`. Default 3. */
  balls?: number;
  /** A multiplier, 0.4 to 1.5. Default 1. */
  size?: number;
}

export interface SnowEvents {
  /** A stack of three or more first formed. */
  snowman: { x: number; y: number; balls: number };
  /** A ball broke: it hit something, grew past `maxRadius`, or was one more than `maxBalls`. */
  break: { x: number; y: number; radius: number; reason: BreakReason };
}
