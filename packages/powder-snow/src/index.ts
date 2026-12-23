/** The public API of powder-snow (architecture, section 2). This file only connects the parts. */
import { SnowError } from './errors';
import { listen } from './interaction/listen';
import { STEP, type BreakReason, type Rect, type Settings } from './model';
import { watchElements, type ElementList, type ElementWatcher } from './page/elements';
import { createEmitter } from './page/events';
import { createPageFollower } from './page/follow';
import { createDriver, type Driver } from './page/driver';
import { checkOptions, inRange, type OptionKind } from './page/options';
import { createStage, type Stage } from './page/stage';
import { createRenderer, type Renderer } from './render/renderer';
import { themeFor } from './render/theme';
import type { PresetName } from './settings/presets';
import { resolveSettings, validateChanges } from './settings/resolve';
import { World } from './world';

export { SnowError, type SnowErrorCode } from './errors';
export { PRESET_NAMES } from './settings/presets';
export type { BreakReason, ElementList, PresetName, Settings };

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

const OPTIONS: Record<keyof SnowOptions, OptionKind> = {
  target: 'target',
  surfaces: 'elements',
  solids: 'elements',
  ground: 'boolean',
  preset: 'string',
  settings: 'object',
  zIndex: 'number',
  seed: 'number',
};
const BALL_OPTIONS: Record<keyof BallOptions, OptionKind> = {
  x: 'number',
  on: 'element',
  radius: 'number',
  velocity: 'vector',
};
const SNOWMAN_OPTIONS: Record<keyof SnowmanOptions, OptionKind> = {
  x: 'number',
  on: 'element',
  balls: 'number',
  size: 'number',
};
const PAGE_Z_INDEX = 9999; // above a page's own content
const ELEMENT_Z_INDEX = 1; // above the element's own content, below the page's menus
const MAX_PIXEL_RATIO = 2; // sharper is not visible in snow and costs four times the pixels
const DEFAULT_BALL_RADIUS = 14; // px, the size of a ball in the reference behaviour

function findTarget(target: SnowOptions['target']): HTMLElement | null {
  if (typeof target !== 'string')
    return target === document.body || target === document.documentElement ? null : (target ?? null);
  let found: Element | null;
  try {
    found = document.querySelector(target);
  } catch {
    throw new SnowError('invalid-selector', `"${target}" is not a CSS selector.`);
  }
  if (!found) throw new SnowError('target-not-found', `nothing matches the target "${target}".`);
  return found === document.body || found === document.documentElement ? null : (found as HTMLElement);
}

/** What a server gets: the options are checked, and nothing happens. */
function inertSnow(preset: PresetName, settings: Settings): Snow {
  let current = { preset, settings };
  return {
    get settings() {
      return Object.freeze({ ...current.settings });
    },
    get preset() {
      return current.preset;
    },
    running: false,
    set: (changes) => void (current = { ...current, settings: { ...current.settings, ...validateChanges(changes) } }),
    usePreset: (name) => void (current = { preset: name, settings: resolveSettings(name) }),
    addBall: () => false,
    addSnowman: () => false,
    pile: () => {},
    clear: () => {},
    refresh: () => {},
    pause: () => {},
    resume: () => {},
    destroy: () => {},
    on: () => () => {},
  };
}

