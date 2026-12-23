/** Boxes that can be moved, resized and told what to do with the snow. */
import { BOX_PLANS, type BoxPlan, type Role } from './box-layout';
import { SOLID_CLASS, SURFACE_CLASS } from './code';
import { create } from './dom';

const ROLES: readonly { role: Role; label: string }[] = [
  { role: 'surface', label: 'Snow lands here' },
  { role: 'solid', label: 'Balls hit it' },
  { role: 'ignored', label: 'Ignored' },
];
export const NARROW_SCENE = 760; // px; below this the boxes are stacked instead of spread
const MARGIN = 14; // px kept between a starting box and the edge of the scene
const SMALLEST = { width: 250, height: 96 }; // px, room for the three choices above the resize handle
const KEY_STEP = 12; // px moved by one press of an arrow key

interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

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
    place(box, scene, changed(boundsOf(box), resize, ...step));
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
    place(drag.box, scene, bounds);
  });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

/** Adds the boxes to the scene. `onChange` runs when a box is told to do something else. */
export function setUpBoxes(scene: HTMLElement, onChange: () => void): void {
  const narrow = scene.clientWidth < NARROW_SCENE;
  for (const plan of BOX_PLANS) {
    const share = narrow ? plan.narrow : plan.wide;
    if (!share) continue;
    const box = createBox(plan, scene, onChange);
    scene.append(box);
    const width = Math.min(plan.width, scene.clientWidth - 2 * MARGIN);
    const height = narrow ? SMALLEST.height : plan.height;
    place(box, scene, {
      width,
      height,
      left: MARGIN + share.x * (scene.clientWidth - width - 2 * MARGIN),
      top: share.y * (scene.clientHeight - height - MARGIN),
    });
  }
  new ResizeObserver(() => {
    for (const box of scene.querySelectorAll<HTMLElement>('.box')) place(box, scene, boundsOf(box));
  }).observe(scene);
  enableDragging(scene);
}
