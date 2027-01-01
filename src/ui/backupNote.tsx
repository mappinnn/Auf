import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { backupState, declineFound, foundBackup, lastWritten, readFound, writeBackup } from '../data/backup';
import { place, solves } from '../data/store';
import { tell } from './parts';
import { openData, restoreBackup } from './settingsDialog';
import { count, daysAgo, shortDate } from './text';

/** A disk that isn't always connected, or a cloud without internet. Only after so many days, something is wrong. */
const PATIENCE = 3;
const DAY = 24 * 60 * 60 * 1000;

/** What to say about a second place that doesn't take any copies. */
export const silentPlace = (name: string, at: string | number | null | undefined): string =>
  at && Date.now() - new Date(at).getTime() < PATIENCE * DAY ? '' : at ? `No backup in ${name} since ${shortDate(new Date(at))}.` : `No backup in ${name} yet.`;

/** What to say if the copies on this device fail. A copy from today is good enough for a while. */
export const silentCopies = (at: string | number | null): string =>
  at === null ? "Auf can't back up your solves." : daysAgo(new Date(at).toISOString()) === 'today' ? '' : `No backup since ${shortDate(new Date(at))}.`;

function serverProblem(): string {
  const { failed, second } = backupState.value;
  if (failed) return silentCopies(lastWritten());
  return second?.problem ? silentPlace(second.name, second.at) : '';
}

/** What is wrong with the copies, in one sentence. Empty if all is well. The Android app keeps its copies in another way. */
export const copyProblem = signal(serverProblem);

/** Tells on every page if the solves aren't safe, because nobody looks into the settings for that. */
export function BackupNote() {
  // Somebody may have restored it in the settings.
  if (foundBackup.value && place.value === 'own' && foundBackup.value.solves > solves.value.length) return <Offer />;
  const problem = copyProblem.value();
  if (!problem) return null;
  return (
    <div class="banner" role="status">
      <p>{problem}</p>
      <button type="button" class="link" onClick={openData}>
        Open settings
      </button>
    </div>
  );
}

/** For somebody whose browser has lost everything, or who has opened Auf in another one. */
function Offer() {
  const [isBusy, setBusy] = useState(false);
  const found = foundBackup.value!;
  const restore = async () => {
    setBusy(true);
    const { text, isProblem } = await restoreBackup(readFound(found), () => void writeBackup());
    setBusy(false);
    if (!isProblem) foundBackup.value = null;
    tell(text);
  };
  return (
    <div class="notice" role="status">
      <p>
        There is a backup with {count(found.solves, 'solve')} from {daysAgo(found.at)}.
      </p>
      <button type="button" class="primary" disabled={isBusy} onClick={() => void restore()}>
        Restore
      </button>
      <button type="button" disabled={isBusy} onClick={declineFound}>
        Not now
      </button>
    </div>
  );
}
