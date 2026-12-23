/** The popup's looks, added to the page the first time it is needed. */
import { element } from './dom';

const STYLES = `
.snow-help, .snow-help-overlay {
  --help-background: #fff; --help-text: #26303c; --help-soft: #56657a; --help-line: #cfd9e6; --help-accent: #b4532f;
  color: var(--help-text); font: 14px/1.45 system-ui, sans-serif; text-align: left; box-sizing: border-box;
}
.snow-help[data-theme=dark], .snow-help-overlay[data-theme=dark] {
  --help-background: #2c2c2a; --help-text: #f2f1ec; --help-soft: #b4b3ad; --help-line: #4b4b47; --help-accent: #e58a6b;
}
.snow-help *, .snow-help-overlay * { box-sizing: border-box; }
.snow-help {
  position: fixed; z-index: 2147483000; width: min(300px, calc(100vw - 24px)); max-height: calc(100vh - 24px);
  overflow: auto; overscroll-behavior: contain; padding: 14px 16px; background: var(--help-background);
  border: 1px solid var(--help-line); border-radius: 14px; box-shadow: 0 12px 36px #0005;
}
.snow-help.snow-help-wide { width: min(500px, calc(100vw - 24px)); }
.snow-help.snow-help-sheet {
  left: 0; right: 0; bottom: 0; top: auto; width: 100%; max-height: 88vh; max-height: 88dvh;
  border-radius: 16px 16px 0 0; padding-bottom: max(16px, env(safe-area-inset-bottom));
}
.snow-help p { margin: 4px 0 10px; }
.snow-help-title { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 15px; }
.snow-help .snow-help-more, .snow-help .snow-help-note { color: var(--help-soft); }
.snow-help .snow-help-note { margin: 8px 0 0; font-size: 12.5px; }
.snow-help button, .snow-help-overlay button {
  font: inherit; color: inherit; cursor: pointer; background: transparent; border: 1px solid var(--help-line);
  border-radius: 9px; min-height: 34px; padding: 4px 14px;
}
.snow-help button:hover, .snow-help-overlay button:hover { border-color: var(--help-soft); }
.snow-help button:focus-visible, .snow-help-overlay button:focus-visible {
  outline: 2px solid var(--help-accent); outline-offset: 2px;
}
.snow-help button[hidden] { display: none; }
.snow-help .snow-help-close {
  flex: none; width: 30px; min-height: 30px; padding: 0; margin: -4px -6px 0 0; border: 0; font-size: 20px;
  color: var(--help-soft);
}
.snow-help-scenes { display: flex; gap: 12px; }
.snow-help-scenes figure { flex: 1 1 0; min-width: 0; margin: 0; }
.snow-help-scene {
  height: 182px; overflow: hidden; border: 1px solid var(--help-line); border-radius: 10px;
  background: #e9eef5;
}
.snow-help[data-theme=dark] .snow-help-scene { background: #1f1f1d; }
.snow-help-frame { display: block; border: 0; pointer-events: none; }
.snow-help-scenes figcaption {
  margin-top: 5px; text-align: center; font-weight: 600; font-variant-numeric: tabular-nums;
}
.snow-help-swatch {
  display: inline-block; width: 11px; height: 11px; margin-right: 6px; border-radius: 50%;
  border: 1px solid var(--help-line);
}
.snow-help-actions { display: flex; gap: 8px; margin-top: 12px; }
.snow-help-overlay {
  position: fixed; inset: 0; z-index: 2147483000; display: flex; flex-direction: column; align-items: center;
  overflow: hidden; background: #e9eef5; touch-action: none;
}
.snow-help-overlay[data-theme=dark] { background: #1f1f1d; }
.snow-help-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 14px;
  padding: 16px 12px; }
.snow-help-heading { margin: 0; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.snow-help-theatre { flex: 1; display: flex; align-items: center; justify-content: center; }
`;

export function addStyles(): void {
  if (document.getElementById('snow-help-styles')) return;
  const style = element('style', { id: 'snow-help-styles' });
  style.textContent = STYLES;
  document.head.append(style);
}
