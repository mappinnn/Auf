import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { isFromApp, queryOf } from './cubeAddress.ts';
import { checkPlace, findPlaces, noteSecondPlace, openSecondPlace, PlaceError, readSecondPlace, THIS_COMPUTER, type SecondPlace } from './places.ts';

const MAX_SIZE = 200_000_000;
const FILE = /^(\d{4}-\d{2}-\d{2})(-\d)?\.json$/;
/** The last one of a day. The others were kept aside, because they know something that is gone. */
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;
const PROFILE = /^[0-9a-f-]{36}$/;

/** One write after the other in each folder, or two of them could mix. A slow disk doesn't hold up the others. */
const queues = new Map<string, Promise<unknown>>();

/**
 * Writes today's backup and removes those of the oldest days. A half-written file never replaces a good
 * one, and a file with results that are missing in the new one is kept under another name.
 */
export function storeBackup(folder: string, profile: string, content: string, keepDays = 30, now = new Date()): Promise<string> {
  const write = async () => {
    const target = join(folder, profile);
    await mkdir(target, { recursive: true });
    const pad = (value: number) => String(value).padStart(2, '0');
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const file = join(target, `${day}.json`);
    const draft = `${file}.tmp`;
    await writeFile(draft, content);
    if (await knowsMore(file, content)) await rename(file, join(target, `${day}-${await freeNumber(target, day)}.json`));
    await rename(draft, file);

    const files = (await readdir(target)).filter((name) => FILE.test(name));
    const days = [...new Set(files.map((name) => FILE.exec(name)![1]))].sort().slice(0, -keepDays);
    // With a wrong clock, the new one can be the oldest.
    const old = files.filter((name) => days.includes(FILE.exec(name)![1]) && name !== `${day}.json`);
    await Promise.all(old.map((name) => unlink(join(target, name))));
    return file;
  };
  const result = (queues.get(folder) ?? Promise.resolve()).then(write);
  queues.set(folder, result.catch(() => {}));
  return result;
}

/** Whether a stored backup has records that are missing in the new one. */
async function knowsMore(file: string, content: string): Promise<boolean> {
  try {
    const old = recordsIn(await readFile(file, 'utf8'));
    const next = recordsIn(content);
    return [...old].some(([id, amount]) => (next.get(id) ?? -1) < amount);
  } catch {
    return false; // There is none yet, or it can't be read.
  }
}

/** The newest file in the folder of every other browser. The largest first, because that one has the most in it. */
async function findOthers(folder: string, profile: string): Promise<{ profile: string; file: string; at: Date }[]> {
  const names = (await readdir(folder).catch(() => [])).filter((name) => PROFILE.test(name) && name !== profile);
  const found = await Promise.all(
    names.map(async (name) => {
      const newest = (await readdir(join(folder, name)).catch(() => [])).filter((file) => DAY_FILE.test(file)).sort().at(-1);
      if (!newest) return [];
      const file = join(folder, name, newest);
      const { size, mtime } = await stat(file);
      return [{ profile: name, file, size, at: mtime }];
    }),
  );
  return found.flat().sort((a, b) => b.size - a.size);
}

interface StoredBackup {
  cards?: { caseId: string; reviews?: number }[];
  choices?: { caseId: string; own?: string[] }[];
  [table: string]: unknown;
}

/** Every record of a backup, and how much is in it: a card knows more with every review. */
function recordsIn(content: string): Map<string, number> {
  const backup = JSON.parse(content) as StoredBackup;
  const { cards = [], choices = [] } = backup;
  return new Map<string, number>([
    ...['solves', 'attempts', 'crosses', 'guided', 'tactics', 'games'].flatMap((table) =>
      ((backup[table] ?? []) as { id: string }[]).map(({ id }): [string, number] => [`${table}/${id}`, 0]),
    ),
    ...cards.map(({ caseId, reviews = 0 }): [string, number] => [`cards/${caseId}`, reviews]),
    ...choices.map(({ caseId, own = [] }): [string, number] => [`choices/${caseId}`, own.length]),
  ]);
}

