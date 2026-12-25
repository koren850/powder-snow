/** The playground: one snow instance in the scene, and controls around it that never cover it. */
import './style.css';
import { createSnow } from 'powder-snow';
import { setUpActions } from './actions';
import { NARROW_SCENE } from './box-layout';
import { setUpBoxes } from './boxes';
import { ARRIVAL_DEPTH, SOLID_CLASS, SURFACE_CLASS } from './code';
import { byId } from './dom';
import { setUpInvitation } from './invitation';
import { readLink } from './link';
import { setUpMotionNote } from './motion';
import { setUpOutput } from './output';
import { NARROW_SCREEN, setUpPanel } from './panel';
import { buildPresetCards } from './presets';
import { announce } from './status';
import { createStore } from './store';
import { setUpTheme } from './theme';

const SNOWMAN_FROM_PILL_LEFT = 230; // px, the right part of the Pill, clear of the invitation text

const scene = byId('scene');
// The panel decides how wide the scene is and the preset cards how tall, so both are settled before the boxes are
// spread over it. The boxes come before the snow, which has to find them there.
const narrow = matchMedia(NARROW_SCREEN).matches;
document.body.classList.toggle('panel-closed', narrow);
const showPresets = buildPresetCards();
setUpBoxes(scene, () => snow.refresh());

const start = readLink(location.hash);
const snow = createSnow({
  target: scene,
  surfaces: `.${SURFACE_CLASS}`,
  solids: `.${SOLID_CLASS}`,
  preset: start.preset,
  settings: start.settings,
});
// Heard from the first touch on, so that the snowman of the arrival is not announced.
const announceSnowmen = () => snow.on('snowman', ({ balls }) => announce(`A snowman of ${balls} balls is standing.`));
scene.addEventListener('pointerdown', announceSnowmen, { once: true });

setUpTheme(() => snow.refresh());

const store = createStore(snow);
showPresets(store);
setUpPanel(store);
setUpActions(store, scene);
setUpOutput(store, scene);
setUpMotionNote(store);
setUpInvitation(store, scene);

snow.cover(ARRIVAL_DEPTH);
// A narrow scene has no room for a snowman under the invitation text.
if (scene.clientWidth >= NARROW_SCENE) {
  snow.addSnowman({ on: '#box-pill', x: byId('box-pill').offsetLeft + SNOWMAN_FROM_PILL_LEFT, size: 0.8 });
}

window.addEventListener('hashchange', () => {
  const shared = readLink(location.hash);
  store.usePreset(shared.preset);
  store.set(shared.settings);
});
