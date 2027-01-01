import { batch } from '@preact/signals';
import { register, replaceOthers, type Training } from './asides';
import { tell } from './parts';
import { goTo } from './route';

/** What the games have in common while they open and close. */

export const registerGame = (name: string, isOpen: () => boolean, close: () => void): Training =>
  register({ isGame: true, isOpen, name: () => name, parting: () => '', close });

/** A game takes the cube from whatever was under way. */
export function openGame(game: Training, begin: () => void): void {
  batch(() => {
    const parting = replaceOthers(game);
    if (parting) tell(parting);
    goTo('games/now');
    begin();
  });
}
