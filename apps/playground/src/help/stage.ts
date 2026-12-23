/**
 * One small real snow scene. It runs in a frame of its own, so that the pretend pointer of a demo never reaches the
 * snow of the page around it.
 */
import { createSnow, type Snow } from 'powder-snow';
import type { Settings } from 'powder-snow/settings';
import { create } from '../dom';

export const FLOOR_MARGIN = 26; // px from the bottom of a scene to the top of its ledge
const SEED = 7; // both sides of a demo get the same snow, so only the setting differs
const LONGEST_FRAME = 0.1; // s
const STROBE_EVERY = 0.16; // s between the pictures a strobe trail keeps
const STROBE_OPACITY = 0.28;
const SMEAR_FADE = 0.05; // share of a smear trail that fades each frame

export interface SceneDefinition {
  seconds: number; // then it starts over
  settings?: Partial<Settings>;
  ledge?: boolean; // default true
  ground?: boolean; // default false
  trail?: 'smear' | 'strobe'; // keeps a picture of where things were, so speed and path can be seen
  closeUp?: { zoom: number; x: number; y: number }; // magnifies around a point given as shares of the scene
  fillsPage?: boolean; // "Show on page" uses the whole window
  start?(actor: Actor): void;
  frame?(actor: Actor, seconds: number): void;
}

/** What a scene can do. Positions are px in the scene. */
export interface Actor {
  readonly snow: Snow;
  readonly width: number;
  readonly height: number;
  readonly floor: number; // top of the ledge
  readonly ledge: HTMLElement | undefined;
  once(name: string, at: number, now: number, run: () => void): void;
  /** Holds a ball in the air until the returned function lets go of it. */
  perch(x: number, heightAboveFloor: number, radius: number): () => void;
  /** Lets go of every ball that is being held in the air. */
  dropPerched(): void;
  point(x: number, y: number): void; // moves the pointer, held or not
  press(x: number, y: number): void;
  lift(): void;
}

export interface StageSize {
  width: number;
  height: number;
  dark: boolean;
}

export interface Stage {
  destroy(): void;
}

const PAGE_STYLE = `
  html, body { margin: 0; overflow: hidden; }
  .zone { position: relative; overflow: hidden; }
  .ledge { position: absolute; left: 8px; right: 8px; height: 18px; border-radius: 7px; }
  .shelf { position: absolute; height: 2px; }
  .trail, .pointer { position: absolute; left: 0; top: 0; pointer-events: none; }
  .pointer { z-index: 2; width: 12px; height: 12px; margin: -6px; border-radius: 50%; border: 2px solid #d97757;
    background: #d9775755; }
`;

const COLORS = {
  // The sky and boxes of style.css: the frame is a page of its own and cannot read its variables.
  dark: { page: '#111c31', ledge: '#2b3b5c' },
  light: { page: '#a9bdd6', ledge: '#566d8f' },
};

function createFrame(size: StageSize): HTMLIFrameElement {
  const frame = create('iframe', { className: 'snow-help-frame', tabIndex: -1, ariaHidden: 'true', title: 'Demo' });
  frame.style.width = `${size.width}px`;
  frame.style.height = `${size.height}px`;
  const color = COLORS[size.dark ? 'dark' : 'light'];
  frame.srcdoc =
    `<!doctype html><style>${PAGE_STYLE} body { background: ${color.page}; }` +
    ` .ledge { background: ${color.ledge}; }</style><body></body>`;
  return frame;
}

interface Run {
  actor: Actor;
  time: number;
  zone: HTMLElement;
  trail: CanvasRenderingContext2D | null;
  strobedAt: number;
  destroy(): void;
}

/** The pointer of a demo: real pointer events, sent inside the frame, and a dot that shows where it is. */
function createPointer(zone: HTMLElement) {
  const dot = create('div', { className: 'pointer', hidden: true });
  zone.append(dot);
  let pressed = false;
  function send(type: string, x: number, y: number): void {
    dot.hidden = false;
    dot.style.transform = `translate(${x}px, ${y}px)`;
    const box = zone.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0 };
    zone.dispatchEvent(new PointerEvent(type, { ...init, clientX: box.left + x, clientY: box.top + y }));
  }
  let at = { x: 0, y: 0 };
  return {
    point(x: number, y: number) {
      at = { x, y };
      send('pointermove', x, y);
    },
    press(x: number, y: number) {
      at = { x, y };
      send('pointermove', x, y);
      send('pointerdown', x, y);
      pressed = true;
    },
    lift() {
      if (pressed) send('pointerup', at.x, at.y);
      pressed = false;
    },
  };
}

function createTrail(zone: HTMLElement, size: StageSize): CanvasRenderingContext2D | null {
  const canvas = create('canvas', { className: 'trail' });
  canvas.width = size.width * devicePixelRatio;
  canvas.height = size.height * devicePixelRatio;
  canvas.style.width = `${size.width}px`;
  canvas.style.height = `${size.height}px`;
  zone.append(canvas);
  return canvas.getContext('2d');
}

