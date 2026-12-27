import 'fake-indexeddb/auto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storeBackup } from '../server/backup';
import { SOLVED } from '../src/cube/model';
import type { Attempt, CrossTry, GameRound } from '../src/data/records';
import type { Solve } from '../src/timer/stats';
import { schedule } from '../src/train/review';

const oldSolves = [
  { id: 'a', date: '2026-12-20T10:00:00.000Z', time: 31234.5, penalty: 'none', scramble: "R U2 F'", turns: 61 },
  { id: 'b', date: '2026-12-21T10:00:00.000Z', time: 28000, penalty: '+2', scramble: '', turns: 55 },
];
const attempt: Attempt = {
  id: 't1', date: '2026-12-22T10:00:00.000Z', caseId: 'oll2-sune', mode: 'review', outcome: 'solved',
  recognition: 900, execution: 1500, turns: 7, grade: 'good',
};

let storage: Map<string, string>;
let run = 0;

/** Loads the app's modules anew, as if the page had been opened. */
async function openPage(name = `test-${run}`) {
  vi.resetModules();
  const store = await import('../src/data/store');
  const backup = await import('../src/data/backup');
  await store.openStore(name);
  return { ...store, ...backup };
}

beforeEach(() => {
  run++;
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  });
});

describe('store', () => {
  it('takes over the solves of the first version once and leaves the originals alone', async () => {
    const original = JSON.stringify(oldSolves);
    storage.set('cube-timer.solves', original);
    const first = await openPage();
    expect(first.solves.value).toEqual(oldSolves);
    first.removeSolve('a');
    await new Promise((resolve) => setTimeout(resolve, 20));

    const second = await openPage();
    expect(second.solves.value.map((solve) => solve.id)).toEqual(['b']); // not adopted again
    expect(storage.get('cube-timer.solves')).toBe(original);
    expect(second.profileId()).toBe(first.profileId());
  });

  it('starts empty and without errors when the old data is damaged', async () => {
    storage.set('cube-timer.solves', '{"broken');
    const page = await openPage();
    expect(page.solves.value).toEqual([]);
    expect(page.storageProblem.value).toBe('');
  });

  it('skips damaged solves but keeps the good ones', async () => {
    storage.set('cube-timer.solves', JSON.stringify([oldSolves[0], null, { id: 'x' }, 5]));
    expect((await openPage()).solves.value).toEqual([oldSolves[0]]);
  });

  it('keeps solves, attempts, cards and choices after a reload', async () => {
    const page = await openPage();
    const recording = { start: SOLVED, turns: 'Rr', gaps: [0, 120] };
    // The number of turns comes from the recording.
    const solve: Solve = { ...(oldSolves[0] as Solve), turns: 2, recording };
    const card = schedule(null, 'oll2-sune', 'good', Date.now());
    await page.addSolve(solve);
    await page.changeSolve('a', { penalty: 'dnf' });
    await page.addAttempt(attempt, card);
    await page.changeChoice('oll2-sune', { alg: "y' R' U2 (R U R' U) R" });

    const again = await openPage();
    expect(again.solves.value).toEqual([{ ...solve, penalty: 'dnf' }]);
    expect(again.attempts.value).toEqual([attempt]);
    expect(again.cards.value.get('oll2-sune')).toEqual(card);
    expect(again.choices.value.get('oll2-sune')?.alg).toBe("y' R' U2 (R U R' U) R");
  });

  it('keeps every turn and rotation in a backup, and drops only what is damaged', async () => {
    const page = await openPage();
    const recording = { start: SOLVED, turns: 'Rr', gaps: [0, 120] };
    const motion = { gaps: [-900, 1000], rotations: 'PPP}PpPp' };
    const solve: Solve = { ...(oldSolves[0] as Solve), turns: 2, recording: { ...recording, motion } };
    await page.addSolve(solve);
    await page.addAttempt({ ...attempt, turns: 2, recording, earlier: [recording, recording] });
    await page.addCross({ ...crossTry, turns: 2, recording });
    await page.addGuided({ id: 'g', date: attempt.date, cross: 'U', steps: [{ step: 'cross', help: 0, turns: 5 }], recording });
    const text = page.createBackup();
    const { data, damaged } = page.readBackup(text);
    expect(damaged).toBe(0);
    expect(data).toEqual(page.ownData());

    const broken = JSON.parse(text);
    broken.solves[0].recording.motion.rotations = 'PPP}';
    broken.attempts[0].earlier[0].turns = 'RX';
    broken.attempts[0].recording.gaps = null;
    const rest = page.readBackup(JSON.stringify(broken));
    expect(rest.damaged).toBe(0);
    expect(rest.data.solves).toEqual([{ ...solve, recording }]);
    expect(rest.data.attempts).toEqual([{ ...attempt, turns: 2, earlier: [recording] }]);
  });

  it('brings a deleted solve back', async () => {
    storage.set('cube-timer.solves', JSON.stringify(oldSolves));
    const page = await openPage();
    const undo = page.removeSolve('a');
    expect(page.solves.value).toHaveLength(1);
    undo();
    undo();
    expect(page.solves.value).toEqual(oldSolves);
  });

  it('never undoes across the border of the demo', async () => {
    const page = await openPage();
    await page.addSolve(oldSolves[0] as Solve);
    page.enterDemo();
    await page.addSolve({ ...(oldSolves[0] as Solve), id: 'demo' });
    const undo = page.removeSolve('demo');
    page.leaveDemo();
    undo();
    expect(page.solves.value).toEqual([oldSolves[0]]);
    expect((await openPage()).solves.value).toEqual([oldSolves[0]]);
  });

  it('undoes behind a demo that was started in the meantime', async () => {
    storage.set('cube-timer.solves', JSON.stringify(oldSolves));
    const page = await openPage();
    const undo = page.removeSolve('a');
    page.enterDemo();
    await page.addSolve({ ...(oldSolves[0] as Solve), id: 'demo' });
    undo();
    undo();
    expect(page.solves.value.map(({ id }) => id)).toEqual(['demo']);
    page.leaveDemo();
    expect(page.solves.value).toEqual(oldSolves);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await openPage()).solves.value).toEqual(oldSolves);
  });

  it('forgets the settings of the demo', async () => {
    const page = await openPage();
    page.changeSettings({ newPerDay: 7 });
    page.enterDemo();
    page.changeSettings({ newPerDay: 3, showAlg: true });
    expect(page.settings.value).toMatchObject({ newPerDay: 3, showAlg: true });
    expect((await openPage()).settings.value).toMatchObject({ newPerDay: 7, showAlg: false });
    page.leaveDemo();
    expect(page.settings.value).toMatchObject({ newPerDay: 7, showAlg: false });
  });

  it('takes the latest review of a case back when it is deleted', async () => {
    const page = await openPage();
    const now = Date.now();
    const first = schedule(null, 'oll2-sune', 'good', now);
    const second = schedule(first, 'oll2-sune', 'again', now);
    await page.addAttempt({ ...attempt, id: 'r1', before: null }, first);
    await page.addAttempt({ ...attempt, id: 'r2', grade: 'again', before: first }, second);
    const card = () => page.cards.value.get('oll2-sune');

    // Later answers build on the first one.
    page.removeAttempt('r1')();
    expect(card()).toEqual(second);

    const undo = page.removeAttempt('r2');
    expect(card()).toEqual(first);
    await vi.waitFor(async () => expect((await openPage()).cards.value.get('oll2-sune')).toEqual(first));
    undo();
    expect(card()).toEqual(second);
    page.removeAttempt('r2');
    const undoFirst = page.removeAttempt('r1');
    expect(card()).toBeUndefined();
    await vi.waitFor(async () => expect((await openPage()).cards.value.size).toBe(0));
    undoFirst();
    expect(card()).toEqual(first);
    await vi.waitFor(async () => expect((await openPage()).attempts.value).toMatchObject([{ id: 'r1', before: null }]));
  });

  it('leaves the card alone when an attempt from before the app noted it is deleted', async () => {
    const page = await openPage();
    const card = schedule(null, 'oll2-sune', 'good', Date.now());
    await page.addAttempt(attempt, card);
    page.removeAttempt(attempt.id);
    expect(page.cards.value.get('oll2-sune')).toEqual(card);
  });

  it('never mixes demo data with real data', async () => {
    storage.set('cube-timer.solves', JSON.stringify(oldSolves));
    const page = await openPage();
    page.enterDemo();
    expect(page.solves.value).toEqual([]);
    await page.addSolve({ ...(oldSolves[0] as Solve), id: 'demo' });
    expect(page.solves.value).toHaveLength(1);
    page.leaveDemo();
    expect(page.solves.value).toEqual(oldSolves);
    expect((await openPage()).solves.value).toEqual(oldSolves);
  });

  it('keeps earlier settings and fills in new ones', async () => {
    storage.set('cube-timer.settings', JSON.stringify({ inspection: false, followRotation: true, deck: ['f2l', 'nonsense'] }));
    const page = await openPage();
    expect(page.settings.value).toMatchObject({ inspection: false, followRotation: true, deck: ['f2l'], newPerDay: 10 });
    page.changeSettings({ newPerDay: 5 });
    expect((await openPage()).settings.value.newPerDay).toBe(5);
  });

  it('says so when the browser refuses to store anything', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked');
    });
    const page = await openPage();
    expect(page.storageProblem.value).toContain('nothing you do now is saved');
    expect(page.profileId()).toBe(''); // no backup without the stored data
    await page.addSolve(oldSolves[0] as Solve); // still usable
    expect(page.solves.value).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

