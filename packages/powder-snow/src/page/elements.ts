/** Finds the elements that take part and keeps their positions up to date (architecture, sections 2.4 and 3.4). */
import type { SurfaceSpec } from '../model';
import { parentOf } from './ancestors';
import { clippersOf, topShows } from './clipping';
import { asList, checkSelector, findElements, type ElementKind, type ElementList } from './find';
import { cornerRadius, sameSpecs } from './specs';
import type { Stage } from './stage';

export type { ElementList };

const QUERY_GAP = 100; // ms at least between two searches of the page
const WALK_GAP = 1000; // ms between looks at what is around each element, while only other parts of the page change
const FULL_INTERVAL = 500; // ms between reads of every element, to catch what no event announces
const MOVING_FOR = 500; // ms an element is read every frame after it last moved
const STIRRED_FOR = 200; // ms every element is read each frame after a transition began: at first nothing has moved yet

const TRANSITIONS = ['transitionstart', 'transitionend'];

export interface ElementWatcher {
  measure(now: number): void; // `now` in ms; calls onChange when something differs
  refresh(): void;
  idOf(element: string | Element): number | null;
  readonly moving: boolean; // an element moves, or may be about to: look again in the next frame
  destroy(): void;
}

interface Watched {
  element: Element;
  kind: ElementKind;
  clippers: Element[]; // the boxes around it that cut off what scrolls out of them
  pinned: boolean; // fixed or sticky: it moves in the content whenever the page scrolls
  animated: boolean; // an animation runs on it or around it
  movedAt: number;
  spec: SurfaceSpec;
}

/** Whether the element or one of its ancestors stays put while the page scrolls. */
function isPinned(element: Element): boolean {
  for (let node: Element | null = element; node; node = parentOf(node)) {
    const { position } = getComputedStyle(node);
    if (position === 'fixed' || position === 'sticky') return true;
  }
  return false;
}

/** Whether an animation runs on the element or on what it is in: no event tells when that moves it. */
function isAnimated(element: Element): boolean {
  for (let node: Element | null = element; node; node = parentOf(node))
    if (node.getAnimations?.().some(({ playState }) => playState === 'running')) return true;
  return false;
}

/** False while it is hidden or faded out entirely, by itself or with what it is in. */
function isSeen(element: Element, style: CSSStyleDeclaration): boolean {
  return style.visibility !== 'hidden' && (element.checkVisibility?.({ opacityProperty: true }) ?? true);
}

