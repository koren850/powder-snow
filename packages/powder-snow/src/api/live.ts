/** The snow on a real page: connects the world, the canvas, the pointer and the frame loop. */
import { inRange, SnowError } from '../errors';
import { MIN_BALL_RADIUS } from '../geometry';
import { listen } from '../interaction/listen';
import type { Rect, Settings } from '../model';
import { createDriver, type Driver } from '../page/driver';
import { watchElements, type ElementWatcher } from '../page/elements';
import { createEmitter } from '../page/events';
import { createPageFollower } from '../page/follow';
import { checkOptions, type OptionKind } from '../page/options';
import { createStage, type Stage } from '../page/stage';
import { findTarget } from '../page/target';
import { createRenderer, type Renderer } from '../render/renderer';
import { themeFor } from '../render/theme';
import type { PresetName } from '../settings/presets';
import { resolveSettings, validateChanges } from '../settings/resolve';
import { LONGEST_PILE, World } from '../world';
import type { BallOptions, Snow, SnowEvents, SnowmanOptions, SnowOptions } from './types';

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
const DEEPEST_COVER = 200; // px; `cover` takes no more, far past what any element holds

export function liveSnow(options: SnowOptions, startPreset: PresetName, startSettings: Settings): Snow {
  if (!document.body)
    throw new SnowError('target-not-found', 'the page has no body yet; call createSnow once it has loaded.');
  const target = findTarget(options.target);
  const ground = options.ground ?? true;
  const zIndex = options.zIndex ?? (target ? ELEMENT_Z_INDEX : PAGE_Z_INDEX);
  const stage: Stage = createStage(target, zIndex);
  const world = new World(startSettings, options.seed ?? Math.floor(Math.random() * 2 ** 31));
  const events = createEmitter<SnowEvents>(['snowman', 'break']);
  let renderer: Renderer;
  let watcher: ElementWatcher;
  try {
    const made = createRenderer(stage.canvas);
    if (!made) throw new SnowError('no-canvas', 'this browser cannot draw on a canvas, so leave the snow out here.');
    renderer = made;
    watcher = watchElements(
      stage,
      target,
      options.surfaces ?? [],
      options.solids ?? [],
      (specs) => world.setSurfaces(specs),
      () => driver.wake(),
    );
  } catch (error) {
    stage.destroy(); // a failed call leaves the page as it was
    throw error;
  }

  let preset = startPreset;
  let settings = startSettings;
  let destroyed = false;
  let paused = false;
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
    world.top = stage.top();
    const pixelRatio = (window.devicePixelRatio || 1) * stage.scale();
    renderer.resize(view.width, view.height, Math.min(pixelRatio, MAX_PIXEL_RATIO));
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
    applyPointer();
  }

  /** Paused snow cannot move, so the pointer, and the finger that scrolls the page, are left alone. */
  function applyPointer(): void {
    const listens = settings.interactive && !paused;
    if (listens) unlisten ??= listen(stage.root, world.hand, stage.toWorld, () => driver.wake(), zIndex);
    else {
      unlisten?.();
      unlisten = null;
    }
  }

  const driver: Driver = createDriver(target ?? document.documentElement, {
    frame(seconds) {
      sync();
      renderer.draw(world, view, seconds > 0 ? world.advance(seconds) : 1);
      dispatch();
      // A handler of an event may have destroyed the snow.
      const isLively = !driver.paused && (!world.resting || renderer.animating);
      return !destroyed && (isLively || watcher.moving);
    },
    idle: (seconds) => world.rest(seconds * settings.timeScale),
    missed: (seconds) => world.catchUp(seconds * settings.timeScale),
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
    let surfaceId = on === undefined ? null : watcher.idOf(on);
    if (on !== undefined && surfaceId === null) {
      // The element may have been added in this very task, before the page was looked at again.
      watcher.refresh();
      page.recheck();
      sync();
      surfaceId = watcher.idOf(on);
    }
    if (on !== undefined && surfaceId === null) return null;
    return { x: x ?? middleOf(surfaceId), surfaceId };
  }

  /** The middle of what can be seen of a surface, or of the view when none is given. */
  function middleOf(surfaceId: number | null): number {
    const surface = world.scene.surfaces.find(({ id }) => id === surfaceId);
    const [left, right] = [view.x, view.x + view.width];
    if (!surface || surface.x >= right || surface.x + surface.width <= left) return (left + right) / 2;
    return (Math.max(left, surface.x) + Math.min(right, surface.x + surface.width)) / 2;
  }

  /** A finite number in range, once the page has been read, so that elements added in this very task get snow too. */
  function lay(name: string, value: number, most: number, put: (amount: number) => void): void {
    change(() => {
      if (!Number.isFinite(value)) throw new SnowError('invalid-value', `"${name}" expects a finite number.`);
      const amount = inRange(name, value, 0, most);
      watcher.refresh();
      page.recheck();
      sync();
      put(amount);
    }, undefined);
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
        const radius = inRange(
          'radius',
          ball.radius ?? Math.min(DEFAULT_BALL_RADIUS, settings.maxRadius),
          MIN_BALL_RADIUS,
          settings.maxRadius,
        );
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
    pile: (minutes) => lay('minutes', minutes, LONGEST_PILE, (amount) => world.pile(amount)),
    cover: (depth) => lay('depth', depth, DEEPEST_COVER, (amount) => world.cover(amount)),
    clear: () => change(() => world.clear(), undefined),
    refresh() {
      if (destroyed) return;
      watcher.refresh();
      page.recheck();
      driver.wake();
    },
    pause() {
      if (destroyed) return;
      paused = true;
      applyPointer();
      driver.pause();
    },
    resume() {
      if (destroyed) return;
      paused = false;
      applyPointer();
      driver.resume();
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
