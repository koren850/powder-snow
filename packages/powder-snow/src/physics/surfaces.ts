/** Keeping the world's obstacles in step with what was measured, without losing their snow (architecture, 3.4). */
import { roundedTop } from '../geometry';
import {
  CELL,
  GRAIN,
  type Ball,
  type Grains,
  type Ledger,
  type Rect,
  type Scene,
  type Settings,
  type Spill,
  type Surface,
  type SurfaceSpec,
} from '../model';
import { applyStartDepth, setCapacity } from '../snow/capacity';
import { createField, totalArea } from '../snow/field';
import { coverWith } from '../snow/grow';
import { layoutField } from '../snow/resize';
import { sink } from '../snow/sink';
import { emitGrain } from './air/grain-store';
import type { BallSet } from './balls';
import { pushAlong } from './keep-inside';
import { meetElement, slipBehind } from './shove';
import { surfaceById } from './under-ball';

const GROUND_ID = 0;
const GROUND_THICKNESS = 1000; // px below the content; thick enough that nothing gets past it
const OPENING_TIME = 1.5; // s an element may take over each step of opening; at rest the page is read once a second
const DROPPED_COLUMNS = 4; // columns whose snow falls together when an element goes
const DROPPED_PIECE = 40; // px² of snow in a piece of it, on average, or more
const MOST_DROPPED = 350; // pieces from one element, about
const LOOSENS = 40; // px/s by which one piece can fall faster than another from the start

export interface SurfaceWorld {
  scene: Scene;
  balls: BallSet;
  settings: Settings;
  ledger: Ledger;
  seed: number;
  age: number; // s
  spill: Spill;
  grains: Grains;
  random: () => number;
  met: Set<number>; // the ids of elements that have had their starting snow
}

/** Adds, resizes or removes the ground to fit the content. */
export function fitGround(world: SurfaceWorld, width: number, height: number, ground: boolean): void {
  const { scene, balls } = world;
  scene.width = width;
  scene.height = height;
  const old = surfaceById(scene, GROUND_ID);
  balls.wakeAll();

  if (!ground) {
    if (old) removeSurface(world, old);
  } else if (!old) {
    // A target that is hidden for now has no width: the ground, with its starting snow, comes when it shows.
    if (width <= 0) return;
    const rect = { x: 0, y: height, width, height: GROUND_THICKNESS, radius: 0 };
    const surface: Surface = { ...rect, id: GROUND_ID, kind: 'ground', active: true, field: createField(width, 0, 0) };
    scene.surfaces.unshift(surface);
    refreshCapacity(world);
    world.ledger.created += applyStartDepth(surface, world.settings);
    return;
  } else {
    balls.carry(GROUND_ID, 0, height - old.y);
    old.y = height;
    const times = old.width !== width ? layoutField(old.field!, width, 0) : 1;
    old.width = width;
    if (times !== 1) balls.riseWith(old, times);
  }
  balls.mayBeOutside = true;
  refreshCapacity(world);
  if (ground) world.ledger.lost += sink(surfaceById(scene, GROUND_ID)!, Infinity);
}

/** Adds, moves and removes elements, matched by id. */
export function fitSurfaces(world: SurfaceWorld, specs: readonly SurfaceSpec[]): void {
  const { scene } = world;
  const wanted = new Set(specs.map((spec) => spec.id));
  for (const surface of [...scene.surfaces]) {
    if (surface.id !== GROUND_ID && !wanted.has(surface.id)) removeSurface(world, surface);
  }

  const opening: Surface[] = [];
  const shown: Surface[] = [];
  const resized: Surface[] = [];
  const moves: Moves = { before: new Map(), carried: new Map() };
  for (const spec of specs) {
    const surface = surfaceById(scene, spec.id);
    if (surface) {
      if (isOpening(surface, spec, world.age)) opening.push(surface);
      if (spec.active && !surface.active) shown.push(surface);
      if (spec.width !== surface.width) resized.push(surface);
      moveSurface(world, surface, spec, moves);
    } else {
      const field = spec.kind === 'surface' ? createField(spec.width, spec.radius) : null;
      const fresh: Surface = { ...spec, field };
      scene.surfaces.push(fresh);
      if (!world.met.has(spec.id)) opening.push(fresh); // one that comes back gathers snow like any other
      if (fresh.active) world.balls.wakeAll(); // it may have appeared over some
    }
  }
  meetMoved(world, moves);
  refreshCapacity(world);
  for (const surface of resized) world.ledger.lost += sink(surface, Infinity);
  for (const surface of opening) {
    world.met.add(surface.id);
    world.ledger.created += applyStartDepth(surface, world.settings);
    surface.openingUntil = world.age + OPENING_TIME;
  }
  for (const surface of [...opening, ...shown]) {
    world.ledger.created += coverWith(surface, surface.owed ?? 0, world.settings);
  }
}

/**
 * Whether the element gets its first size or is still growing to its full one. The starting snow of a card that opens
 * from nothing would otherwise be what its first sliver could hold.
 */
function isOpening(surface: Surface, spec: SurfaceSpec, age: number): boolean {
  if (!spec.active) return false;
  if (surface.width === 0 || surface.height === 0) return true;
  return spec.width > surface.width && age < surface.openingUntil!;
}