function liveSnow(options: SnowOptions, startPreset: PresetName, startSettings: Settings): Snow {
  if (!document.body)
    throw new SnowError('target-not-found', 'the page has no body yet; call createSnow once it has loaded.');
  const target = findTarget(options.target);
  const ground = options.ground ?? true;
  const stage: Stage = createStage(target, options.zIndex ?? (target ? ELEMENT_Z_INDEX : PAGE_Z_INDEX));
  const world = new World(startSettings, options.seed ?? Math.floor(Math.random() * 2 ** 31));
  const events = createEmitter<SnowEvents>(['snowman', 'break']);
  let renderer: Renderer;
  let watcher: ElementWatcher;
  try {
    const made = createRenderer(stage.canvas);
    if (!made) throw new SnowError('no-canvas', 'this browser cannot draw on a canvas.');
    renderer = made;
    watcher = watchElements(stage, target, options.surfaces ?? [], options.solids ?? [], (specs) =>
      world.setSurfaces(specs),
    );
  } catch (error) {
    stage.destroy(); // a failed call leaves the page as it was
    throw error;
  }

  let preset = startPreset;
  let settings = startSettings;
  let destroyed = false;
  let reducedByVisitor = false;
  let dark = false;
  let view: Rect = { x: 0, y: 0, width: 0, height: 0 };
  let unlisten: (() => void) | null = null;

  function applyTheme(): void {
    renderer.setTheme(themeFor(settings, dark));
  }

  const page = createPageFollower(
    stage,
    watcher,
    (width, height) => world.resize(width, height, ground),
    (nowDark) => {
      dark = nowDark;
      applyTheme();
    },
  );

  /** Reads what changed on the page and passes it on. */
  function sync(): void {
    view = page.update(performance.now());
    world.view = view;
    renderer.resize(view.width, view.height, Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  }

  function dispatch(): void {
    for (const event of world.events.splice(0)) {
      if (event.type === 'snowman') events.emit('snowman', { x: event.x, y: event.y, balls: event.balls });
      else events.emit('break', { x: event.x, y: event.y, radius: event.radius, reason: event.reason });
    }
  }

  function applySettings(): void {
    world.setSettings(settings);
    world.reducedMotion = reducedByVisitor && settings.reducedMotion === 'respect';
    applyTheme();
    if (settings.interactive && !unlisten)
      unlisten = listen(stage.root, world.hand, stage.toWorld, () => driver.wake());
    if (!settings.interactive && unlisten) {
      unlisten();
      unlisten = null;
    }
  }

  const driver: Driver = createDriver(target ?? document.documentElement, {
    frame(seconds) {
      sync();
      renderer.draw(world, view, seconds > 0 ? world.advance(seconds) : 1);
      dispatch();
      // A handler of an event may have destroyed the snow.
      return !destroyed && (!world.resting || renderer.animating);
    },
    idle(seconds) {
      const steps = Math.round((seconds / STEP) * settings.timeScale);
      for (let step = 0; step < steps; step++) world.step();
    },
    missed: (seconds) => world.pile((seconds * settings.timeScale) / 60),
    resized: () => page.recheck(),
    reducedMotion(reduced) {
      reducedByVisitor = reduced;
      applySettings();
    },
  });

  sync();
  applySettings();
  driver.wake();

  /** Runs a change and shows it, unless the snow has been destroyed. */
  function change<Result>(action: () => Result, otherwise: Result): Result {
    if (destroyed) return otherwise;
    const result = action();
    driver.wake();
    return result;
  }

  function placeOf(
    x: number | undefined,
    on: string | Element | undefined,
  ): { x: number; surfaceId: number | null } | null {
    sync();
    const surfaceId = on === undefined ? null : watcher.idOf(on);
    if (on !== undefined && surfaceId === null) return null;
    return { x: x ?? view.x + view.width / 2, surfaceId };
  }

  return {
    get settings() {
      return Object.freeze({ ...settings });
    },
    get preset() {
      return preset;
    },
    get running() {
      return !driver.paused && !destroyed;
    },
    set(changes) {
      change(() => {
        settings = { ...settings, ...validateChanges(changes) };
        applySettings();
      }, undefined);
    },
    usePreset(name) {
      change(() => {
        settings = resolveSettings(name);
        preset = name;
        applySettings();
      }, undefined);
    },
    addBall(ball = {}) {
      return change(() => {
        checkOptions('addBall', ball, BALL_OPTIONS);
        const radius = inRange('radius', ball.radius ?? DEFAULT_BALL_RADIUS, 3, settings.maxRadius);
        const place = placeOf(ball.x, ball.on);
        if (!place) return false;
        return world.addBall(place.x, place.surfaceId, radius, ball.velocity?.x ?? 0, ball.velocity?.y ?? 0);
      }, false);
    },
    addSnowman(snowman = {}) {
      return change(() => {
        checkOptions('addSnowman', snowman, SNOWMAN_OPTIONS);
        if (settings.maxStack < 2) return false;
        const balls = inRange(
          'balls',
          Math.round(snowman.balls ?? Math.min(3, settings.maxStack)),
          2,
          settings.maxStack,
        );
        const scale = inRange('size', snowman.size ?? 1, 0.4, 1.5);
        const place = placeOf(snowman.x, snowman.on);
        return place ? world.addSnowman(place.x, place.surfaceId, balls, scale) : false;
      }, false);
    },
    pile(minutes) {
      change(() => {
        if (!Number.isFinite(minutes)) throw new SnowError('invalid-value', '"minutes" expects a finite number.');
        world.pile(inRange('minutes', minutes, 0, 120));
      }, undefined);
    },
    clear: () => change(() => world.clear(), undefined),
    refresh() {
      if (destroyed) return;
      watcher.refresh();
      page.recheck();
      driver.wake();
    },
    pause() {
      if (!destroyed) driver.pause();
    },
    resume() {
      if (!destroyed) driver.resume();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      driver.destroy();
      unlisten?.();
      watcher.destroy();
      renderer.destroy();
      stage.destroy();
      events.clear();
    },
    on: (name, handler) => (destroyed ? () => {} : events.on(name, handler)),
  };
}

export function createSnow(options: SnowOptions = {}): Snow {
  checkOptions('createSnow', options, OPTIONS);
  const preset = options.preset ?? 'claude-style';
  const settings = resolveSettings(preset, options.settings);
  if (typeof document === 'undefined') return inertSnow(preset, settings);
  return liveSnow(options, preset, settings);
}