describe('when storing fails', () => {
  const solveOf = (id: string): Solve => ({ ...(oldSolves[0] as Solve), id });
  const idsIn = (page: { solves: { value: Solve[] } }) => page.solves.value.map(({ id }) => id);

  /** Lets writes fail, like on a full disk. */
  function breakWrites() {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const transaction = IDBDatabase.prototype.transaction;
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, tables, mode, options) {
      if (mode === 'readwrite') throw new DOMException('Full', 'QuotaExceededError');
      return transaction.call(this, tables, mode, options);
    });
    return () => spy.mockRestore();
  }
  afterEach(() => vi.restoreAllMocks());

  it('keeps every change and stores it with the next one that works', async () => {
    const page = await openPage();
    await page.addSolve(solveOf('a'));
    const repair = breakWrites();
    await page.addSolve(solveOf('b'));
    await page.addAttempt(attempt, schedule(null, 'oll2-sune', 'good', Date.now()));
    void page.removeSolve('a');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(page.storageProblem.value).toContain('Keep this page open');
    expect(page.profileId()).not.toBe(''); // the backup has everything the page has
    repair();
    await page.addSolve(solveOf('c'));
    expect(page.storageProblem.value).toBe('');

    const again = await openPage();
    expect(idsIn(again).sort()).toEqual(['b', 'c']);
    expect(again.attempts.value).toHaveLength(1);
    expect(again.cards.value.size).toBe(1);
  });

  it('tries again by itself', async () => {
    const page = await openPage();
    const repair = breakWrites();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await page.addSolve(solveOf('a'));
    repair();
    vi.advanceTimersByTime(6000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(page.storageProblem.value).toBe(''));
    expect(idsIn(await openPage())).toEqual(['a']);
  });

  it('asks before the page closes as long as something is only there', async () => {
    const leaving: ((event: { preventDefault(): void }) => void)[] = [];
    vi.stubGlobal('addEventListener', (type: string, listener: () => void) => type === 'beforeunload' && leaving.push(listener));
    const page = await openPage();
    const asks = () => {
      const preventDefault = vi.fn();
      leaving.forEach((listener) => listener({ preventDefault }));
      return preventDefault.mock.calls.length > 0;
    };
    await page.addSolve(solveOf('a'));
    expect(asks()).toBe(false);
    const repair = breakWrites();
    await page.addSolve(solveOf('b'));
    expect(asks()).toBe(true);
    repair();
    await page.addSolve(solveOf('c'));
    expect(asks()).toBe(false);
    // After an update in another tab, nothing can be saved any more.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await new Promise<void>((resolve) => {
      const request = indexedDB.open(`test-${run}`, 99);
      request.onsuccess = () => resolve(request.result.close());
    });
    await page.addSolve(solveOf('d'));
    expect(asks()).toBe(true);
    vi.stubGlobal('addEventListener', undefined);
  });

  it('says that the data is from a newer version', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await new Promise<void>((resolve) => {
      const request = indexedDB.open(`test-${run}`, 99);
      request.onsuccess = () => resolve(request.result.close());
    });
    const page = await openPage();
    expect(page.storageProblem.value).toContain('a newer version of Auf');
    expect(page.profileId()).toBe('');
  });

  it('reads what another tab has done in the meantime', async () => {
    const a = await openPage();
    const b = await openPage();
    const first = schedule(null, 'oll2-sune', 'good', Date.now());
    await a.addAttempt({ ...attempt, before: null }, first);
    await vi.waitFor(() => expect(b.cards.value.size).toBe(1));
    const repair = breakWrites();
    await b.addSolve(solveOf('a')); // now it has no connection
    repair();
    await a.addAttempt({ ...attempt, id: 't2', before: first }, schedule(first, 'oll2-sune', 'good', Date.now()));
    await b.addSolve(solveOf('b'));
    await vi.waitFor(() => expect(b.cards.value.get('oll2-sune')!.reviews).toBe(2));
    expect(b.attempts.value).toHaveLength(2);
    expect(idsIn(b)).toEqual(['a', 'b']);
  });

  it('tells the truth when a newer version has changed the storage', async () => {
    const page = await openPage();
    await page.addSolve(solveOf('a'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const newer = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(`test-${run}`, 99);
      request.onsuccess = () => resolve(request.result);
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await page.addSolve(solveOf('b'));
    expect(page.storageProblem.value).toContain('save a backup in the settings, load this page again');
    // Trying again would never help.
    const open = vi.spyOn(indexedDB, 'open');
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    expect(open).not.toHaveBeenCalled();
    // The backup has what the storage hasn't.
    expect(JSON.parse(page.createBackup()).solves).toHaveLength(2);
    newer.close();
  });

  it('shows what can be read, and makes no backup of only a part', async () => {
    const page = await openPage();
    await page.addSolve(solveOf('a'));
    await page.addAttempt(attempt, schedule(null, 'oll2-sune', 'good', Date.now()));

    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getAll = IDBObjectStore.prototype.getAll;
    vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (this: IDBObjectStore) {
      if (this.name === 'cards') throw new Error('damaged');
      return getAll.call(this);
    });
    const broken = await openPage();
    expect(idsIn(broken)).toEqual(['a']);
    expect(broken.storageProblem.value).toContain("can't be read");
    expect(broken.profileId()).toBe('');
    await broken.addSolve(solveOf('b')); // still stored
    await broken.addAttempt({ ...attempt, id: 't2' }, schedule(null, 'oll2-sune', 'again', Date.now()));
    vi.restoreAllMocks();

    const again = await openPage();
    expect(idsIn(again).sort()).toEqual(['a', 'b']);
    expect(again.attempts.value).toHaveLength(2);
    expect(again.cards.value.get('oll2-sune')!.state).toBe('review'); // the unread card wasn't replaced
  });
});

