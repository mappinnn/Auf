import { access, constants, mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';

/** A second place for the backups, away from the disk with the app. It is only used after the user has chosen it. */

export interface Place {
  /** As the user knows it: "OneDrive (company)". */
  name: string;
  folder: string;
}

/** What is noted about the second place, next to the first copies. */
export interface SecondPlace extends Place {
  /** When the last copy arrived there, as an ISO date. */
  at: string | null;
  /** On the same disk as the app and in no cloud, so it doesn't help when the disk breaks. */
  isSameDisk: boolean;
}

const NOTE = 'second-place.json';
const OWN_FOLDER = 'Auf backups';

/** Everything the search needs to know about this computer. Tests use folders of their own. */
export interface Computer {
  home: string;
  volumes: string;
}
export const THIS_COMPUTER: Computer = { home: homedir(), volumes: '/Volumes' };

async function isUsable(folder: string): Promise<boolean> {
  try {
    await access(folder, constants.W_OK);
    return (await stat(folder)).isDirectory();
  } catch {
    return false;
  }
}

const namesIn = async (folder: string) => {
  try {
    return (await readdir(folder)).filter((name) => !name.startsWith('.')).sort();
  } catch {
    return [];
  }
};

const cloudStorage = ({ home }: Computer) => join(home, 'Library/CloudStorage');
const iCloud = ({ home }: Computer) => join(home, 'Library/Mobile Documents/com~apple~CloudDocs');

/** "GoogleDrive-me@example.com" is the folder of an account. */
function cloudName(name: string): string {
  const [service, ...account] = name.split('-');
  const known = service.replace('GoogleDrive', 'Google Drive');
  return account.length ? `${known} (${account.join('-')})` : known;
}

/** Folders of cloud services and other disks, as far as they can be written to. */
export async function findPlaces(computer = THIS_COMPUTER): Promise<Place[]> {
  const candidates: Place[] = [{ name: 'iCloud Drive', folder: iCloud(computer) }];
  for (const name of await namesIn(cloudStorage(computer))) {
    const folder = join(cloudStorage(computer), name);
    // Google keeps the user's own files one level further down.
    const inner = name.startsWith('GoogleDrive') ? (await namesIn(folder)).find((item) => item === 'My Drive' || item === 'Meine Ablage') : undefined;
    candidates.push({ name: cloudName(name), folder: inner ? join(folder, inner) : folder });
  }
  for (const name of await namesIn(computer.volumes)) {
    const folder = join(computer.volumes, name);
    // The computer's own disk is there as well, as a link.
    if ((await realpath(folder).catch(() => '/')) !== '/') candidates.push({ name: `Disk "${name}"`, folder });
  }
  const usable = await Promise.all(candidates.map(({ folder }) => isUsable(folder)));
  return candidates.filter((_, i) => usable[i]);
}

export async function readSecondPlace(backups: string): Promise<SecondPlace | null> {
  try {
    const { name, folder, at, isSameDisk } = JSON.parse(await readFile(join(backups, NOTE), 'utf8')) as SecondPlace;
    if (typeof folder !== 'string' || !isAbsolute(folder)) return null;
    return { name: String(name), folder, at: typeof at === 'string' ? at : null, isSameDisk: isSameDisk === true };
  } catch {
    return null; // The user hasn't chosen one yet.
  }
}

export async function noteSecondPlace(backups: string, place: SecondPlace | null): Promise<void> {
  await mkdir(backups, { recursive: true });
  await writeFile(join(backups, NOTE), JSON.stringify(place, null, 2));
}

/** A folder that the user can't use for this, with the reason in words. */
export class PlaceError extends Error {}

const isInside = (folder: string, parent: string) => {
  const way = relative(parent, folder);
  return way === '' || (!way.startsWith('..') && !isAbsolute(way));
};

/** Checks a folder that the user has chosen or typed in. Throws a `PlaceError` if it can't be used. */
export async function checkPlace(text: string, backups: string, computer = THIS_COMPUTER): Promise<SecondPlace> {
  const typed = text.trim().replace(/^~(?=\/|$)/, computer.home);
  if (!isAbsolute(typed)) throw new PlaceError('Write the whole path of the folder.');
  const folder = resolve(typed);
  const known = (await findPlaces(computer)).find((place) => place.folder === folder);
  try {
    if (!(await stat(folder)).isDirectory()) throw new PlaceError("That's a file, not a folder.");
  } catch (error) {
    if (error instanceof PlaceError) throw error;
    throw new PlaceError("This folder doesn't exist.");
  }
  if (!(await isUsable(folder))) throw new PlaceError("The app isn't allowed to write into this folder.");
  await mkdir(backups, { recursive: true });
  const real = await realpath(folder);
  if (isInside(real, await realpath(backups))) throw new PlaceError('The first backups are there already. Choose another folder.');
  const inCloud = [iCloud(computer), cloudStorage(computer)].some((parent) => isInside(folder, parent));
  const isSameDisk = !inCloud && (await stat(real)).dev === (await stat(backups)).dev;
  return { name: known?.name ?? basename(folder), folder, at: null, isSameDisk };
}

const HELP = `These are backups of your data in Auf: solves, guided solves,
trained cases, reviews, crosses, puzzles, rounds of the games and your
own algorithms.
There is one file per day.

To get everything back, open Auf, go to Settings, Data, click "Restore backup" and choose the newest file.
Is there more than one folder? Then take the one with the largest files.
Restoring adds what is missing and doesn't delete anything.
`;

/** The folder for the copies in the second place. Null if the place isn't there, like a disk that isn't connected. */
export async function openSecondPlace({ folder }: Place): Promise<string | null> {
  if (!(await isUsable(folder))) return null;
  const own = basename(folder) === OWN_FOLDER ? folder : join(folder, OWN_FOLDER);
  await mkdir(own, { recursive: true });
  await writeFile(join(own, 'How to restore.txt'), HELP, { flag: 'wx' }).catch(() => {}); // It is there already.
  return own;
}
