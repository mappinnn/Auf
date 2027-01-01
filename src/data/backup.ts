import { effect, signal } from '@preact/signals';
import type { Solve } from '../timer/stats';
import { words } from '../words';
import { readData, readSettings, type Data, type Settings } from './records';
import { changes, ownData, ownSettings, profileId, settings } from './store';

const APP = 'cube-timer';
const VERSION = 1;

/** When the last automatic backup was written, as an ISO date. A new start should still know that. */
const WRITTEN_KEY = 'cube-timer.backed-up';

export interface BackupState {
  /** When the last automatic backup was written since the page opened, or null. */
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

/**
 * Always the user's own data, also while a guest is here.
 *
 * @param withMotion how many of the latest solves tell how the cube was held. That makes up most of a solve
 */
export function createBackup(withMotion = Infinity): string {
  const { solves, ...others } = ownData();
  const lean = solves.map((solve, i): Solve => {
    if (i >= solves.length - withMotion || !solve.recording?.motion) return solve;
    const { motion: _, ...recording } = solve.recording;
    return { ...solve, recording };
  });
  return JSON.stringify({ app: APP, version: VERSION, date: new Date().toISOString(), settings: ownSettings(), solves: lean, ...others });
}

export const hasOwnData = (): boolean => Object.values(ownData()).some((list) => list.length > 0);

export interface Backup {
  /** When it was written, as an ISO date. */
  date: string;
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
  const { app, version = VERSION } = (content ?? {}) as { app?: string; version?: number };
  if (app !== APP) throw new Error('This file is not a backup of Auf.');
  if (version > VERSION) throw new Error(`This backup is from a newer version of Auf. ${words.update}`);
  const data = readData(content);
  const damaged = (Object.keys(data) as (keyof Data)[]).reduce((sum, key) => {
    const given = (content as Record<string, unknown>)[key];
    return sum + (Array.isArray(given) ? given.length - data[key].length : 0);
  }, 0);
  const { date, settings: theirs } = content as { date?: unknown; settings?: unknown };
  return { date: Number.isNaN(Date.parse(String(date))) ? new Date().toISOString() : String(date), data, settings: readSettings(theirs), damaged };
}

/** How long a copy waits if somebody is turning just now. */
const PATIENCE = 5000;

/**
 * Writes a copy soon after the start, and after changes. The local server puts it into the project folder.
 *
 * @param delay milliseconds from a change to its copy, so that one copy has room for several changes
 * @param isAtRest whether nobody is solving. Thousands of solves take a moment, and the clock would stand still for it
 */
export function backUpAutomatically(delay: number, isAtRest: () => boolean, writeCopy = writeBackup, first = delay): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = first;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    void writeCopy();
  };
  const writeAtRest = () => {
    if (isAtRest()) write();
    else timer = setTimeout(writeAtRest, PATIENCE);
  };
  // A hidden tab may be closed any moment.
  const onHide = () => {
    if (document.hidden && timer) write();
  };
  document.addEventListener('visibilitychange', onHide);
  const stop = effect(() => {
    changes.value;
    settings.value;
    timer ??= setTimeout(writeAtRest, wait);
    wait = delay;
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
    const at = new Date();
    backupState.value = { at, file, failed: false, second };
    note(WRITTEN_KEY, at.toISOString());
  } catch (error) {
    console.warn('No automatic backup', error);
    backupState.value = { ...backupState.value, failed: true };
  }
}

function note(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Without storage, the store has told the user already.
  }
}

/** When the last automatic backup was written, also before the page opened. Null if there was none, or nobody knows. */
export function lastWritten(): string | null {
  try {
    return localStorage.getItem(WRITTEN_KEY);
  } catch {
    return null;
  }
}

/** The backup of another browser, or of this one before it lost its data. */
export interface FoundBackup {
  /** Its folder. */
  profile: string;
  /** When it was written, as an ISO date. */
  at: string;
  solves: number;
}

/** Something to offer to somebody who starts with nothing, or null. */
export const foundBackup = signal<FoundBackup | null>(null);
// Whoever has restored it in the settings isn't asked again, even after deleting a solve.
effect(() => {
  void changes.value;
  if (foundBackup.value && ownData().solves.length >= foundBackup.value.solves) foundBackup.value = null;
});
const DECLINED_KEY = 'cube-timer.declined';
/** With so many solves, somebody has begun anew for good. */
const BEGINNING = 25;

/** Chrome can lose the data of a page without a word. Then its backup is still next to the app, and only the server knows. */
export async function lookForBackup(): Promise<void> {
  const known = ownData().solves.length;
  if (!profileId() || known >= BEGINNING) return;
  try {
    const response = await fetch(`/api/backup/other?profile=${profileId()}`);
    const found = response.ok ? ((await response.json()) as FoundBackup | null) : null;
    if (found && found.solves > known && localStorage.getItem(DECLINED_KEY) !== found.profile) foundBackup.value = found;
  } catch (error) {
    console.warn('No look for other backups', error);
  }
}

/** The text of the backup that was found. */
export async function readFound({ profile }: FoundBackup): Promise<string> {
  const response = await fetch(`/api/backup/other?profile=${profileId()}&read=${profile}`);
  if (!response.ok) throw new Error("The backup can't be read. Check that Auf is still running, then try again.");
  return response.text();
}

/** The user doesn't want it. */
export function declineFound(): void {
  note(DECLINED_KEY, foundBackup.value!.profile);
  foundBackup.value = null;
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
