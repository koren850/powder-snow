/** The words over the scene, which say what can be done there with the settings as they are. */
import type { Store } from './store';

const UNTOUCHABLE = {
  headline: 'A quiet background. The pointer passes through it.',
  detail: 'Choose another preset to push snow and build snowmen.',
};

export function setUpInvitation(store: Store, scene: HTMLElement): void {
  const headline = scene.querySelector('.invitation h1')!;
  const detail = scene.querySelector('.invitation p')!;
  const playful = { headline: headline.textContent, detail: detail.textContent };
  store.subscribe(() => {
    const words = store.snow.settings.interactive ? playful : UNTOUCHABLE;
    headline.textContent = words.headline;
    detail.textContent = words.detail;
  });
}
