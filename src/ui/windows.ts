import { batch, signal } from '@preact/signals';

/** Windows that can be open while the cube tells the app to go on. */

export const settingsOpen = signal(false);

/** The case whose details are open. */
export const shownCase = signal('');
export const showCase = (id: string) => void (shownCase.value = id);

/** The saved round of Case Rush whose details are open. */
export const shownRound = signal('');

/** Something begins on the page, and no window may cover it. */
export function closeWindows(): void {
  batch(() => {
    settingsOpen.value = false;
    shownCase.value = shownRound.value = '';
  });
}