/** Up to nine files per day are kept aside. After that, the last one is replaced. */
async function freeNumber(target: string, day: string): Promise<number> {
  const names = await readdir(target);
  return [1, 2, 3, 4, 5, 6, 7, 8].find((number) => !names.includes(`${day}-${number}.json`)) ?? 9;
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_SIZE) throw new Error('Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** A cloud or a disk may take long to answer, or macOS asks the user for permission first. */
const PATIENCE = 15_000;

export interface SecondCopy extends SecondPlace {
  /** What went wrong this time, for the user. Empty if the copy has arrived. */
  problem: string;
}

/** Writes the same backup to the second place, if the user has chosen one. */
export async function storeSecond(backups: string, profile: string, content: string, patience = PATIENCE): Promise<SecondCopy | null> {
  const place = await readSecondPlace(backups);
  if (!place) return null;
  const write = async (): Promise<SecondCopy> => {
    const folder = await openSecondPlace(place);
    if (!folder) return { ...place, problem: "The place can't be reached at the moment. The next backup goes there as soon as it is back." };
    await storeBackup(folder, profile, content);
    const done = { ...place, at: new Date().toISOString() };
    // The user may have chosen another place in the meantime.
    if ((await readSecondPlace(backups))?.folder === place.folder) await noteSecondPlace(backups, done);
    return { ...done, problem: '' };
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SecondCopy>((answer) => {
    timer = setTimeout(answer, patience, { ...place, problem: "The place doesn't answer. If macOS asks whether the app may use this folder, allow it." });
  });
  try {
    return await Promise.race([write(), late]);
  } catch (error) {
    console.error('Second backup failed:', error);
    return { ...place, problem: "The app couldn't write there. Check that macOS allows it and that there is free space." };
  } finally {
    clearTimeout(timer);
  }
}

export function createBackupHandler(folder: string, computer = THIS_COMPUTER) {
  const short = (path: string) => path.replace(computer.home, '~');
  const shown = <T extends SecondPlace>(place: T | null) => place && { ...place, folder: short(place.folder) };
  const overview = async () => ({
    places: (await findPlaces(computer)).map((place) => ({ ...place, folder: short(place.folder) })),
    second: shown(await readSecondPlace(folder)),
  });
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const answer = (status: number, body: object | null) => {
      response.statusCode = status;
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(body));
    };
    // Nobody else may write files.
    if (!isFromApp(request)) return answer(403, {});
    const [path] = (request.url ?? '').split('?');
    try {
      if (path === '/places' && request.method === 'GET') return answer(200, await overview());
      if (path === '/other' && request.method === 'GET') {
        const others = await findOthers(folder, queryOf(request).get('profile') ?? '');
        const wanted = queryOf(request).get('read');
        if (wanted === null) {
          for (const { profile, at, file } of others) {
            // A damaged one doesn't hide the next.
            const found = await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
            if (found) return answer(200, { profile, at: at.toISOString(), solves: found.solves?.length ?? 0 });
          }
          return answer(200, null);
        }
        const chosen = others.find((other) => other.profile === wanted);
        return chosen ? answer(200, JSON.parse(await readFile(chosen.file, 'utf8'))) : answer(404, {});
      }
      if (request.method !== 'POST') return answer(403, {});
      if (path === '/place') {
        const chosen = (JSON.parse(await readBody(request)) as { folder: string | null }).folder;
        await noteSecondPlace(folder, chosen === null ? null : await checkPlace(String(chosen), folder, computer));
        return answer(200, await overview());
      }
      const profile = queryOf(request).get('profile') ?? '';
      if (!PROFILE.test(profile)) return answer(400, {});
      const content = await readBody(request);
      if (JSON.parse(content).app !== 'cube-timer') return answer(400, {});
      const file = await storeBackup(folder, profile, content);
      answer(200, { file: short(file), second: shown(await storeSecond(folder, profile, content)) });
    } catch (error) {
      if (error instanceof PlaceError) return answer(422, { problem: error.message });
      console.error('Backup failed:', error);
      answer(500, {});
    }
  };
}

/** Keeps a copy of the browser's data in the project folder, one file per day, and another one in the second place. */
export function backup(folder: string): Plugin {
  const handler = createBackupHandler(folder);
  return {
    name: 'cube-timer-backup',
    configureServer: (server) => void server.middlewares.use('/api/backup', handler),
    configurePreviewServer: (server) => void server.middlewares.use('/api/backup', handler),
  };
}
