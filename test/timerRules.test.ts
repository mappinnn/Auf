import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTurns, invert, parseTurns, SOLVED, type Turn } from '../src/cube/model';
import { findRoute } from '../src/scramble/solver';
import type { Solve } from '../src/timer/stats';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const turns = parseTurns;

/** The timer with a cube, but without its page. */
async function open(name: string) {
  const app = await openTraining(`timer-${name}`);
  const timer = await import('../src/ui/timer');
  const { noteNow } = await import('../src/ui/parts');
  app.cube.receiveTurns(timer.receiver);
  await app.cube.connect();
  const { session } = timer;
  const phase = async (wanted: typeof session.phase) => vi.waitFor(() => expect(session.phase).toBe(wanted), 8000);
  /** Follows the scramble that the page shows, and returns its turns. */
  const scramble = async (): Promise<Turn[]> => {
    await phase('scrambling');
    const { remaining } = session.tracker!;
    app.turn(remaining);
    expect(session.phase).toBe('ready');
    return remaining;
  };
  /** A whole solve that takes so many milliseconds a turn. */
  const solve = async (pace: number) => {
    const done = await scramble();
    await wait(100 * done.length * 2 + 1500);
    app.turn(invert(done), pace);
    return app.store.solves.value.at(-1)!;
  };
  return { app, timer, session, noteNow, phase, scramble, solve };
}

/** Adds solves with these times and tells which records they were. */
async function openRecords(name: string) {
  const { app, timer } = await open(name);
  const add = async (time: number) => {
    const solve = { id: crypto.randomUUID(), date: new Date().toISOString(), time, penalty: 'none', scramble: '', turns: 50 } as Solve;
    await app.store.addSolve(solve);
    timer.lastSolveId.value = solve.id;
    return timer.newRecords.value;
  };
  return { add };
}

