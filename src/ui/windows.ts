import { batch, signal } from '@preact/signals';

/** Windows that can be open while the cube tells the app to go on. */

export const settingsOpen = signal(false);

/** The solve whose details are open, if wanted with the replay at a certain turn. */
export const shownSolve = signal<{ id: string; at: number | null }>({ id: '', at: null });
export const showSolve = (id: string, at: number | null = null) => void (shownSolve.value = { id, at });

/** The case whose details are open. */
export const shownCase = signal('');
export const showCase = (id: string) => void (shownCase.value = id);

/** The saved round of Case Rush whose details are open. */
export const shownRound = signal('');

/** Another page opens or something begins, and no window may cover it. */
export function closeWindows(): void {
  batch(() => {
    settingsOpen.value = false;
    shownCase.value = shownRound.value = '';
    showSolve('');
  });
}
