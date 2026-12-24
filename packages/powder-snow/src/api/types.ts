/** The types a user of the library sees (architecture, section 2.1). */
import type { BreakReason, Settings } from '../model';
import type { ElementList } from '../page/elements';
import type { PresetName } from '../settings/presets';

export interface SnowOptions {
  target?: string | HTMLElement; // where the snow lives. Default: the whole page
  surfaces?: ElementList; // snow lands on these and balls hit them
  solids?: ElementList; // balls hit these, no snow gathers
  ground?: boolean; // snow at the bottom of the target. Default true
  preset?: PresetName; // default 'claude-style'
  settings?: Partial<Settings>; // changes on top of the preset
  zIndex?: number; // default 9999 for a page, 1 inside an element
  seed?: number; // fixes swells, gusts and flakes. Default random
}

export interface Snow {
  readonly settings: Readonly<Settings>;
  readonly preset: PresetName; // the last preset applied
  readonly running: boolean; // false when paused, destroyed or on a server
  set(changes: Partial<Settings>): void; // keeps snow and balls
  usePreset(name: PresetName): void; // defaults plus preset; drops earlier changes
  addBall(options?: BallOptions): boolean; // false: no room for it
  addSnowman(options?: SnowmanOptions): boolean;
  pile(minutes: number): void; // lying snow as if this much time had passed, 0 to 120
  cover(depth: number): void; // snow about this many px deep on the elements, at most what they hold (some 90 at surfaceDepth 1), and a first layer on the ground
  clear(): void; // removes lying snow, balls and crumbs
  refresh(): void; // re-read elements and sizes now
  pause(): void;
  resume(): void;
  destroy(): void; // removes canvas, listeners, observers and style changes
  on<K extends keyof SnowEvents>(name: K, handler: (event: SnowEvents[K]) => void): () => void; // returns "off"
}

/** Positions are px inside the target (for a page: document coordinates). */
export interface BallOptions {
  x?: number; // from the target's left edge. Default: middle of what is visible
  on?: string | Element; // surface to drop onto. Default: whatever is below the top of the view
  radius?: number; // 3 to maxRadius px. Default 14
  velocity?: { x: number; y: number }; // px/s
}

export interface SnowmanOptions {
  x?: number;
  on?: string | Element;
  balls?: number; // 2 to maxStack. Default 3
  size?: number; // 0.4 to 1.5. Default 1
}

export interface SnowEvents {
  snowman: { x: number; y: number; balls: number }; // a stack of three or more first formed
  break: { x: number; y: number; radius: number; reason: BreakReason };
}
