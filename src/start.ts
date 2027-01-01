import { effect } from '@preact/signals';
import { openStore, resumeGuest, settings } from './data/store';
import { resumeCross } from './ui/cross';
import { resumeRuns } from './ui/drill';
import { resumeGuided } from './ui/guided';
import { resumeLesson } from './ui/lesson';
import { resumeTactics } from './ui/tactics';
import { isColorBlind } from './view/colors';
import { appearance } from './view/mode';

/** Loads the user's data and what was under way before the page was loaded again. */
export async function start(): Promise<void> {
  // First, because opening the storage can take a while, and there is a message about it.
  effect(() => void (appearance.value = settings.value.appearance));
  await openStore();
  effect(() => {
    isColorBlind.value = settings.value.colorBlind;
    document.documentElement.toggleAttribute('data-color-blind', settings.value.colorBlind);
  });
  resumeRuns();
  resumeLesson();
  resumeCross();
  resumeGuided();
  resumeTactics();
  // The guest comes last, so that what the user had under way is set aside for them.
  resumeGuest();
}