describe('two tabs', () => {
  it('see the changes of each other', async () => {
    const a = await openPage();
    const b = await openPage();
    await a.addSolve({ ...(oldSolves[0] as Solve), id: 'x' });
    await vi.waitFor(() => expect(b.solves.value).toHaveLength(1));
    await b.changeSolve('x', { penalty: 'dnf' });
    await b.addAttempt(attempt, schedule(null, 'oll2-sune', 'good', Date.now()));
    await vi.waitFor(() => expect(a.solves.value[0].penalty).toBe('dnf'));
    await vi.waitFor(() => expect(a.cards.value.size).toBe(1));
    expect(a.ownData()).toEqual(b.ownData());
  });

  it('never lose sight of a solve while they read what the other one has stored', async () => {
    const a = await openPage();
    const b = await openPage();
    const solveOf = (id: string) => ({ ...(oldSolves[0] as Solve), id });
    // A little later every time, so that some solves arrive in the middle of reading.
    for (let i = 0; i < 40; i++) {
      await b.addSolve(solveOf(`b${i}`));
      for (let step = 0; step < i; step++) await new Promise((resolve) => setImmediate(resolve));
      await a.addSolve(solveOf(`a${i}`));
      await vi.waitFor(() => expect(a.solves.value).toHaveLength(2 * i + 2), 500);
    }
  });

  it("don't disturb a demo", async () => {
    const a = await openPage();
    const b = await openPage();
    b.enterDemo();
    await a.addSolve({ ...(oldSolves[0] as Solve), id: 'x' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(b.solves.value).toEqual([]);
    b.leaveDemo();
    expect(b.solves.value).toHaveLength(1);
  });
});

const crossTry: CrossTry = {
  id: 'cross-1', date: '2026-12-22T10:00:00.000Z', session: 's', cross: 'U', level: 1, best: 4, turns: 6, time: 5200, outcome: 'solved', isRepeat: true,
};

describe('crosses', () => {
  it('get their table next to the data of an earlier version', async () => {
    const name = `earlier-${run}`;
    const earlier = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const { result: db } = request;
        for (const table of ['solves', 'attempts']) db.createObjectStore(table, { keyPath: 'id' });
        for (const table of ['cards', 'choices']) db.createObjectStore(table, { keyPath: 'caseId' });
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
    });
    const { result } = await new Promise<IDBRequest>((resolve) => {
      const transaction = earlier.transaction(['solves', 'attempts', 'meta'], 'readwrite');
      transaction.objectStore('solves').put({ ...(oldSolves[0] as Solve), id: 'kept' });
      transaction.objectStore('attempts').put(attempt);
      transaction.objectStore('meta').put({ key: 'profile', value: 'the-same' });
      const last = transaction.objectStore('meta').put({ key: 'adopted', value: '2026-12-20' });
      transaction.oncomplete = () => resolve(last);
    });
    expect(result).toBe('adopted');
    earlier.close();

    const page = await openPage(name);
    expect(page.storageProblem.value).toBe('');
    expect(page.solves.value.map(({ id }) => id)).toEqual(['kept']);
    expect(page.attempts.value).toHaveLength(1);
    expect(page.profileId()).toBe('the-same');
    await page.addCross(crossTry);
    expect((await openPage(name)).crosses.value).toEqual([crossTry]);
  });

  it('can be deleted and brought back, and damaged ones are left out', async () => {
    const page = await openPage();
    await page.addCross(crossTry);
    const undo = page.removeCross('cross-1');
    expect(page.crosses.value).toEqual([]);
    undo();
    expect(page.crosses.value).toEqual([crossTry]);
    const damaged = [{ ...crossTry, level: 9 }, { ...crossTry, cross: 'X' }, { ...crossTry, time: -1 }, null, crossTry];
    const { data, damaged: count } = page.readBackup(JSON.stringify({ app: 'cube-timer', crosses: damaged }));
    expect(data.crosses).toEqual([crossTry]);
    expect(count).toBe(4);
  });
});

