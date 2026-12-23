import { effect, signal } from '@preact/signals';
import { readData, readSettings, type Data, type Settings } from './records';
import { changes, ownData, ownSettings, profileId } from './store';

const APP = 'cube-timer';

export interface BackupState {
  /** When the last automatic backup was written, or null. */
  at: Date | null;
  file: string;
  failed: boolean;
  /** The second place, or null if none is chosen. Undefined as long as the server hasn't told. */
  second?: SecondCopy | null;
}

export interface Place {
  name: string;
  folder: string;
}

/** The place for the second copy, and how that went. */
export interface SecondCopy extends Place {
  /** When the last copy arrived there, as an ISO date. */
  at: string | null;
  isSameDisk: boolean;
  problem?: string;
}

export const backupState = signal<BackupState>({ at: null, file: '', failed: false });

/** Always the user's own data, also while a guest is here. */
export const createBackup = (): string =>
  JSON.stringify({ app: APP, version: 1, date: new Date().toISOString(), settings: ownSettings(), ...ownData() });

const hasOwnData = (): boolean => Object.values(ownData()).some((list) => list.length > 0);

export interface Backup {
  data: Data;
  settings: Settings;
  /** Number of records that can't be used. */
  damaged: number;
}

/** Reads a backup file. Throws with a message for the user if it isn't one. */
export function readBackup(text: string): Backup {
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    throw new Error("This file can't be read. Choose a .json file saved by Auf.");
  }
  if ((content as { app?: string } | null)?.app !== APP) throw new Error('This file is not a backup of Auf.');
  const data = readData(content);
  const damaged = (Object.keys(data) as (keyof Data)[]).reduce((sum, key) => {
    const given = (content as Record<string, unknown>)[key];
    return sum + (Array.isArray(given) ? given.length - data[key].length : 0);
  }, 0);
  return { data, settings: readSettings((content as { settings?: unknown }).settings), damaged };
}

/** Lets the local server write a copy to the project folder, soon after the start and after every change. */
export function backUpAutomatically(delay = 4000): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    void writeBackup();
  };
  // A hidden tab may be closed any moment.
  const onHide = () => {
    if (document.hidden && timer) write();
  };
  document.addEventListener('visibilitychange', onHide);
  const stop = effect(() => {
    changes.value;
    clearTimeout(timer);
    timer = setTimeout(write, delay);
  });
  return () => {
    stop();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onHide);
  };
}

export async function writeBackup(): Promise<void> {
  if (!hasOwnData() || !profileId()) return;
  try {
    const response = await fetch(`/api/backup?profile=${profileId()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: createBackup(),
    });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    const { file, second } = (await response.json()) as { file: string; second: SecondCopy | null };
    backupState.value = { at: new Date(), file, failed: false, second };
  } catch (error) {
    console.warn('No automatic backup', error);
    backupState.value = { ...backupState.value, failed: true };
  }
}

/** Places that would do for a second copy. */
export const places = signal<Place[]>([]);

function take({ places: found, second }: { places: Place[]; second: SecondCopy | null }): void {
  places.value = found;
  const before = backupState.value.second;
  // The server doesn't note what went wrong last time.
  const problem = second && before?.folder === second.folder ? before.problem : undefined;
  backupState.value = { ...backupState.value, second: second && { ...second, problem } };
}

/** Asks the local server where a second copy could go. */
export async function lookForPlaces(): Promise<void> {
  try {
    const response = await fetch('/api/backup/places');
    if (response.ok) take(await response.json());
  } catch (error) {
    console.warn('No places for a second backup', error);
  }
}

/** Chooses the second place and writes a copy there right away. Returns what is wrong with it, or an empty text. */
export async function choosePlace(folder: string | null): Promise<string> {
  try {
    const response = await fetch('/api/backup/place', { method: 'POST', body: JSON.stringify({ folder }) });
    const result = await response.json();
    if (response.status === 422) return result.problem;
    if (!response.ok) throw new Error(`Status ${response.status}`);
    take(result);
  } catch (error) {
    console.warn("Can't change the second place", error);
    return "That didn't work. Check that Auf is still running, then try again.";
  }
  if (folder) await writeBackup();
  return '';
}
