import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FACES, type Face } from '../src/cube/geometry';
import { applyTurn, SOLVED, type Turn } from '../src/cube/model';
import type { RushSet } from '../src/data/records';
import { BONUS, LENGTH, OVERTIME, ROW } from '../src/game/rush';
import type { Scenery } from '../src/ui/scenery';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true }));
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const COUNTDOWN = 2150;
/** A cube that was solved needs this long until the next case is there. */
const SWAP = 200;

/** Case Rush on its page, with somebody who plays it. */
async function open(name: string, { set = 'two', basicGrip = true }: { set?: RushSet; basicGrip?: boolean } = {}) {
  const app = await openTraining(`rush-${name}`);
  app.store.changeSettings({ rush: set, basicGrip });
  await app.cube.connect();
  const rush = await import('../src/ui/rush');
  const route = await import('../src/ui/route');
  const windows = await import('../src/ui/windows');
  const { drill } = rush;
  const run = () => rush.rushRun.value!;
  const round = () => run().round;
  const turn = (face: Face, amount: 1 | 3 = 1) => {
    const side = FACES.find((one) => drill.seen({ face: one, amount: 1 }).face === face)!;
    app.turn([{ face: side, amount }], 0);
  };
  const sign = async (face: Face, count: number, calm = 350) => {
    for (let i = 0; i < count; i++) {
      turn(face);
      await wait(110);
    }
    await wait(calm);
  };
  const play = async (turns: Turn[], ms = 60) => {
    for (const one of turns) {
      app.turn([one], 0);
      await wait(ms);
    }
  };
  const solution = () => drill.inHand(drill.guide!.remaining);
  const solve = async (ms?: number) => {
    await play(solution(), ms);
    await wait(SWAP);
  };
  const start = async () => {
    await sign('U', 2);
    await wait(COUNTDOWN);
  };
  rush.startRush();
  const show = () => {
    const stop = app.cube.receiveTurns(rush.rushReceiver);
    return () => (stop(), rush.leaveRush());
  };
  return { app, rush, route, windows, drill, run, round, turn, sign, play, solution, solve, start, leave: show(), show };
}