const gameRound: GameRound = {
  id: 'game-1', date: '2026-12-22T10:00:00.000Z', score: 40, streak: 12, mistakes: 3, time: 61_000, turns: { "B'": [3, 3600], R2: [2, 1500] },
};

describe('rounds of the games', () => {
  it('are kept, move to another browser, and damaged ones are left out', async () => {
    const page = await openPage();
    await page.addGame(gameRound);
    expect((await openPage()).games.value).toEqual([gameRound]);
    const text = page.createBackup();
    const other = await openPage(`games-${run}`);
    expect(await other.importData(other.readBackup(text).data)).toMatchObject({ solves: 0, games: 1, isSaved: true });
    expect(await other.importData(other.readBackup(text).data)).toMatchObject({ games: 0 });
    expect(other.games.value).toEqual([gameRound]);
    const damaged = [{ ...gameRound, score: 0 }, { ...gameRound, time: 'long' }, { ...gameRound, date: 'never' }, null, { ...gameRound, turns: { ...gameRound.turns, X: [1, 2], R: [1], U: ['a', 2] } }];
    const { data, damaged: count } = page.readBackup(JSON.stringify({ app: 'cube-timer', games: damaged }));
    expect(data.games).toEqual([gameRound]);
    expect(count).toBe(4);
  });

  it('keeps the runs over the islands, but none with broken numbers', async () => {
    const page = await openPage(`hop-${run}`);
    const hop = { hits: 40, solves: 1, bpm: 118, slips: { R: [12, 1], "B'": [3, 3] } };
    const round = { ...gameRound, id: 'hop', turns: {}, hop };
    const read = page.readBackup(JSON.stringify({
      app: 'cube-timer',
      games: [round, { ...round, hop: null }, { ...round, hop: { ...hop, bpm: 'fast' } }, { ...round, hop: { ...hop, slips: { R: [12, 1], X: [1, 1], "B'": 3 } } }],
    }));
    expect(read.data.games).toEqual([round, { ...round, hop: { ...hop, slips: { R: [12, 1] } } }]);
    expect(read.damaged).toBe(2);
    const later = { ...round, hop: { ...hop, rules: 2 } };
    expect(page.readBackup(JSON.stringify({ app: 'cube-timer', games: [later, { ...round, hop: { ...hop, rules: 'none' } }] })).data.games).toEqual([later, round]);
  });

  it('of Case Rush keep their cases', async () => {
    const page = await openPage(`rush-${run}`);
    const rush = { set: 'two', cases: { 'pll-t': [2, 7000] }, missed: ['pll-h'] } as const;
    const tried = { caseId: 'pll-t', outcome: 'solved', recognition: 1500, execution: 2000, lost: 0, turns: 12, mistakes: 0 };
    const round = { ...gameRound, turns: {}, rush } as unknown as GameRound;
    const detailed = { ...round, id: 'game-2', rush: { ...rush, tries: [tried, { ...tried, outcome: 'open' }] } } as unknown as GameRound;
    await page.addGame(round);
    await page.addGame(detailed);
    expect((await openPage(`rush-${run}`)).games.value).toEqual([round, detailed]);
    const { data, damaged } = page.readBackup(page.createBackup());
    expect([data.games, damaged]).toEqual([[round, detailed], 0]);
    const broken = [
      { ...round, rush: { set: 'two', cases: { 'pll-t': [2, 7000], nothing: [1, 2], 'pll-h': 'x' }, missed: ['pll-h', 'nothing', 4] } },
      { ...round, rush: { set: 'two' } },
      // Without one of its cases, the others would tell something wrong.
      { ...round, rush: { ...rush, tries: [tried, { ...tried, caseId: 'nothing' }] } },
      { ...round, rush: { ...rush, tries: [{ ...tried, lost: -1 }] } },
      { ...round, rush: { ...rush, set: 'some' } },
      { ...round, rush: null },
    ];
    const read = page.readBackup(JSON.stringify({ app: 'cube-timer', games: broken }));
    expect(read.data.games).toEqual([round, { ...round, rush: { set: 'two', cases: {}, missed: [] } }, round, round]);
    expect(read.damaged).toBe(2);
  });

  it('leave the time of a normal scramble with its solve', async () => {
    const page = await openPage();
    await page.addSolve({ ...(oldSolves[0] as Solve), scrambled: 21_000 });
    expect((await openPage()).solves.value[0].scrambled).toBe(21_000);
    const { data } = page.readBackup(JSON.stringify({ app: 'cube-timer', solves: [page.solves.value[0], { ...oldSolves[1], scrambled: -4 }] }));
    expect(data.solves.map(({ scrambled }) => scrambled)).toEqual([21_000, undefined]);
  });
});

