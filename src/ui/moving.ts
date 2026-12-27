import { options } from 'preact';
import { follow, isNow, isPlain, NAMES, sectionOf, whenMoving, type Direction, type Page } from './route';

/** The way from page to page. Everything changes at once, and only the drawing waits until the browser has a picture of the old page. */

let waiting: (() => void)[] | null = null;
options.debounceRendering = (draw) => queueMicrotask(() => (waiting ? waiting.push(draw) : draw()));

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let current: ViewTransition | null = null;

/** Draws what has changed as one movement, if the browser can do that. */
function moved(direction: Direction | 'fade', game?: string): void {
  if (waiting || !document.startViewTransition || calm.matches || document.hidden) return;
  waiting = [];
  const root = document.documentElement;
  root.dataset.move = direction;
  if (game) root.dataset.opened = game;
  else delete root.dataset.opened;
  const transition = document.startViewTransition(() => {
    const drawings = waiting!;
    waiting = null;
    drawings.forEach((draw) => draw());
  });
  current = transition;
  // Two changes in a row skip the first one, which is fine.
  transition.ready.catch(() => {});
  void transition.finished
    .catch(() => {})
    .then(() => {
      if (current !== transition) return;
      current = null;
      delete root.dataset.move;
      delete root.dataset.opened;
    });
}

/** Where the new page starts, once it is drawn. */
export let startAt = 0;

whenMoving(({ from, to, direction, top }) => {
  startAt = top;
  const isRunning = isNow(from) || isNow(to);
  // The picture of a game grows out of its card, and back into it.
  const isGame = sectionOf(from) === 'games' && sectionOf(to) === 'games' && !isRunning;
  moved(isRunning ? 'fade' : direction, isGame ? (from === 'games' ? to : from).split('/')[1] : undefined);
});

// Nobody has to wait for a movement: whoever clicks means what is below it.
addEventListener('pointerdown', () => current?.skipTransition(), true);
addEventListener(
  'click',
  (event) => {
    if (event.target !== document.documentElement) return;
    const { clientX: x, clientY: y } = event;
    const press = () => {
      const below = document.elementFromPoint(x, y)?.closest<HTMLElement>('button, a, summary, label');
      below?.click();
      return !!below;
    };
    event.stopPropagation();
    if (!press()) void current?.finished.then(press, press);
  },
  true,
);

// The browser follows a link a moment later, and until then a second click would mean the wrong page.
addEventListener('click', (event) => {
  if (event.defaultPrevented || !isPlain(event)) return;
  const path = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]')?.hash.slice(1);
  if (!path || !Object.hasOwn(NAMES, path)) return;
  event.preventDefault();
  follow(path as Page);
});
