/** Says why no flakes fall for a visitor who asked for less motion, and lets them choose otherwise. */
import { byId } from './dom';
import type { Store } from './store';

export function setUpMotionNote(store: Store): void {
  const asked = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => {
    byId('motion-note').hidden = !(asked.matches && store.snow.settings.reducedMotion === 'respect');
  };
  asked.addEventListener('change', update);
  byId('motion-allow').addEventListener('click', () => {
    byId('add-ball').focus(); // the note and its button are about to disappear
    store.setForThisVisit({ reducedMotion: 'ignore' });
  });
  store.subscribe(update);
}
