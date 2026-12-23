/** Light and dark for the page. The snow looks at the background and picks its own colours. */
import { byId } from './dom';

const CHOSEN = 'powder-snow-theme';

// Kept for this tab, so that "Start over" does not undo the visitor's choice. A browser that blocks storage throws, and
// then the choice lasts until the page is loaded again.
function readChoice(): string | null {
  try {
    return sessionStorage.getItem(CHOSEN);
  } catch {
    return null;
  }
}

function keepChoice(theme: string): void {
  try {
    sessionStorage.setItem(CHOSEN, theme);
  } catch {
    // Not kept.
  }
}

export function setUpTheme(onChange: () => void): void {
  const button = byId('theme');
  const chosen = readChoice();
  let dark = chosen ? chosen === 'dark' : !matchMedia('(prefers-color-scheme: light)').matches;
  const apply = () => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    button.textContent = dark ? 'Light' : 'Dark';
    button.setAttribute('aria-label', `Switch to the ${dark ? 'light' : 'dark'} theme`);
    onChange();
  };
  button.addEventListener('click', () => {
    dark = !dark;
    keepChoice(dark ? 'dark' : 'light');
    apply();
  });
  apply();
}
