import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createBackupHandler, storeSecond } from '../server/backup';
import { checkPlace, findPlaces, noteSecondPlace, readSecondPlace } from '../server/places';

const PROFILE = '12345678-1234-1234-1234-123456789abc';
const CONTENT = JSON.stringify({ app: 'cube-timer', version: 1, solves: [{ id: 'a' }] });

let root = '';
let computer = { home: '', volumes: '' };
let backups = '';
let cloud = '';
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'auf-places-'));
  computer = { home: join(root, 'home'), volumes: join(root, 'volumes') };
  backups = join(root, 'app/backups');
  cloud = join(computer.home, 'Library/CloudStorage/OneDrive-company');
  await mkdir(cloud, { recursive: true });
  await mkdir(join(computer.home, 'Library/CloudStorage/GoogleDrive-me/My Drive'), { recursive: true });
  await mkdir(join(computer.volumes, 'Stick'), { recursive: true });
  await mkdir(join(computer.volumes, 'Locked'), { recursive: true });
  await chmod(join(computer.volumes, 'Locked'), 0o500);
});
afterAll(async () => {
  await chmod(join(computer.volumes, 'Locked'), 0o700);
  // A copy for a place that didn't answer in time may still be on its way.
  await rm(root, { recursive: true, maxRetries: 10, retryDelay: 50 });
});

async function ask(path: string, body?: unknown, site = 'same-origin') {
  const request = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]), {
    method: body === undefined ? 'GET' : 'POST', url: path, headers: { 'sec-fetch-site': site },
  });
  let text = '';
  const response = { statusCode: 200, setHeader() {}, end: (value: string) => void (text = value) };
  await createBackupHandler(backups, computer)(request as never, response as never);
  return { status: response.statusCode, body: JSON.parse(text) };
}
const dayFiles = async (folder: string) => (await readdir(join(folder, PROFILE))).filter((name) => name.endsWith('.json'));

describe('the second place for backups', () => {
  it('finds clouds and disks that can be written to', async () => {
    expect((await findPlaces(computer)).map(({ name }) => name)).toEqual(['Google Drive (me)', 'OneDrive (company)', 'Disk "Stick"']);
    expect(await findPlaces({ home: '/nowhere', volumes: '/nowhere' })).toEqual([]);
  });

  it('writes nothing anywhere until one is chosen', async () => {
    expect((await ask('/places')).body).toMatchObject({ second: null });
    const { status, body } = await ask(`/?profile=${PROFILE}`, CONTENT);
    expect([status, body.second]).toEqual([200, null]);
    expect(await dayFiles(backups)).toHaveLength(1);
    expect(await readdir(cloud)).toEqual([]);
  });

  it('gets a copy with every backup, and says when', async () => {
    const chosen = await ask('/place', { folder: '~/Library/CloudStorage/OneDrive-company' });
    expect(chosen.body.second).toMatchObject({ name: 'OneDrive (company)', folder: '~/Library/CloudStorage/OneDrive-company', at: null, isSameDisk: false });
    const { body } = await ask(`/?profile=${PROFILE}`, CONTENT);
    expect(body.second.problem).toBe('');
    expect(Date.now() - Date.parse(body.second.at)).toBeLessThan(5000);
    const own = join(cloud, 'Auf backups');
    const [file] = await dayFiles(own);
    expect(await readFile(join(own, PROFILE, file), 'utf8')).toBe(CONTENT);
    expect(await readdir(own)).toContain('How to restore.txt');
    expect((await ask('/places')).body.second.at).toBe(body.second.at);
  });

  it('keeps the first copy safe while the second place is gone', async () => {
    await ask('/place', { folder: join(computer.volumes, 'Stick') });
    await rm(join(computer.volumes, 'Stick'), { recursive: true });
    const { status, body } = await ask(`/?profile=${PROFILE}`, CONTENT);
    expect(status).toBe(200);
    expect(body.second.problem).toMatch(/can't be reached/);
    // A folder in its place would swallow the copies without anybody noticing.
    expect(await readdir(computer.volumes)).not.toContain('Stick');
    await mkdir(join(computer.volumes, 'Stick'));
    expect((await ask(`/?profile=${PROFILE}`, CONTENT)).body.second.problem).toBe('');
  });

  it('refuses folders that make no sense, with a reason', async () => {
    const reason = async (folder: string) => (await ask('/place', { folder })).body.problem;
    expect(await reason('Documents')).toMatch(/whole path/);
    expect(await reason('~/nothing')).toMatch(/doesn't exist/);
    expect(await reason(backups)).toMatch(/first copies/);
    expect(await reason(join(computer.volumes, 'Locked'))).toMatch(/isn't allowed/);
    await writeFile(join(root, 'file'), '');
    expect(await reason(join(root, 'file'))).toMatch(/not a folder/);
    // The one chosen before stays.
    expect((await readSecondPlace(backups))?.name).toBe('Disk "Stick"');
  });

  it('warns about a folder on the same disk, and forgets a place', async () => {
    expect(await checkPlace(root, backups, computer)).toMatchObject({ isSameDisk: true });
    expect((await ask('/place', { folder: null })).body.second).toBeNull();
    expect((await ask(`/?profile=${PROFILE}`, CONTENT)).body.second).toBeNull();
  });

  it('listens to its own page only', async () => {
    expect((await ask('/places', undefined, 'cross-site')).status).toBe(403);
    expect((await ask('/place', { folder: root }, 'cross-site')).status).toBe(403);
    expect(await readSecondPlace(backups)).toBeNull();
  });

  it("doesn't wait forever for a place that doesn't answer", async () => {
    await noteSecondPlace(backups, { name: 'Slow', folder: cloud, at: null, isSameDisk: false });
    const result = await storeSecond(backups, PROFILE, CONTENT, 0);
    expect(result!.problem === '' || /doesn't answer/.test(result!.problem)).toBe(true);
    vi.restoreAllMocks();
  });
});
