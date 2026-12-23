/** The buttons under the scene that act on the snow. */
import { byId } from './dom';
import { snowmanProblem } from './snowman';
import { announce } from './status';
import type { Store } from './store';

const EDGE = 0.15; // new balls appear away from the very edges of the scene

export function setUpActions(store: Store, scene: HTMLElement): void {
  const { snow } = store;
  // Spread out, so that several new balls do not land on one another.
  const somewhere = () => scene.clientWidth * (EDGE + Math.random() * (1 - 2 * EDGE));
  const on = (id: string, run: () => void) => byId(id).addEventListener('click', run);

  // In a narrow scene a new ball or snowman can stand where the headline is, so the words make way.
  const startPlaying = () => scene.classList.add('in-play');
  on('add-ball', () => {
    startPlaying();
    announce(snow.addBall({ x: somewhere() }) ? 'Ball added.' : 'No room for a ball there.');
  });
  on('add-snowman', () => {
    const problem = snowmanProblem(snow.settings);
    if (problem) return announce(problem);
    startPlaying();
    announce(snow.addSnowman({ x: somewhere() }) ? 'Snowman added.' : 'No room for a snowman there.');
  });
  on('clear', () => {
    snow.clear();
    announce('All snow and balls removed.');
  });
  on('pause', () => {
    if (snow.running) snow.pause();
    else snow.resume();
    byId('pause').textContent = snow.running ? 'Pause' : 'Play';
    announce(snow.running ? 'Snow playing.' : 'Snow paused.');
  });
  // Loading the page again is the one way to get every box, role, setting and the first snow back as they were.
  on('reset', () => {
    history.replaceState(null, '', location.pathname + location.search);
    location.reload();
  });
}