describe('backup', () => {
  it('restores everything into an empty browser and adds only what is missing elsewhere', async () => {
    storage.set('cube-timer.solves', JSON.stringify(oldSolves));
    const page = await openPage();
    await page.addAttempt(attempt, schedule(null, 'oll2-sune', 'good', Date.now()));
    await page.addCross(crossTry);
    const text = page.createBackup();

    storage.clear();
    const other = await openPage(`other-${run}`);
    expect(await other.importData(other.readBackup(text).data)).toEqual({ solves: 2, attempts: 1, cards: 1, crosses: 1, guided: 0, tactics: 0, games: 0, algs: 0, isSaved: true });
    expect(other.ownData()).toEqual(page.ownData());
    expect(await other.importData(other.readBackup(text).data)).toEqual({ solves: 0, attempts: 0, cards: 0, crosses: 0, guided: 0, tactics: 0, games: 0, algs: 0, isSaved: true });
    expect((await openPage(`other-${run}`)).ownData()).toEqual(page.ownData());
  });

  it('adds own algorithms to cases that already have some, and keeps the choice made here', async () => {
    const [mine, theirs] = ["(R U R' U) R U2 R'", "R U R' U R U' U' R'"];
    const page = await openPage();
    await page.changeChoice('oll2-sune', { alg: theirs, own: [theirs] });
    expect(page.isEmpty.value).toBe(false); // so it can be saved
    const text = page.createBackup();

    const other = await openPage(`other-${run}`);
    await other.changeChoice('oll2-sune', { alg: mine, own: [mine], paused: true });
    expect(await other.importData(other.readBackup(text).data)).toMatchObject({ algs: 1 });
    expect(other.choices.value.get('oll2-sune')).toEqual({ caseId: 'oll2-sune', alg: mine, own: [mine, theirs], paused: true });
    expect(await other.importData(other.readBackup(text).data)).toMatchObject({ algs: 0 });
  });

  it("doesn't put a whole last layer together again without one of its cases", async () => {
    const page = await openPage();
    const one = (id: string, more: Partial<Attempt>): Attempt => ({ ...attempt, id, mode: 'train', grade: undefined, ...more });
    const layer = [one('oll', { layer: 'x', caseId: 'oll-27' }), one('pll', { layer: 'x', caseId: 'pll-t', finish: 300 })];
    for (const item of layer) await page.addAttempt(item);
    const text = page.createBackup();
    page.removeAttempt('pll');
    await page.importData(page.readBackup(text).data);
    expect(page.attempts.value.map(({ id }) => id).sort()).toEqual(['oll', 'pll']);
    expect(page.attempts.value.some(({ layer, finish }) => layer || finish)).toBe(false);
    // In another browser, it is whole.
    const other = await openPage(`other-${run}`);
    await other.importData(other.readBackup(text).data);
    expect(other.attempts.value).toMatchObject(layer.map(({ id, layer, finish }) => ({ id, layer, ...(finish ? { finish } : {}) })));
  });

  it('keeps the card here when an answer without its card is deleted', async () => {
    const page = await openPage();
    const card = schedule(null, 'oll2-sune', 'easy', Date.now());
    await page.addAttempt({ ...attempt, id: 'mine', before: null }, card);
    page.enterGuest('Kim');
    await page.addAttempt({ ...attempt, id: 'theirs', before: null }, schedule(null, 'oll2-sune', 'good', Date.now()));
    await page.leaveGuest(page.guestData());
    page.removeAttempt('theirs');
    expect(page.attempts.value.map(({ id }) => id)).toEqual(['mine']);
    expect(page.cards.value.get('oll2-sune')).toEqual(card);
  });

  it('knows only levels of the cross that there are', async () => {
    const page = await openPage();
    const settingsOf = (settings: object) => page.readBackup(JSON.stringify({ app: 'cube-timer', settings })).settings!;
    expect(settingsOf({ crossLevel: 3, blindLevel: 2 })).toMatchObject({ crossLevel: 3, blindLevel: 2 });
    for (const level of ['1', 'length', 5, -1, 0.5]) expect(settingsOf({ crossLevel: level, blindLevel: level })).toMatchObject({ crossLevel: 0, blindLevel: 0 });
  });

  it('keeps a chosen algorithm that the library has no more', async () => {
    const page = await openPage();
    const alg = "y2 R' U R' U' R3 U' (R' U R U) R2";
    const choicesOf = (choice: object) => page.readBackup(JSON.stringify({ app: 'cube-timer', choices: [{ caseId: 'pll-ub', ...choice }] })).data.choices;
    expect(choicesOf({ alg })).toEqual([{ caseId: 'pll-ub', alg, own: [alg] }]);
    expect(choicesOf({ alg: 'R U R' })).toEqual([{ caseId: 'pll-ub' }]);
  });

  it('refuses times that nobody can have', async () => {
    const page = await openPage();
    const solves = [oldSolves[0], { ...oldSolves[1], time: 1e15 }];
    const attempts = [attempt, { ...attempt, id: 't2', execution: 1e12 }];
    const { data, damaged } = page.readBackup(JSON.stringify({ app: 'cube-timer', solves, attempts }));
    expect([data.solves.length, data.attempts.length, damaged]).toEqual([1, 1, 2]);
  });

  it('refuses other files', async () => {
    const page = await openPage();
    expect(() => page.readBackup('hello')).toThrow("can't be read");
    expect(() => page.readBackup('{"a":1}')).toThrow('not a backup');
    expect(page.readBackup('{"app":"cube-timer","solves":[{"id":1}],"cards":"x"}')).toMatchObject({
      data: { solves: [], attempts: [], cards: [], choices: [] },
      damaged: 1,
    });
  });
});

