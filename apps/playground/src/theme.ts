/** Light and dark for the page. The snow looks at the background and picks its own colours. */
import { byId } from './dom';

export function setUpTheme(onChange: () => void): void {
  const button = byId('theme');
  let dark = !matchMedia('(prefers-color-scheme: light)').matches;
  const apply = () => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    button.textContent = dark ? 'Light' : 'Dark';
    button.setAttribute('aria-label', `Switch to the ${dark ? 'light' : 'dark'} theme`);
    onChange();
  };
  button.addEventListener('click', () => {
    dark = !dark;
    apply();
  });
  apply();
}
