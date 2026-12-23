import { signal } from '@preact/signals';
import type { Hold } from '../cube/geometry';
import { applyTurn, type Facelets, type Turn } from '../cube/model';
import { pretend, pretendTurn } from './cube';

/** Plays turns on the screen, one after the other, while the cube in the hands stays as it is. */

/** How many turns the picture has shown. Null while nothing is playing. */
export const shownTurns = signal<number | null>(null);
let timer = 0;
const TURN_EVERY = 750;

export function playTurns(start: Facelets, turns: Turn[], hold: Hold, onEnd: () => void): void {
  clearTimeout(timer);
  let position = start;
  let done = 0;
  shownTurns.value = 0;
  pretend(start, hold);
  const step = () => {
    if (done === turns.length) {
      if (stopPlaying()) onEnd();
      return;
    }
    const turn = turns[done++];
    position = applyTurn(position, turn);
    pretendTurn(turn, position);
    shownTurns.value = done;
    timer = window.setTimeout(step, done === turns.length ? 2 * TURN_EVERY : TURN_EVERY);
  };
  timer = window.setTimeout(step, TURN_EVERY);
}

/** Returns whether something was playing. */
export function stopPlaying(): boolean {
  if (shownTurns.value === null) return false;
  clearTimeout(timer);
  shownTurns.value = null;
  return true;
}
