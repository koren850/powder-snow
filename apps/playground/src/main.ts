/** The playground: one snow instance in the scene, and controls around it that never cover it. */
import './style.css';
import { createSnow } from 'powder-snow';
import { setUpActions } from './actions';
import { setUpBoxes } from './boxes';
import { SOLID_CLASS, SURFACE_CLASS } from './code';
import { byId } from './dom';
import { readLink } from './link';
import { setUpMotionNote } from './motion';
import { setUpOutput } from './output';
import { NARROW_SCREEN, setUpPanel } from './panel';
import { setUpPresets } from './presets';
import { announce } from './status';
import { createStore } from './store';
import { setUpTheme } from './theme';

const ARRIVAL_MINUTES = 13; // enough snow on the boxes and a first layer on the ground to play with at once
const PHONE_ARRIVAL_MINUTES = 10;

const scene = byId('scene');
// The panel decides how wide the scene is, so it is set up before the boxes measure it.
const narrow = matchMedia(NARROW_SCREEN).matches;
document.body.classList.toggle('panel-closed', narrow);
setUpBoxes(scene, () => snow.refresh());

const start = readLink(location.hash);
const snow = createSnow({
  target: scene,
  surfaces: `.${SURFACE_CLASS}`,
  solids: `.${SOLID_CLASS}`,
  preset: start.preset,
  settings: start.settings,
});
// A phone has less room above the boxes, so it gets a thinner start and no snowman.
snow.pile(narrow ? PHONE_ARRIVAL_MINUTES : ARRIVAL_MINUTES);
if (!narrow) snow.addSnowman({ on: '#box-pill', x: byId('box-pill').offsetLeft + 90, size: 0.8 });
// Heard from the first touch on, so that the snowman of the arrival is not announced.
const announceSnowmen = () => snow.on('snowman', ({ balls }) => announce(`A snowman of ${balls} balls is standing.`));
scene.addEventListener('pointerdown', announceSnowmen, { once: true });

setUpTheme(() => snow.refresh());

const store = createStore(snow);
setUpPresets(store);
setUpPanel(store);
setUpActions(store, scene);
setUpOutput(store, scene);
setUpMotionNote(store);

window.addEventListener('hashchange', () => {
  const shared = readLink(location.hash);
  store.usePreset(shared.preset);
  store.set(shared.settings);
});
