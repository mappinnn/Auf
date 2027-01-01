import { solves } from '../data/store';
import { factsOf } from './facts';

/** So long after the start, everything that somebody waits for is done. */
const START = 4000;
/** Milliseconds that one solve may take on a slow computer or phone. */
const ONE = 5;

/** Looks at the old solves while nothing else happens, so that the statistics open at once, even with thousands of them. */
export function readAhead(after = START): void {
  const list = [...solves.peek()].reverse();
  let at = 0;
  const next = (idle: IdleDeadline) => {
    while (at < list.length && idle.timeRemaining() > ONE) factsOf(list[at++]);
    if (at < list.length) requestIdleCallback(next);
  };
  setTimeout(() => requestIdleCallback(next), after);
}