export function refreshCapacity(world: SurfaceWorld): void {
  const { scene, seed, settings } = world;
  for (const surface of scene.surfaces) {
    if (surface.field) setCapacity(surface, scene.surfaces, scene, seed, settings);
  }
}

/** What one reading of the page has moved. */
interface Moves {
  before: Map<Surface, Rect>; // where each element that moved or changed its size was
  carried: Map<Ball, Surface>; // the element that has taken a ball along
}

/**
 * Lets the balls meet the elements that have come at them, or at which they were carried. Only once all have moved: on
 * a page that scrolls, everything moves and nothing meets.
 */
function meetMoved({ balls, scene }: SurfaceWorld, { before, carried }: Moves): void {
  // When the whole page is laid out anew, elements jump over balls instead (`slipUnder` in shove.ts).
  if (before.size === 0 || balls.mayBeOutside) return;
  const { list, bonds } = balls;
  for (const carrier of [undefined, ...new Set(carried.values())]) {
    const from = carrier && before.get(carrier);
    const dx = from ? carrier.x - from.x : 0;
    const dy = from ? carrier.y - from.y : 0;
    const group = list.filter((ball) => carried.get(ball) === carrier);
    for (const surface of group.length > 0 ? scene.surfaces : []) {
      if (!surface.active || surface.kind === 'ground') continue;
      const { x, y, width, height } = before.get(surface) ?? surface;
      const seen = { x: x + dx, y: y + dy, width, height };
      if (seen.x === surface.x && seen.y === surface.y && width === surface.width && height === surface.height)
        continue;
      meetElement(surface, seen, group, list, bonds, scene);
    }
    if (!from) continue;
    // What it carries pushes the balls that it comes at.
    const others = list.filter((ball) => !carried.has(ball) && !ball.held);
    const isLevel = Math.abs(dx) > Math.abs(dy);
    pushAlong(others, bonds, isLevel ? 'x' : 'y', (isLevel ? dx : dy) < 0 ? -1 : 1, () => 0, scene.width, group);
  }
}

function moveSurface(world: SurfaceWorld, surface: Surface, spec: SurfaceSpec, moves: Moves): void {
  // A hidden element keeps its last shape, its snow and the balls on it until it returns.
  if (!spec.active) {
    if (surface.active) {
      surface.owed = 0;
      world.balls.hide(surface.id);
      world.balls.wakeAll();
    }
    surface.active = false;
    return;
  }
  world.balls.show(surface.id);
  const moved = spec.x !== surface.x || spec.y !== surface.y;
  const resized = spec.width !== surface.width || spec.radius !== surface.radius;
  if (moved) {
    for (const ball of world.balls.carry(surface.id, spec.x - surface.x, spec.y - surface.y)) {
      moves.carried.set(ball, surface);
    }
  }
  if (moved || resized || spec.height !== surface.height || !surface.active) world.balls.wakeAll();

  if (surface.field && spec.kind === 'solid') dropField(world, surface);
  const { x, y, width, height, radius, kind, active } = spec;
  const before = { ...surface };
  Object.assign(surface, { x, y, width, height, radius, kind, active });
  if (moved && spec.pinned) slipBehind(surface, world.balls.list);
  else if (before.active && (moved || resized)) moves.before.set(surface, before);
  if (kind === 'surface' && !surface.field) surface.field = createField(width, radius);
  else if (resized && surface.field) {
    const times = layoutField(surface.field, width, radius);
    if (times !== 1) world.balls.riseWith(surface, times);
  }
}

function removeSurface(world: SurfaceWorld, surface: Surface): void {
  // What was out of sight goes with it: it must not rain down from nowhere.
  for (const ball of world.balls.show(surface.id)) {
    world.ledger.lost += ball.area;
    world.balls.remove(ball);
  }
  if (surface.active) dropField(world, surface);
  else if (surface.field) world.ledger.lost += totalArea(surface.field);
  world.scene.surfaces.splice(world.scene.surfaces.indexOf(surface), 1);
  world.balls.wakeAll();
  for (const ball of world.balls.list) {
    if (ball.support === surface.id) ball.support = -1;
  }
}

/** Lets a field's snow fall as it lay, in pieces from all over its height that are drawn as large as they are. */
function dropField(world: SurfaceWorld, surface: Surface): void {
  const field = surface.field;
  if (!field) return;
  const { random } = world;
  const piece = Math.max(DROPPED_PIECE, totalArea(field) / MOST_DROPPED);
  for (let first = 0; first < field.columns; first += DROPPED_COLUMNS) {
    let area = 0;
    for (let column = first; column < Math.min(field.columns, first + DROPPED_COLUMNS); column++) {
      area += field.depth[column]! * CELL;
    }
    if (area <= 0) continue;
    const x = surface.x + field.start + (first + DROPPED_COLUMNS / 2) * CELL;
    const bottom = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
    const width = DROPPED_COLUMNS * CELL;
    for (let left = area; left > 0;) {
      const taken = Math.min(left, piece * (0.5 + random()));
      const y = bottom - (random() * area) / width;
      emitGrain(world.grains, x + (random() - 0.5) * width, y, 0, LOOSENS * random(), taken, GRAIN.fine);
      left -= taken;
    }
  }
  if (field.flux > 0) world.spill(surface.x + surface.width / 2, surface.y, field.flux, 0);
  surface.field = null;
}