describe('Case Rush on the page', () => {
  it('counts down, and then one case follows the other', async () => {
    const { app, rush, run, round, sign, solve, solution, drill } = await open('basic');
    await sign('U', 1);
    expect(run().countdown).toBeNull();
    await sign('U', 2);
    expect(run().countdown).toBe(3);
    // Turns during the countdown mean nothing.
    await sign('R', 4, 0);
    expect(run().countdown).not.toBeNull();
    await wait(COUNTDOWN);
    expect(run().countdown).toBeNull();
    expect(round()).toMatchObject({ phase: 'play', number: 1 });
    for (let i = 1; i <= ROW + 1; i++) {
      await wait(1000);
      expect(drill.phase).toBe('case');
      await solve();
      expect(round()).toMatchObject({ score: i, streak: i, mistakes: 0, number: i + 1 });
    }
    expect(solution().length).toBeGreaterThan(0);
    await wait(LENGTH + BONUS);
    expect(run().result).toMatchObject({ score: ROW + 1, streak: ROW + 1, mistakes: 0, time: LENGTH + BONUS, turns: {} });
    expect(run().result!.rush).toMatchObject({ set: 'two', missed: [] });
    const { tries } = run().result!.rush!;
    expect(tries!.map(({ outcome }) => outcome)).toEqual([...Array.from({ length: ROW + 1 }, () => 'solved'), 'open']);
    for (const { recognition, execution, lost, turns } of tries!.slice(0, -1)) {
      // The robot looks at every case for a second. The first one was there a little earlier.
      expect(recognition).toBeGreaterThan(950);
      expect(recognition).toBeLessThan(1700);
      expect(execution).toBeLessThan(turns * 100);
      expect([lost, turns > 0]).toEqual([0, true]);
    }
    expect(app.store.games.value).toEqual([run().result]);
    expect(app.store.attempts.value).toEqual([]);
    const { Database } = await import('../src/data/db');
    expect(await (await Database.open('rush-basic')).all('games')).toEqual(app.store.games.value);
    // Cases that were never solved keep coming up.
    expect(rush.rushCases.value.chosen).toHaveLength(16);
  });

  it('never loses a case, whatever somebody does after the last turn', async () => {
    for (const set of ['two', 'full'] as const) {
      const { round, start, play, solution, run, turn, drill } = await open(`tail-${set}`, { set });
      await start();
      let solved = 0;
      for (let i = 0; i < 160; i++) {
        if (round().phase === 'over') {
          await wait(2500);
          await start();
          solved = 0;
        }
        const { number } = round();
        // Slow and quick ones, with and without lining up the top right away.
        await play(solution(), [25, 60, 140][i % 3]);
        solved++;
        if (round().phase === 'over') continue;
        expect(round(), `${i}`).toMatchObject({ score: solved, mistakes: 0, number: number + 1 });
        const { up } = drill.hold;
        const last = [1, 2, 3].find((amount) => applyTurn(drill.facelets, { face: up, amount } as Turn) === SOLVED);
        if (i % 2 && last) {
          await wait([20, 120, 250][i % 3]);
          // Forwards, or backwards for a single turn.
          if (last === 3) turn('U', 3);
          else for (let n = 0; n < last; n++) turn('U');
        }
        await wait(SWAP);
        expect(drill.started, `${i}: ${run().note}`).toBe(false);
        await wait(300);
        expect(drill.started).toBe(false);
      }
    }
  }, 60_000);

  it('notices the right algorithm from the wrong side, and any other mistake', async () => {
    const { round, run, start, play, solution, turn, drill, solve } = await open('wrong', { set: 'two-pll' });
    await start();
    let angles = 0;
    for (let i = 0; i < 12; i++) {
      const { number, mistakes } = round();
      const { id } = round().current!;
      turn('U');
      await wait(100);
      const algorithm = drill.guide!.steps.map(({ text }) => text).join(' ');
      expect(algorithm).not.toBe('');
      const way = solution().filter(({ face }, n) => n > 0 || face !== drill.hold.up);
      await play(way);
      if (round().number !== number) {
        await wait(SWAP + 300);
        continue; // that was the right side
      }
      await wait(2000);
      expect(round(), id).toMatchObject({ number, mistakes: mistakes + 1, streak: 0 });
      if (run().note.startsWith('Right algorithm')) angles++;
      expect(drill.started).toBe(false);
      await solve();
      expect(round()).toMatchObject({ number: number + 1, mistakes: mistakes + 1, streak: 1 });
      expect(run().note).toBe('');
      if (round().left(performance.now()) < 15_000) break;
    }
    expect(angles).toBeGreaterThan(0);
  });

  it('is controlled with the cube', async () => {
    const { app, rush, round, run, start, sign, solve, solution, play, drill, route } = await open('signs');
    await start();
    await solve();
    const first = round().current!.id;
    await sign('L', 4);
    expect(drill.revealed).toBe(true);
    await solve();
    expect(round()).toMatchObject({ score: 1, streak: 0, missed: [first], number: 3 });
    const second = round().current!.id;
    await sign('R', 4);
    expect(round()).toMatchObject({ score: 1, missed: [first, second], number: 4 });
    // The hand goes on after the command.
    const third = round().current!.id;
    await play(solution().slice(0, 3));
    await sign('D', 6);
    expect(round().current!.id).toBe(third);
    expect(round()).toMatchObject({ mistakes: 1, number: 4 });
    await solve();
    expect(round()).toMatchObject({ score: 2, number: 5 });
    await wait(LENGTH);
    expect(run().result).toMatchObject({ score: 2, mistakes: 1 });
    await wait(1500);
    await sign('U', 2);
    expect(run().countdown).not.toBeNull();
    await wait(COUNTDOWN);
    expect(round()).toMatchObject({ phase: 'play', score: 0 });
    expect(run().best).toBe(2);
    await wait(LENGTH + 100);
    // Nothing solved, nothing to save.
    expect(run().result).toBeNull();
    expect(app.store.games.value).toHaveLength(1);
    await wait(1500);
    await sign('B', 4);
    expect(rush.rushRun.value).toBeNull();
    expect(route.page.value).toBe('games/case-rush');
  });

  it('opens the details of a round with the cube, and closes them again', async () => {
    const { rush, run, round, start, solve, sign, windows } = await open('details');
    const play = async () => {
      await start();
      await solve();
      await wait(LENGTH + 1600);
    };
    await play();
    const { id } = run().result!;
    await sign('F', 2);
    expect(windows.shownRound.value).toBe(id);
    await sign('F', 2);
    expect(windows.shownRound.value).toBe('');
    await sign('F', 2);
    await sign('B', 4);
    expect(windows.shownRound.value).toBe('');
    expect(run().result!.id).toBe(id);
    await sign('F', 2);
    await sign('U', 2);
    expect(windows.shownRound.value).toBe('');
    expect(run().countdown).not.toBeNull();
    await wait(COUNTDOWN);
    // During a round, the front means nothing but a turn.
    await sign('F', 2);
    expect(windows.shownRound.value).toBe('');
    expect(round().phase).toBe('play');
    await wait(LENGTH + OVERTIME + 1600);
    // Without a solved case there is nothing to show.
    expect([round().phase, run().result]).toEqual(['over', null]);
    await sign('F', 2);
    expect(windows.shownRound.value).toBe('');
    await play();
    await sign('F', 2);
    expect(windows.shownRound.value).toBe(run().result!.id);
    // The first one only closes the window, and the second one ends the game.
    await sign('B', 4);
    expect([windows.shownRound.value, !!rush.rushRun.value]).toEqual(['', true]);
    await sign('B', 4);
    expect(rush.rushRun.value).toBeNull();
  });

  it('closes the window in front first, and none covers the next round', async () => {
    const { run, start, solve, sign, windows } = await open('windows');
    await start();
    await solve();
    await wait(LENGTH + 1600);
    const { id, rush: result } = run().result!;
    const [caseId] = Object.keys(result!.cases);
    for (const [face, count] of [['F', 2], ['B', 4]] as const) {
      windows.shownRound.value = id;
      windows.showCase(caseId);
      await sign(face, count);
      expect([windows.shownCase.value, windows.shownRound.value], face).toEqual(['', id]);
    }
    windows.showCase(caseId);
    windows.settingsOpen.value = true;
    await sign('U', 2);
    expect(run().countdown).not.toBeNull();
    expect([windows.shownCase.value, windows.shownRound.value, windows.settingsOpen.value]).toEqual(['', '', false]);
  });

  it('makes room for a training that starts from one of its windows', async () => {
    const { app, run, start, solve, windows } = await open('train');
    await start();
    await solve();
    await wait(LENGTH + 1600);
    windows.shownRound.value = run().result!.id;
    const [caseId] = Object.keys(run().result!.rush!.cases);
    windows.showCase(caseId);
    app.training.trainCases([caseId]);
    expect([windows.shownCase.value, windows.shownRound.value]).toEqual(['', '']);
  });

  it('follows another colour of the cross before a round, but not during one', async () => {
    const { app, round, start, solve, drill } = await open('cross');
    app.store.changeSettings({ cross: 'D' });
    expect(drill.hold.up).toBe('U');
    await start();
    expect(drill.hold.up).toBe('U');
    await solve();
    expect(round().score).toBe(1);
  });

  it("doesn't take turns at the end for a command", async () => {
    const { run, round, start, solve, turn, drill } = await open('end');
    await start();
    await solve();
    for (const face of ['U', 'B', 'F'] as const) {
      await wait(Math.max(0, round().left(performance.now()) - 250));
      for (let i = 0; i < 4; i++) {
        turn(face);
        await wait(130);
      }
      while (round().phase !== 'over') await wait(500);
      for (let i = 0; i < 9; i++) {
        turn(face);
        await wait(150);
      }
      await wait(300);
      expect(run().countdown).toBeNull();
      expect(round().phase).toBe('over');
      expect(drill.phase).toBe('idle');
      await wait(1500);
      await start();
      await solve();
    }
  });

  it('lets the last case be finished', async () => {
    const { run, round, start, play, solution, solve } = await open('last');
    await start();
    await solve();
    await wait(round().left(performance.now()) - 200);
    const way = solution();
    await play(way.slice(0, -1), 300 / way.length);
    await wait(1000);
    expect(round().phase).toBe('play');
    await play(way.slice(-1));
    expect(round()).toMatchObject({ phase: 'over', score: 2 });
    expect(run().result).toMatchObject({ score: 2 });
  });

  it('shows what happens in the tunnel', async () => {
    const { rush, start, solve, sign } = await open('tunnel');
    const seen: string[] = [];
    const scenery: Scenery = {
      phase: 'ready',
      heat: 0,
      points: 0,
      isOff: false,
      isAway: false,
      hit: () => seen.push('hit'),
      full: () => seen.push('full'),
      miss: () => seen.push('miss'),
      arrive: () => seen.push('arrive'),
    };
    (await import('../src/ui/scenery')).playIn(scenery);
    await sign('U', 2);
    expect(scenery).toMatchObject({ phase: 'play', isAway: true });
    await wait(COUNTDOWN);
    expect(scenery).toMatchObject({ phase: 'play', isAway: false, points: 0 });
    expect(seen).toEqual(['arrive']);
    await solve();
    expect(seen.filter((what) => what !== 'hit')).toEqual(['arrive', 'full', 'arrive']);
    expect(seen).toContain('hit');
    expect(scenery.points).toBe(rush.POINTS);
    await sign('L', 4);
    expect(scenery.isOff).toBe(true);
    void start;
  });

  it('asks only for known cases if the user wants that', async () => {
    const { app, rush, round, start, solve } = await open('known');
    const { casesOf } = await import('../src/game/cases');
    const known = casesOf('two').slice(0, 5);
    for (const { id } of known) {
      await app.store.addAttempt({ id: crypto.randomUUID(), date: '2026-01-02T10:00:00.000Z', caseId: id, mode: 'train', outcome: 'solved', recognition: 500, execution: 1500, turns: 8 });
    }
    expect(rush.rushCases.value).toMatchObject({ canChoose: true, known });
    expect(rush.rushCases.value.chosen).toHaveLength(16);
    app.store.changeSettings({ rushKnown: true });
    expect(rush.rushCases.value.chosen).toEqual(known);
    rush.startRush();
    await start();
    for (let i = 0; i < 12; i++) {
      expect(known).toContain(round().current);
      await solve();
    }
  });

  it("doesn't save a round that was left, disconnected or handed over", async () => {
    const { app, rush, round, run, start, solve, leave, show } = await open('gone');
    await start();
    await solve();
    app.store.enterGuest('Kim');
    await wait(10);
    expect(round()).toMatchObject({ phase: 'ready', score: 0 });
    await start();
    await solve();
    await app.store.leaveGuest();
    await wait(10);
    expect(round().phase).toBe('ready');

    await start();
    await solve();
    await app.cube.cube.value!.disconnect();
    expect(round().phase).toBe('ready');
    expect(app.cube.notice.value).toContain('in the middle of your round');
    await app.cube.connect();
    await wait(400);
    await start();
    await solve();
    expect(round().score).toBe(1);
    leave();
    expect(rush.rushRun.value).toBeNull();
    await wait(LENGTH + 5000);
    expect(app.store.games.value).toEqual([]);

    // In the middle of the countdown
    rush.startRush();
    show();
    await wait(400);
    rush.go();
    await wait(900);
    await app.cube.cube.value!.disconnect();
    await wait(COUNTDOWN);
    expect(run()).toMatchObject({ countdown: null });
    expect(round().phase).toBe('ready');
    app.cross.startCross();
    expect(rush.rushRun.value).toBeNull();
  });

  it('works without the basic grip as well', async () => {
    const { round, start, solve } = await open('grip', { basicGrip: false });
    await start();
    for (let i = 1; i <= 25 && round().phase === 'play'; i++) {
      await wait(150);
      await solve();
      expect(round()).toMatchObject({ score: i, mistakes: 0 });
    }
  });
});
