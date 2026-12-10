import { prefersReducedMotion } from './prefers-reduced-motion';

/** Longest wait before giving up on the scrollend event, which not every browser fires. */
const SCROLL_TIMEOUT_MS = 900;

/**
 * Scrolls to the top of the page and runs the callback once it gets there, so that whatever
 * changes up there animates in front of the user.
 */
export function scrollToTopThen(callback: () => void): void {
  if (window.scrollY < 1 || prefersReducedMotion()) {
    window.scrollTo({ top: 0 });
    callback();
    return;
  }
  let timer = 0;
  const arrive = () => {
    window.clearTimeout(timer);
    window.removeEventListener('scrollend', arrive);
    callback();
  };
  window.addEventListener('scrollend', arrive);
  timer = window.setTimeout(arrive, SCROLL_TIMEOUT_MS);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
