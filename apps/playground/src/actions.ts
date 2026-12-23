/** The buttons under the scene that act on the snow. */
import { PRESET_NAMES } from 'powder-snow/settings';
import { byId } from './dom';
import { announce } from './status';
import type { Store } from './store';

const EDGE = 0.15; // new balls appear away from the very edges of the scene

export function setUpActions(store: Store, scene: HTMLElement): void {
  const { snow } = store;
  // Spread out, so that several new balls do not land on one another.
  const somewhere = () => scene.clientWidth * (EDGE + Math.random() * (1 - 2 * EDGE));
  const on = (id: string, run: () => void) => byId(id).addEventListener('click', run);

  on('add-ball', () => announce(snow.addBall({ x: somewhere() }) ? 'Ball added.' : 'No room for a ball there.'));
  on('add-snowman', () => {
    announce(snow.addSnowman({ x: somewhere() }) ? 'Snowman added.' : 'No room for a snowman there.');
  });
  on('clear', () => {
    snow.clear();
    announce('All snow and balls cleared.');
  });
  on('pause', () => {
    if (snow.running) snow.pause();
    else snow.resume();
    byId('pause').textContent = snow.running ? 'Pause' : 'Play';
    announce(snow.running ? 'Snow playing.' : 'Snow paused.');
  });
  on('reset', () => {
    store.usePreset(PRESET_NAMES[0]!);
    history.replaceState(null, '', location.pathname + location.search);
    announce('Back to Claude-style.');
  });
}