function createLedge(zone: HTMLElement, floor: number): HTMLElement {
  const ledge = create('div', { className: 'ledge' });
  ledge.style.top = `${floor}px`;
  zone.append(ledge);
  return ledge;
}

function createActor(zone: HTMLElement, snow: Snow, size: StageSize, ledge: HTMLElement | undefined): Actor {
  const floor = size.height - FLOOR_MARGIN;
  const done = new Set<string>();
  const perched: (() => void)[] = [];
  return {
    snow,
    ledge,
    width: size.width,
    height: size.height,
    floor,
    once(name, at, now, run) {
      if (now < at || done.has(name)) return;
      done.add(name);
      run();
    },
    perch(x, heightAboveFloor, radius) {
      const shelf = create('div', { className: 'shelf' });
      shelf.style.left = `${x - radius}px`;
      shelf.style.width = `${2 * radius}px`;
      shelf.style.top = `${floor - heightAboveFloor + radius + 1}px`;
      zone.append(shelf);
      snow.refresh();
      snow.addBall({ x, on: shelf, radius });
      const release = () => {
        shelf.remove();
        snow.refresh();
      };
      perched.push(release);
      return release;
    },
    dropPerched() {
      for (const release of perched.splice(0)) release();
    },
    ...createPointer(zone),
  };
}

function startRun(
  body: HTMLElement,
  scene: SceneDefinition,
  size: StageSize,
  settings: Partial<Settings>,
  trails: boolean,
): Run {
  const zone = create('div', { className: 'zone' });
  zone.style.width = `${size.width}px`;
  zone.style.height = `${size.height}px`;
  body.append(zone);
  const ledge = scene.ledge === false ? undefined : createLedge(zone, size.height - FLOOR_MARGIN);
  const trail = trails && scene.trail ? createTrail(zone, size) : null;
  const snow = createSnow({
    target: zone,
    surfaces: '.ledge',
    solids: '.shelf',
    ground: scene.ground ?? false,
    settings,
    seed: SEED,
  });
  const actor = createActor(zone, snow, size, ledge);
  scene.start?.(actor);
  return {
    actor,
    zone,
    trail,
    time: 0,
    strobedAt: -Infinity,
    destroy() {
      snow.destroy();
      zone.remove();
    },
  };
}

function leaveTrail(run: Run, kind: 'smear' | 'strobe'): void {
  const trail = run.trail;
  const snowCanvas = run.zone.querySelector<HTMLCanvasElement>('canvas[data-powder-snow]');
  if (!trail || !snowCanvas?.width) return;
  if (kind === 'smear') {
    trail.globalCompositeOperation = 'destination-out';
    trail.globalAlpha = SMEAR_FADE;
    trail.fillRect(0, 0, trail.canvas.width, trail.canvas.height);
    trail.globalCompositeOperation = 'source-over';
  } else if (run.time - run.strobedAt < STROBE_EVERY) {
    return;
  }
  run.strobedAt = run.time;
  trail.globalAlpha = STROBE_OPACITY;
  trail.drawImage(snowCanvas, 0, 0, trail.canvas.width, trail.canvas.height);
}

/** Scales the frame up with the given point in the middle, never showing anything outside the scene. */
function magnify(frame: HTMLIFrameElement, size: StageSize, { zoom, x, y }: NonNullable<SceneDefinition['closeUp']>) {
  const shift = (length: number, share: number) =>
    Math.min(0, Math.max(length * (1 - zoom), length * (0.5 - zoom * share)));
  frame.style.transformOrigin = '0 0';
  frame.style.transform = `translate(${shift(size.width, x)}px, ${shift(size.height, y)}px) scale(${zoom})`;
}

/**
 * Plays `scene` over and over in a new frame inside `parent`. With `once` it plays a single time, keeps the last
 * moment on screen and calls `ended`.
 */
export function createStage(
  parent: HTMLElement,
  scene: SceneDefinition,
  size: StageSize,
  settings: Partial<Settings>,
  { once = false, trails = true, ended = () => {} } = {},
): Stage {
  const frame = createFrame(size);
  if (scene.closeUp) magnify(frame, size, scene.closeUp);
  let run: Run | null = null;
  let request = 0;
  let last = 0;

  function tick(now: number): void {
    const seconds = last ? Math.min(LONGEST_FRAME, (now - last) / 1000) : 0;
    last = now;
    const body = frame.contentDocument!.body;
    run ??= startRun(body, scene, size, settings, trails);
    run.time += seconds;
    scene.frame?.(run.actor, run.time);
    if (scene.trail) leaveTrail(run, scene.trail);
    if (run.time >= scene.seconds) {
      if (once) {
        run.actor.lift();
        run.actor.snow.pause();
        ended();
        return;
      }
      run.destroy();
      run = null;
    }
    request = requestAnimationFrame(tick);
  }

  frame.addEventListener('load', () => (request = requestAnimationFrame(tick)), { once: true });
  parent.append(frame);

  return {
    destroy() {
      cancelAnimationFrame(request);
      run?.destroy();
      run = null;
      frame.remove();
    },
  };
}
