/** The data shapes that modules share. See docs/architecture.md, sections 3 and 6.2. */
import type { Settings } from './settings/definitions';

export const CELL = 3; // px per snow column: fine enough for a footprint, cheap enough for a wide page
export const HALF_WIDTH = 0.5; // of the radius: the flat that a loaded ball settles to (rest.ts) is this wide each way
export const STEP = 1 / 60; // seconds per simulation step, the same on every screen
export const GRAVITY = 1500; // px/s² at gravity 1; a dropped ball was measured at 1490
export const SHAKEN = 1e-3; // px/s in `SnowField.flow`: something has just touched this resting edge

/** An axis-aligned box in world px: `x`, `y` is its top left corner, and y points down. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A 'surface' is an element that snow lies on, a 'solid' one that only balls hit, the 'ground' the bottom of the page. */
export type SurfaceKind = 'surface' | 'solid' | 'ground';

/** An obstacle as measured on the page. */
export interface SurfaceSpec extends Rect {
  id: number;
  radius: number; // corner radius
  kind: 'surface' | 'solid';
  active: boolean; // false while the element is hidden
  pinned?: boolean; // it keeps its place in the window while the page scrolls under it
}

export interface Surface extends Rect {
  id: number; // 0 is the ground
  radius: number; // corner radius
  kind: SurfaceKind;
  active: boolean;
  field: SnowField | null; // null for a solid
  owed?: number; // px of snow to cover it with once it is in sight
  openingUntil?: number; // s of world age until which a wider size still belongs to its arrival
}

/** The snow lying on one surface, one value per column. All heights are px, measured upwards from the base. */
export interface SnowField {
  start: number; // x of column 0, relative to surface.x (negative: the lip)
  columns: number;
  base: Float64Array; // how far the rounded top is below surface.y
  depth: Float64Array; // all snow above the base
  firm: Float64Array; // the pressed part of depth, never more than depth
  // Depth is the amount of snow; where it has been handled or pressed, the same snow stands lower (geometry.ts).
  packed: Float64Array; // the dense part of depth. Dense snow need not be firm: a pushed heap is, and still slides
  give: number; // share of its height that snow loses by becoming dense
  yields: number; // the share it loses under the weight of a ball; 0 where balls rest on top
  bonded: Float64Array; // the part of depth that has frozen together (section 4.10)
  hold: number; // px of vertical face that frozen snow holds up; 0 where snow does not cling
  freezing: boolean; // some of it has moved and not yet frozen together again
  cap: Float64Array; // natural maximum depth
  room: Float64Array; // the part of `cap` set by what is near: ends and elements above; Infinity when open
  late: Float64Array; // px by which snow gathers later here, on a rounded end, than in the middle
  capacityOf: string; // what `cap`, `room` and `late` were worked out from; '' when they were not yet
  walled: [boolean, boolean]; // left and right end have no gap beside them for snow to fall through
  // Balls standing in the snow. Snow fills a column up to the underside of the ball; what is more lies on the ball.
  ceiling: Float64Array; // height of that underside; Infinity when free
  roof: Float64Array; // height of the ball's top there; no higher than `ceiling` if nothing can pass over
  gap: Float64Array; // px of open air between balls one above another, all below `roof`
  flow: Float64Array; // px/s of a slide across the edge after each column, positive to the right; 0 at rest
  flux: number; // snow lifted by the wind and not yet put down, px²
  passing: Float32Array; // px²/s the wind last carried over each column, for drawing it
  awake: boolean; // may still slide
  version: number; // increases when the shape changes
  before: Float64Array; // how high every column stood before the last step, for drawing between steps
  versionBefore: number; // and the version that was
}

/** Everything that stands still: the obstacles, and the size of the content they stand in. */
export interface Scene {
  surfaces: Surface[]; // the ground is first, when there is one
  width: number; // px; its sides are walls
  height: number; // px
}

/** A snowball: a round body that holds an amount of snow. */
export interface Ball {
  id: number; // counts up, so that a smaller one is an older ball
  x: number; // of the middle, world px
  y: number;
  angle: number; // rad, clockwise
  vx: number; // px/s
  vy: number; // px/s, down
  spin: number; // rad/s
  previousX: number; // position one step ago, for drawing between steps
  previousY: number;
  previousAngle: number;
  radius: number; // px, follows from `area` (geometry.ts)
  area: number; // snow it holds, px²
  mass: number; // radius³
  inertia: number;
  support: number; // surface id it rests on, -1 for none
  level: number; // 1 at the bottom of a stack
  held: boolean; // the hand has it
  asleep: boolean; // at rest, and not simulated until something disturbs it
  calmFor: number; // seconds it has been still
  seed: number; // outline irregularity, drawing only
  flat: number; // share of the radius flattened off its underside once it has settled
  flatTurn: number; // rad the flat has turned from level, as a stack rocks on it
}