describe('backup files', () => {
  let folder: string;
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'cube-timer-'))));
  afterEach(() => rm(folder, { recursive: true }));

  const contentOf = (ids: string[], pad = 0) => JSON.stringify({ solves: ids.map((id) => ({ id })), pad: 'x'.repeat(pad) });

  it('keeps an older copy that knows more', async () => {
    const day = new Date(2026, 0, 5);
    await storeBackup(folder, 'p', contentOf(['a', 'b', 'c']), 3, day);
    await storeBackup(folder, 'p', contentOf(['a', 'b', 'c', 'd']), 3, day);
    expect(await readdir(join(folder, 'p'))).toEqual(['2026-01-05.json']);
    await storeBackup(folder, 'p', contentOf(['a']), 3, day);
    expect((await readdir(join(folder, 'p'))).sort()).toEqual(['2026-01-05-1.json', '2026-01-05.json']);
    expect(await readFile(join(folder, 'p', '2026-01-05-1.json'), 'utf8')).toBe(contentOf(['a', 'b', 'c', 'd']));
  });

  it('keeps an older copy that knows more of anything', async () => {
    const day = new Date(2026, 0, 5);
    const full = {
      solves: [{ id: 'a' }], attempts: [{ id: 'b' }], crosses: [{ id: 'c' }], guided: [{ id: 'd' }], tactics: [{ id: 'e' }], games: [{ id: 'f' }],
      cards: [{ caseId: 'pll-h', reviews: 4 }], choices: [{ caseId: 'pll-h', own: ['M2 U M2 U2 M2 U M2'] }],
    };
    const less: object[] = [
      ...Object.keys(full).map((table) => ({ ...full, [table]: [] })),
      { ...full, cards: [{ caseId: 'pll-h', reviews: 3 }] },
      { ...full, choices: [{ caseId: 'pll-h', own: [] }] },
    ];
    for (const [i, content] of less.entries()) {
      await storeBackup(folder, `p${i}`, JSON.stringify(full), 3, day);
      await storeBackup(folder, `p${i}`, JSON.stringify(content), 3, day);
      expect((await readdir(join(folder, `p${i}`))).length, JSON.stringify(content)).toBe(2);
    }
    // More reviews of a card take nothing away.
    await storeBackup(folder, 'more', JSON.stringify(full), 3, day);
    await storeBackup(folder, 'more', JSON.stringify({ ...full, cards: [{ caseId: 'pll-h', reviews: 5 }] }), 3, day);
    expect(await readdir(join(folder, 'more'))).toHaveLength(1);
  });

  it('survives two copies at the same time', async () => {
    const [large, small] = [contentOf(['a'], 400_000), contentOf(['a'])];
    for (let i = 0; i < 20; i++) {
      const [file] = await Promise.all([storeBackup(folder, 'p', large), storeBackup(folder, 'p', small)]);
      expect(await readFile(file, 'utf8')).toBe(small);
    }
  });

  it('writes one file per day and keeps the newest', async () => {
    const profile = 'p';
    for (let day = 1; day <= 5; day++) await storeBackup(folder, profile, `day ${day}`, 3, new Date(2026, 0, day));
    await storeBackup(folder, profile, 'day 5, later', 3, new Date(2026, 0, 5, 20));
    await writeFile(join(folder, profile, 'notes.txt'), 'mine');
    const file = await storeBackup(folder, profile, 'day 6', 3, new Date(2026, 0, 6));
    expect((await readdir(join(folder, profile))).sort()).toEqual([
      '2026-01-04.json', '2026-01-05.json', '2026-01-06.json', 'notes.txt',
    ]);
    expect(await readFile(join(folder, profile, '2026-01-05.json'), 'utf8')).toBe('day 5, later');
    expect(await readFile(file, 'utf8')).toBe('day 6');
  });
});