export function watchElements(
  stage: Stage,
  target: HTMLElement | null,
  surfaces: ElementList,
  solids: ElementList,
  onChange: (specs: SurfaceSpec[]) => void,
  wake: () => void, // called when the page changed, as nobody may be measuring while the snow lies still
): ElementWatcher {
  for (const item of [...asList(surfaces), ...asList(solids)]) if (typeof item === 'string') checkSelector(item);

  const ids = new WeakMap<Element, number>();
  let nextId = 1; // 0 is the ground
  let watched: Watched[] = [];
  let reported: SurfaceSpec[] = [];
  let listStale = true;
  let positionsStale = true;
  let nearStale = true; // what is around the elements may have changed too, which takes long to look up
  let queriedAt = -Infinity;
  let walkedAt = -Infinity;
  let later: ReturnType<typeof setTimeout> | undefined;
  let readAt = -Infinity;
  let stirredAt = -Infinity; // when a transition last began or ended

  const markPositions = () => (positionsStale = true);
  const onTransition = () => {
    stirredAt = performance.now();
    markPositions();
    wake();
  };
  const resizes = new ResizeObserver(() => {
    markPositions();
    wake();
  });
  const mutations = new MutationObserver((records) => {
    // Our own canvas moves every frame, which says nothing about the page.
    if (records.every((record) => record.target === stage.canvas)) return;
    listStale = true;
    const isNear = ({ target: changed }: MutationRecord) => watched.some(({ element }) => changed.contains(element));
    if (records.some((record) => record.type === 'attributes' && isNear(record))) {
      nearStale = positionsStale = true;
      wake();
    }
    // A ticker or an animation elsewhere must not keep still snow drawing: it is woken if an element did change.
    later ??= setTimeout(() => {
      later = undefined;
      const before = reported;
      positionsStale = true;
      queriedAt = -Infinity;
      measure(performance.now());
      if (reported !== before) wake();
    }, QUERY_GAP);
  });
  mutations.observe(target ?? document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  window.addEventListener('scroll', markPositions, { capture: true, passive: true });
  window.addEventListener('resize', markPositions);
  for (const type of TRANSITIONS) window.addEventListener(type, onTransition, true);

  function read(entry: Watched, now: number): void {
    // One that has left the page is found missing by the next search. Until then its snow stays where it was.
    if (!entry.element.isConnected) return;
    const box = entry.element.getBoundingClientRect();
    const style = getComputedStyle(entry.element);
    const { x, y } = stage.toWorld(box.left, box.top);
    const width = box.width / stage.scale();
    const height = box.height / stage.scale();
    const radius = cornerRadius([style.borderTopLeftRadius, style.borderTopRightRadius], width, height);
    const shown = entry.clippers.every((clipper) => topShows(box, clipper));
    const active = width > 0 && height > 0 && isSeen(entry.element, style) && shown;
    const old = entry.spec;
    if (old.width > 0 && (old.x !== x || old.y !== y || old.width !== width)) entry.movedAt = now;
    // Where a hidden element would be changes with every scrolled px, and matters to nobody.
    entry.spec = active || old.active ? { ...old, x, y, width, height, radius, active, pinned: entry.pinned } : old;
  }

  function query(now: number): void {
    const known = new Map(watched.map((entry) => [entry.element, entry]));
    const walks = nearStale || now - walkedAt >= WALK_GAP;
    if (walks) walkedAt = now;
    nearStale = false;
    watched = [...findElements(target, surfaces, solids)].map(([element, kind]) => {
      let id = ids.get(element);
      if (id === undefined) ids.set(element, (id = nextId++));
      const old = known.get(element);
      if (!old) resizes.observe(element);
      known.delete(element);
      if (old?.kind === kind && !walks) return old;
      const spec = old?.spec ?? { id, kind, x: 0, y: 0, width: 0, height: 0, radius: 0, active: false };
      const clippers = clippersOf(element, target ?? document.body);
      const movedAt = old?.movedAt ?? -Infinity;
      const pinned = isPinned(element);
      return { element, kind, movedAt, clippers, pinned, animated: isAnimated(element), spec: { ...spec, kind } };
    });
    for (const gone of known.keys()) resizes.unobserve(gone);
  }

  function measure(now: number): void {
    if (listStale && now - queriedAt >= QUERY_GAP) {
      query(now);
      listStale = false;
      positionsStale = true;
      queriedAt = now;
    }
    const full = positionsStale || now - stirredAt < STIRRED_FOR || now - readAt >= FULL_INTERVAL;
    if (full) {
      readAt = now;
      positionsStale = false;
    }
    for (const entry of watched) {
      if (full) entry.animated = isAnimated(entry.element);
      if (full || entry.pinned || entry.animated || now - entry.movedAt < MOVING_FOR) read(entry, now);
    }
    const specs = watched.map((entry) => entry.spec);
    if (!sameSpecs(reported, specs)) {
      reported = specs;
      onChange(specs);
    }
  }

  return {
    measure,
    refresh() {
      listStale = nearStale = true;
      queriedAt = -Infinity;
    },
    idOf(element) {
      if (typeof element === 'string') checkSelector(element);
      const found = typeof element === 'string' ? (target ?? document).querySelector(element) : element;
      return watched.find((entry) => entry.element === found)?.spec.id ?? null;
    },
    get moving() {
      const now = performance.now();
      return now - stirredAt < STIRRED_FOR || watched.some((entry) => now - entry.movedAt < MOVING_FOR);
    },
    destroy() {
      clearTimeout(later);
      resizes.disconnect();
      mutations.disconnect();
      window.removeEventListener('scroll', markPositions, true);
      window.removeEventListener('resize', markPositions);
      for (const type of TRANSITIONS) window.removeEventListener(type, onTransition, true);
    },
  };
}