/** One joint between two balls. Only physics/bonds.ts reads the solver values. */
export interface Bond {
  a: Ball;
  b: Ball;
  age: number; // seconds; a young joint is weak
  load: number; // above 1 the joint breaks
  dirA: number; // where the joint sits, as an angle in ball a's own frame
  dirB: number; // the same for ball b
  turn: number; // the angle between the balls that the joint holds
  impulseX: number; // impulses kept from the last substep, to start the next one
  impulseY: number;
  impulseTurn: number;
}

/** The hand holding a ball. */
export interface Grip {
  ball: Ball;
  goalX: number; // where the pointer wants the ball's middle, world px
  goalY: number;
  offsetX: number; // from the ball's centre to where it was taken
  offsetY: number;
  met?: Map<number, Float64Array>; // by surface id, the depths the hand first found there
}

/** A moving pointer that shoves balls. */
export interface Pusher {
  x: number; // world px
  y: number;
  vx: number; // px/s
  vy: number;
  radius: number; // px
}

/** Falling flakes. Only the first `count` entries of each array are alive. */
export interface Flakes {
  count: number;
  x: Float32Array; // world px
  y: Float32Array;
  vx: Float32Array; // px/s
  vy: Float32Array;
  size: Float32Array; // diameter in px before the flakeSize setting; one that has just joined is still growing
  fullSize: Float32Array; // what it grows to
  drift: Float32Array; // px/s sideways of its own
  phase: Float32Array; // where the flake is in its flutter, rad
  hidden: Uint8Array; // 1 while it falls behind an element
  begun: boolean; // the sky has been filled once
}

/** Crumbs: snow in the air. Unlike flakes, each carries an area that is conserved. */
export interface Grains {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  previousX: Float32Array; // position one step ago, for drawing between steps: a splash turns a sharp corner
  previousY: Float32Array;
  area: Float64Array; // px²: in full, as snow is counted to the last bit
  kind: Uint8Array; // one of GRAIN
  age: Float32Array; // s; below 0, a piece of a broken ball that has still to reach what the ball hit (air/pieces.ts)
  splashX: Float32Array; // px/s that such a piece is thrown off at when it gets there
  splashY: Float32Array;
  turn: Float32Array; // rad that it has turned, to be seen only
}

/**
 * What a grain is. Fines and lumps are pieces of a broken ball; a lump that has come to rest lies on the snow. A patch
 * is snow stuck on an upright face; its vx is the way out of that face, 1 or -1.
 */
export const GRAIN = { spray: 0, fine: 1, lump: 2, patch: 3, lying: 4 } as const;

/** A puff of the fine powder a burst leaves hanging for a moment. Only to be seen: it carries no snow. */
export interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number; // px across at birth
  age: number; // as a share of its life, 0 to 1
  life: number; // s
}

/**
 * Snow seen racing along in the wind. It is only a picture of what `SnowField.passing` carries, and holds no area.
 * Only the first `count` entries are alive.
 */
export interface Streaks {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  life: Float32Array; // s left
  home: (Surface | null)[]; // the surface it hops along; null once it has left it and floats
}

export interface Velocity {
  x: number;
  y: number;
}

export interface Air {
  readonly still?: boolean; // no wind at all, not even from a passing pointer: `speedAt` is 0 everywhere
  readonly average: number; // px/s sideways, as steady as the weather: no gusts, puffs or shelter
  readonly travelled: number; // px the air has moved so far
  speedAt(x: number, y: number): number; // horizontal, px/s
}

/** The air as falling flakes feel it: light enough to follow it up, down and round. */
export interface FlakeAir {
  readonly average: number; // px/s, 0 in still air
  velocityAt(x: number, y: number, out: Velocity): void; // px/s
}

/** Takes loose snow that is leaving a field. What comes off the end of an element in lumps names that element. */
export type Spill = (x: number, y: number, area: number, vx: number, off?: Surface) => void;

/** Running totals of snow that entered and left the world, px². */
export interface Ledger {
  created: number;
  lost: number;
}

/**
 * Why a ball broke: 'impact' is a hard hit, or an element that came down on it; 'size' is one over `maxRadius`;
 * 'limit' is one more than `maxBalls`.
 */
export type BreakReason = 'impact' | 'size' | 'limit';

export type WorldEvent =
  | { type: 'snowman'; x: number; y: number; balls: number }
  | { type: 'break'; x: number; y: number; radius: number; reason: BreakReason };

export type PointerKind = 'mouse' | 'touch' | 'pen';

/** Where the pointer was at one moment, as the hand is told it. */
export interface PointerSample {
  x: number; // world px
  y: number;
  time: number; // seconds, from any fixed start
  kind: PointerKind;
}

/** What the cursor should say: there is something to take hold of, or it is being held. */
export type CursorHint = 'none' | 'grab' | 'grabbing';

export type { Settings };
