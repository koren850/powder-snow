/** Tells whether the snow can be seen, and whether the visitor asks for less motion. */

/** Calls `onChange` now and whenever it differs. Returns a function that stops watching. */
export function watchVisibility(element: HTMLElement, onChange: (visible: boolean) => void): () => void {
  // The page itself is never scrolled away, only hidden with its tab.
  const isPage = element === document.documentElement || element === document.body;
  let onScreen = true;
  let last: boolean | null = null;
  const report = () => {
    const visible = onScreen && !document.hidden;
    if (visible !== last) onChange((last = visible));
  };
  const observer = isPage
    ? null
    : new IntersectionObserver((entries) => {
        onScreen = entries[entries.length - 1]!.isIntersecting;
        report();
      });
  observer?.observe(element);
  document.addEventListener('visibilitychange', report);
  report();
  return () => {
    observer?.disconnect();
    document.removeEventListener('visibilitychange', report);
  };
}

/** Calls `onChange` now and whenever it differs. Returns a function that stops watching. */
export function watchReducedMotion(onChange: (reduced: boolean) => void): () => void {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  const report = () => onChange(query.matches);
  query.addEventListener('change', report);
  report();
  return () => query.removeEventListener('change', report);
}
