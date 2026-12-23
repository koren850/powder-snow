/** Boxes that can be moved, resized and told what to do with the snow. */
import { BOX_PLANS, layOut, SMALLEST, type Bounds, type BoxPlan, type Role } from './box-layout';
import { SOLID_CLASS, SURFACE_CLASS } from './code';
import { byId, create } from './dom';

const ROLES: readonly { role: Role; label: string }[] = [
  { role: 'surface', label: 'Snow lands here' },
  { role: 'solid', label: 'Balls hit it' },
  { role: 'ignored', label: 'Ignored' },
];
const KEY_STEP = 12; // px moved by one press of an arrow key

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

/** Keeps a box inside the scene and writes its place. The library sees the change and moves its snow along. */
function place(box: HTMLElement, scene: HTMLElement, bounds: Bounds): void {
  const width = between(bounds.width, Math.min(SMALLEST.width, scene.clientWidth), scene.clientWidth);
  const height = between(bounds.height, SMALLEST.height, scene.clientHeight / 2);
  const left = between(bounds.left, 0, scene.clientWidth - width);
  const top = between(bounds.top, 0, scene.clientHeight - height);
  Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
}

function boundsOf(box: HTMLElement): Bounds {
  return { left: box.offsetLeft, top: box.offsetTop, width: box.offsetWidth, height: box.offsetHeight };
}

function changed(start: Bounds, resize: boolean, dx: number, dy: number): Bounds {
  if (resize) return { ...start, width: start.width + dx, height: start.height + dy };
  return { ...start, left: start.left + dx, top: start.top + dy };
}

/** From now on the box stays where the visitor put it. */
function moveByHand(box: HTMLElement, scene: HTMLElement, bounds: Bounds): void {
  box.dataset.moved = '';
  place(box, scene, bounds);
}

function applyRole(box: HTMLElement, role: Role): void {
  box.classList.toggle(SURFACE_CLASS, role === 'surface');
  box.classList.toggle(SOLID_CLASS, role === 'solid');
  box.dataset.role = role;
}

function roleSwitch(box: HTMLElement, plan: BoxPlan, onChange: () => void): HTMLElement {
  const group = create('fieldset', { className: 'roles' });
  group.append(create('legend', { className: 'hidden-text' }, `What the ${plan.name} does with snow`));
  group.setAttribute('data-snow-ignore', '');
  for (const { role, label } of ROLES) {
    const input = create('input', { type: 'radio', name: `${plan.id}-role`, value: role, checked: role === plan.role });
    input.addEventListener('change', () => {
      applyRole(box, role);
      onChange();
    });
    group.append(create('label', {}, input, create('span', {}, label)));
  }
  return group;
}

/** A button that moves or resizes its box with the arrow keys; dragging is handled for the whole scene. */
function handle(box: HTMLElement, scene: HTMLElement, resize: boolean, label: string): HTMLButtonElement {
  const button = create('button', { type: 'button', className: resize ? 'resize-handle' : 'move-handle' });
  button.setAttribute('aria-label', label);
  button.addEventListener('keydown', (event) => {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    moveByHand(box, scene, changed(boundsOf(box), resize, ...step));
  });
  return button;
}

function createBox(plan: BoxPlan, scene: HTMLElement, onChange: () => void): HTMLElement {
  const box = create('div', { id: plan.id, className: 'box' });
  const grip = handle(box, scene, false, `Move the ${plan.name}. Use the arrow keys.`);
  grip.append(create('strong', {}, plan.name), create('span', {}, plan.corners));
  const corner = handle(box, scene, true, `Resize the ${plan.name}. Use the arrow keys.`);
  box.append(grip, roleSwitch(box, plan, onChange), corner);
  applyRole(box, plan.role);
  return box;
}

/** Dragging starts here only if the snow did not take the press first (a ball in front of a box). */
function enableDragging(scene: HTMLElement): void {
  let drag: { id: number; box: HTMLElement; resize: boolean; x: number; y: number; start: Bounds } | null = null;
  const end = () => {
    drag?.box.classList.remove('dragging');
    drag = null;
  };
  // Listening on the document means the snow, which listens on the scene, has already had its turn.
  document.addEventListener('pointerdown', (event) => {
    const target = event.target as Element;
    const box = target.closest<HTMLElement>('.box');
    if (!box || event.defaultPrevented || event.button !== 0 || target.closest('.roles') || drag) return;
    event.preventDefault();
    const resize = target.closest('.resize-handle') !== null;
    drag = { id: event.pointerId, box, resize, x: event.clientX, y: event.clientY, start: boundsOf(box) };
    box.classList.add('dragging');
  });
  // A finger on a ball is taken on touchstart, which comes after pointerdown.
  document.addEventListener('touchstart', (event) => {
    if (event.defaultPrevented) end();
  });
  window.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const bounds = changed(drag.start, drag.resize, event.clientX - drag.x, event.clientY - drag.y);
    moveByHand(drag.box, scene, bounds);
  });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

/** Puts the boxes where they fit the scene as it is now, except those the visitor has moved. */
function arrange(scene: HTMLElement): void {
  const words = scene.querySelector<HTMLElement>('.invitation')!;
  const places = layOut({
    width: scene.clientWidth,
    height: scene.clientHeight,
    wordsRight: words.offsetLeft + words.offsetWidth,
    wordsBottom: words.offsetTop + words.offsetHeight,
  });
  for (const { id } of BOX_PLANS) {
    const box = byId(id);
    const bounds = places[id];
    box.hidden = bounds === null;
    if (bounds) place(box, scene, 'moved' in box.dataset ? boundsOf(box) : bounds);
  }
}

/** Adds the boxes to the scene. `onChange` runs when a box is told to do something else. */
export function setUpBoxes(scene: HTMLElement, onChange: () => void): void {
  scene.append(...BOX_PLANS.map((plan) => createBox(plan, scene, onChange)));
  arrange(scene);
  new ResizeObserver(() => arrange(scene)).observe(scene);
  enableDragging(scene);
}