describe('the rules of the timer', () => {
  it('saves a solve and shows the next scramble', async () => {
    const { app, timer, solve, phase } = await open('basic');
    const { id } = await solve(100);
    expect(timer.lastSolve.value).toMatchObject({ id, penalty: 'none' });
    expect(app.store.solves.value).toHaveLength(1);
    await phase('scrambling');
  });

  it('gives the first five solves as long as they need, and the sixth a penalty', async () => {
    const { app, session, scramble, timer } = await open('first');
    for (let i = 0; i < 6; i++) {
      const done = await scramble();
      expect([session.inspection, session.hasPenalties]).toEqual([true, i === 5]);
      await wait(100 * done.length * 2 + 40_000);
      app.turn(invert(done), 100);
      expect(app.store.solves.value.at(-1)!.penalty).toBe(i === 5 ? 'dnf' : 'none');
      expect(timer.judged.value).toBe(i === 5 ? 'dnf' : 'none');
    }
  });

  it('offers help to somebody who gives up, unless they know how to solve a cube', async () => {
    const { app, timer, session, scramble, phase, solve } = await open('stuck');
    const giveUp = async (after: number) => {
      const done = await scramble();
      await wait(100 * done.length * 2 + 1500);
      app.turn(invert(done).slice(0, 5));
      await wait(after);
      timer.discard.value();
      expect(timer.isStuck.value).toBe(session.phase !== 'solving' && (after > 60_000 || app.store.solves.value.length < 5));
      await phase('scrambling');
    };
    await giveUp(1000);
    // The next solve makes it forgotten.
    const done = await scramble();
    await wait(100 * done.length * 2 + 1500);
    app.turn(findRoute(session.facelets, SOLVED));
    expect([app.store.solves.value.length, timer.isStuck.value]).toEqual([1, false]);
    for (let i = 0; i < 4; i++) await solve(100);
    await giveUp(5000);
    await giveUp(70_000);
    timer.leaveTimer();
    expect(timer.isStuck.value).toBe(false);
  });

  it("doesn't take two turns for a solve when the cube was marked as solved during the inspection", async () => {
    const { app, session, scramble, phase } = await open('marked');
    await scramble();
    app.correct(SOLVED);
    await phase('scrambling');
    app.turn(turns("U U'"));
    expect(app.store.solves.value).toEqual([]);
    // The same scramble again, from the beginning.
    expect(session.tracker!.fix).toEqual([]);
  });

  it('goes to the same scramble when the cube corrects its position during the inspection', async () => {
    const { app, session, scramble, phase } = await open('corrected');
    const target = applyTurns(SOLVED, await scramble());
    app.correct(applyTurns(target, turns('R')));
    await phase('scrambling');
    app.turn(session.tracker!.remaining);
    expect([session.phase, session.facelets === target]).toEqual(['ready', true]);
  });

  it("doesn't count a solve when the app has lost track of the cube", async () => {
    const { app, session, noteNow, scramble, phase } = await open('track');
    await scramble();
    app.turn(turns('R U F'));
    // Somewhere else, it just goes on from there.
    app.correct(applyTurns(session.facelets, turns('R')));
    expect(session.phase).toBe('solving');
    app.correct(SOLVED);
    expect(session.phase).not.toBe('solving');
    expect(noteNow()?.text).toContain('lost track of your cube');
    await phase('scrambling');
    app.turn(turns("R R'"));
    expect(app.store.solves.value).toEqual([]);
  });

  it('begins anew after the timer was left', async () => {
    const { app, timer, session, noteNow, scramble, phase } = await open('left');
    const done = await scramble();
    app.turn(turns('R U F'));
    timer.leaveTimer();
    expect([session.phase, noteNow()?.text]).toEqual(['idle', "Your solve isn't saved, because you left the timer."]);
    app.turn([...invert(turns('R U F')), ...invert(done)]);
    expect(app.store.solves.value).toEqual([]);

    // The inspection doesn't go on for somebody who is somewhere else, either.
    await timer.newScramble();
    await phase('scrambling');
    await scramble();
    timer.leaveTimer();
    expect(session.phase).toBe('idle');
  });

  it('keeps the scramble when somebody only has a look at another page', async () => {
    const { app, timer, session, phase } = await open('look');
    await phase('scrambling');
    const { remaining } = session.tracker!;
    timer.leaveTimer();
    app.cube.receiveTurns(timer.receiver);
    await phase('scrambling');
    expect(session.tracker!.remaining).toEqual(remaining);
  });

  it('only takes a better time for a record', async () => {
    const { add } = await openRecords('records');
    expect(await add(20_000)).toEqual([]);
    expect(await add(20_000)).toEqual([]);
    expect(await add(20_001)).toEqual([]);
    expect(await add(19_999)).toEqual(['single']);
  });

  it('only takes a better average for a record', async () => {
    const { add } = await openRecords('averages');
    for (const time of [30_000, 30_000, 30_000, 30_000, 30_000]) expect(await add(time)).toEqual([]);
    expect(await add(30_000)).toEqual([]);
    expect(await add(25_000)).toEqual(['single']);
    expect(await add(25_000)).toEqual(['average of 5']);
  });

  it('ignores an old scramble that arrives late', async () => {
    const { timer, session, phase } = await open('late');
    await phase('scrambling');
    const answers: ((scramble: { turns: Turn[]; target: string }) => void)[] = [];
    vi.spyOn(timer.scrambler, 'next').mockImplementation(() => new Promise((resolve) => answers.push(resolve as never)));
    const [first, second] = [timer.newScramble(), timer.newScramble()];
    const [old, current] = ["R U R' U'", "F D F' D'"].map(turns);
    answers[1]({ turns: current, target: applyTurns(SOLVED, current) });
    await second;
    answers[0]({ turns: old, target: applyTurns(SOLVED, old) });
    await first;
    await wait(50);
    expect(session.tracker!.remaining).toEqual(current);
  });

  it('offers the scramble as it is when a repeated algorithm leads back to a solved cube', async () => {
    const { app, session, phase } = await open('again');
    await phase('scrambling');
    const { remaining } = session.tracker!;
    app.turn(Array(6).fill(turns("R U R' U'")).flat());
    await vi.waitFor(() => expect(session.tracker!.fix).toEqual([]));
    expect(session.tracker!.remaining).toEqual(remaining);
  });

  it('says that a solve is lost until the next one begins, even if the cube is back', async () => {
    const { app, session, scramble } = await open('lost');
    await scramble();
    app.turn(turns('R U F'));
    await app.cube.cube.value!.disconnect();
    const lost = "The cube disconnected during your solve, so it isn't saved.";
    expect([session.phase, app.cube.lost.value]).toEqual(['idle', lost]);
    expect(app.cube.notice.value).toContain(lost);
    await app.cube.connect();
    expect([app.cube.notice.value, app.cube.lost.value]).toEqual(['', lost]);
    await scramble();
    expect(app.cube.lost.value).toBe(lost);
    app.turn(turns('R'));
    expect(app.cube.lost.value).toBe('');
  });

  it('says nothing about a solve when the cube was only waiting', async () => {
    const { app, phase, scramble } = await open('waiting');
    await phase('scrambling');
    await app.cube.cube.value!.disconnect();
    expect(app.cube.lost.value).toBe('');
    await app.cube.connect();
    await scramble();
    await app.cube.cube.value!.disconnect();
    expect(app.cube.lost.value).toBe('');
  });
});
