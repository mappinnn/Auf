import { describe, expect, it, vi } from 'vitest';
import { isGood, LEVELS, passedLevels, recentTries } from '../src/cross/levels';
import { OPPOSITE } from '../src/cube/geometry';
import { ALL_TURNS, crossLength, crossRoute, isSameCross } from '../src/cross/table';
import { applyTurn, applyTurns, invert, parseTurns, SOLVED, type Turn } from '../src/cube/model';
import type { CrossTry } from '../src/data/records';
import { CrossTrainer } from '../src/cross/trainer';
import { randomScramble } from '../src/scramble/solver';
import { readRecording } from '../src/timer/recording';
import { asSeenBy } from '../src/train/setup';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

type App = Awaited<ReturnType<typeof openTraining>>;

async function openCross(name: string, storage?: Map<string, string>): Promise<App> {
  const app = await openTraining(name, storage);
  await app.cube.connect();
  app.cross.startCross();
  app.showCross();
  return app;
}
const setUp = (app: App) => app.turn(app.cross.crossTrainer.tracker!.remaining);
/** Quarter turns of a layer as the user sees it. */
const sign = (app: App, face: Turn['face'], count: number) => {
  const { hold } = app.cross.crossTrainer;
  const real = (['U', 'R', 'F', 'D', 'L', 'B'] as const).find((side) => asSeenBy(hold, { face: side, amount: 1 }).face === face)!;
  app.turn(Array.from({ length: count }, () => ({ face: real, amount: 1 })));
};
const askNext = async (app: App, face: Turn['face'] = 'U') => {
  await sleep(450);
  sign(app, face, 2);
  await sleep(350);
};

const attempt = (change: Partial<CrossTry> = {}): CrossTry => ({
  id: crypto.randomUUID(), date: '2026-12-22T10:00:00.000Z', session: 's', cross: 'U', level: 0, best: 3, turns: 3, time: 2000, outcome: 'solved', ...change,
});

describe('levels of the cross', () => {
  it('counts tries that are close to the shortest way', () => {
    expect(isGood(attempt({ turns: 4 }))).toBe(true);
    expect(isGood(attempt({ turns: 5 }))).toBe(false);
    expect(isGood(attempt({ outcome: 'helped' }))).toBe(false);
    expect(LEVELS.every(({ lengths }) => Math.abs(lengths.reduce((sum, [, share]) => sum + share, 0) - 1) < 1e-9)).toBe(true);
  });

  it('is passed with four good ones of five, and repeats don\'t count', () => {
    const good = attempt();
    const bad = attempt({ turns: 12 });
    expect(passedLevels([good, good, good])).toBe(0);
    expect(passedLevels([good, bad, good, good, good])).toBe(1);
    expect(passedLevels([good, bad, good, bad, good, good])).toBe(0);
    expect(passedLevels([good, good, good, attempt({ isRepeat: true })])).toBe(0);
    expect(recentTries([good, good, good], 0, '2026-12-23')).toHaveLength(0);
  });
});

describe('the way to a certain cross', () => {
  it('leads there from anywhere, and never just back', () => {
    for (let i = 0; i < 12; i++) {
      const target = randomScramble().target;
      const from = i % 3 ? randomScramble().target : applyTurns(target, invert([{ face: 'R', amount: 1 }]));
      const route = crossRoute(from, target, 'U');
      expect(isSameCross(applyTurns(from, route), target, 'U')).toBe(true);
      expect(route.length).toBeLessThan(13);
    }
    expect(crossRoute(SOLVED, SOLVED, 'U')).toEqual([]);
  });
});

describe('the cross trainer', () => {
  it('leads to a cross, waits without a clock and measures the solution', async () => {
    const app = await openCross('cross-basic');
    const { crossTrainer: trainer } = app.cross;
    expect(trainer.phase).toBe('setup');
    setUp(app);
    expect(trainer.phase).toBe('plan');
    expect(crossLength(trainer.start, 'U')).toBe(trainer.best.length);
    expect(trainer.best.length).toBeGreaterThanOrEqual(2);
    expect(trainer.best.length).toBeLessThanOrEqual(3);
    expect(trainer.elapsed).toBe(0);
    app.turn(trainer.best, 200);
    expect(trainer.phase).toBe('done');
    const [stored] = app.store.crosses.value;
    expect(stored).toMatchObject({ outcome: 'solved', level: 0, turns: trainer.best.length, best: trainer.best.length });
    expect(stored.time).toBeGreaterThanOrEqual(200);
    const { start, turns, gaps } = stored.recording!;
    expect(start).toBe(trainer.start);
    expect(gaps.reduce((sum, gap) => sum + gap)).toBe(stored.time);
    expect(crossLength(readRecording({ start, turns, gaps }).reduce((position, { turn }) => applyTurn(position, turn), start), 'U')).toBe(0);
    expect(stored.earlier).toBeUndefined();
  });

  it('counts a wrong way and the way back', async () => {
    const app = await openCross('cross-back');
    const { crossTrainer: trainer } = app.cross;
    setUp(app);
    const { best, start } = trainer;
    // Three turns on layers that the shortest way doesn't begin with, and that don't solve the cross by chance.
    const away = ["L U B B' U' L'", "F U R R' U' F'", "R D F F' D' R'", "B L U U' L' B'"].map(parseTurns).find((turns) =>
      ![turns[0].face, OPPOSITE[turns[0].face]].includes(best[0].face) && turns.every((_, i) => crossLength(applyTurns(start, turns.slice(0, i + 1)), 'U') > 0))!;
    app.turn([...away, ...best], 200);
    expect(trainer.phase).toBe('done');
    expect(app.store.crosses.value).toMatchObject([{ outcome: 'solved', turns: best.length + 6, best: best.length }]);
    expect(app.cross.isLastGood.value).toBe(false);
    expect(app.cross.shortestWay()).toEqual({ turns: best, isOwn: false });
  });

  it('goes on only when asked to, repeats the same cross and ends', async () => {
    const app = await openCross('cross-signs');
    const { crossTrainer: trainer } = app.cross;
    setUp(app);
    const { start } = trainer;
    app.turn(trainer.best);
    await sleep(500);
    expect(trainer.phase).toBe('done');
    await askNext(app, 'D');
    expect(trainer.phase).toBe('setup');
    setUp(app);
    expect(isSameCross(trainer.start, start, 'U')).toBe(true);
    app.turn(trainer.best);
    expect(app.store.crosses.value.map(({ isRepeat }) => !!isRepeat)).toEqual([false, true]);
    await askNext(app);
    expect(app.cross.crossRun.value).toMatchObject({ isRepeat: false, isDone: false });
    setUp(app);
    app.turn(trainer.best);
    await sleep(450);
    sign(app, 'B', 4);
    await sleep(350);
    expect(app.cross.crossRun.value).toBeNull();
    expect(app.cross.endedCross.value!.tries).toHaveLength(3);
  });

  it('shows the way, starts over and skips with the cube alone', async () => {
    const app = await openCross('cross-help');
    const { crossTrainer: trainer } = app.cross;
    // On the first level, the commands could solve the cross by chance.
    app.cross.setLevel(1);
    setUp(app);
    const { start } = trainer;
    sign(app, 'L', 4);
    expect(trainer).toMatchObject({ revealed: true, phase: 'plan' });
    expect(trainer.tracker!.turns).toHaveLength(trainer.best.length);
    sign(app, 'R', 1);
    if (trainer.phase === 'solve') sign(app, 'D', 4);
    expect(trainer.phase === 'setup' || trainer.phase === 'plan').toBe(true);
    if (trainer.phase === 'setup') setUp(app);
    expect(isSameCross(trainer.start, start, 'U')).toBe(true);
    expect(app.cross.crossRun.value!.isRepeat).toBe(true);
    sign(app, 'U', 1);
    sign(app, 'R', 4);
    expect(trainer.phase).toBe('setup');
    expect(app.cross.crossRun.value!.isRepeat).toBe(false);
    expect(app.store.crosses.value).toHaveLength(0);
  });

  it('notes help, and turns that ask for it don\'t count', async () => {
    const app = await openCross('cross-helped');
    const { crossTrainer: trainer } = app.cross;
    setUp(app);
    sign(app, 'L', 4);
    app.turn(trainer.tracker!.remaining);
    expect(app.store.crosses.value[0]).toMatchObject({ outcome: 'helped', turns: trainer.best.length });
  });

  it('counts the cross after one that was shown', async () => {
    const app = await openCross('cross-after-help');
    const { crossTrainer: trainer } = app.cross;
    setUp(app);
    sign(app, 'L', 4);
    app.turn(trainer.tracker!.remaining);
    app.cross.next();
    expect(app.cross.crossRun.value!.isRepeat).toBe(false);
    setUp(app);
    app.turn(trainer.best);
    expect(app.store.crosses.value.map(({ outcome, isRepeat }) => [outcome, !!isRepeat])).toEqual([['helped', false], ['solved', false]]);
    // Not even when the page was left in between.
    app.cross.next();
    app.cross.leaveCross();
    expect(app.cross.crossRun.value!.isRepeat).toBe(false);
  });

  it('counts a cross as repeated when it was tried before and set up again', async () => {
    const app = await openCross('cross-second-try');
    const { crossTrainer: trainer } = app.cross;
    setUp(app);
    sign(app, 'R', 1);
    expect(trainer.phase).toBe('solve');
    app.cross.startOver();
    expect(app.cross.crossRun.value!.isRepeat).toBe(true);
    if (trainer.phase === 'setup') setUp(app);
    app.turn(trainer.best);
    expect(app.store.crosses.value).toMatchObject([{ outcome: 'solved', isRepeat: true }]);
    expect(app.store.crosses.value[0].earlier!.map(({ turns }) => turns.length)).toEqual([1]);
    // Nothing was tried yet when only the setup begins anew.
    app.cross.next();
    app.turn(trainer.tracker!.remaining.slice(0, 2));
    app.cross.startOver();
    expect(app.cross.crossRun.value!.isRepeat).toBe(false);
  });

  it('keeps the first way when the page appears', async () => {
    const app = await openTraining('cross-first-way');
    await app.cube.connect();
    app.cross.startCross();
    expect(app.cross.crossTrainer.phase).toBe('idle');
    app.showCross();
    expect(app.cross.crossTrainer.phase).not.toBe('idle');
  });

  it('stays with its colour and level when another tab changes them', async () => {
    const app = await openCross('cross-other-tab');
    const { crossTrainer: trainer } = app.cross;
    setUp(app);
    app.store.changeSettings({ cross: 'F', crossLevel: 3 });
    app.turn(trainer.best);
    expect(app.store.crosses.value).toMatchObject([{ cross: 'U', level: 0, outcome: 'solved' }]);
    // The next one takes the new ones.
    app.cross.next();
    setUp(app);
    app.turn(trainer.best);
    expect(app.store.crosses.value[1]).toMatchObject({ cross: 'F', level: 3, outcome: 'solved' });
  });

  it('gets harder after enough good tries, with the next cross', async () => {
    const app = await openCross('cross-levels');
    const { crossTrainer: trainer } = app.cross;
    for (let i = 0; i < 4; i++) {
      expect(app.store.settings.value.crossLevel).toBe(0);
      setUp(app);
      app.turn(trainer.best);
      if (i < 3) app.cross.next();
    }
    expect(app.cross.isLevelDone.value).toBe(true);
    expect(app.store.settings.value.crossLevel).toBe(0);
    app.cross.next();
    expect(app.store.settings.value.crossLevel).toBe(1);
    expect(app.cross.isLevelDone.value).toBe(false);
    setUp(app);
    expect(trainer.best).toHaveLength(4);
    // Back at an easier level, a single try doesn't pass it again.
    app.cross.setLevel(0);
    setUp(app);
    app.turn(trainer.best);
    expect(app.cross.isLevelDone.value).toBe(false);
  });

  it('goes on after the page was loaded again and never runs next to another training', async () => {
    const storage = new Map<string, string>();
    const app = await openCross('cross-reload', storage);
    setUp(app);
    app.turn(app.cross.crossTrainer.best);
    app.cross.next();
    const { start } = app.cross.crossRun.value!;
    await sleep(30);
    app.leavePage();
    const again = await openTraining('cross-reload', storage);
    again.cross.resumeCross();
    expect(again.store.crosses.value).toHaveLength(1);
    expect(again.cross.crossRun.value).toMatchObject({ start, isDone: false });
    expect(again.cross.crossRun.value!.tries).toHaveLength(1);
    await again.cube.connect();
    again.showCross();
    if (again.cross.crossTrainer.phase === 'setup') setUp(again);
    expect(isSameCross(again.cross.crossTrainer.start, start!, 'U')).toBe(true);
    again.training.trainCases(['oll2-sune']);
    expect(again.cross.crossRun.value).toBeNull();
    again.cross.startCross();
    expect(again.training.runs.value.train).toBeNull();
  });

  it('keeps demo results apart', async () => {
    const app = await openCross('cross-demo');
    setUp(app);
    app.turn(app.cross.crossTrainer.best);
    app.store.enterDemo();
    expect(app.store.crosses.value).toHaveLength(0);
    expect(app.cross.crossRun.value!.tries).toHaveLength(0);
    app.store.leaveDemo();
    expect(app.store.crosses.value).toHaveLength(1);
    expect(app.cross.crossRun.value!.tries).toHaveLength(1);
  });
});

describe('a full turn', () => {
  it('asks for help even if it begins by undoing the first turn', () => {
    // White cross at the bottom, so the raw layers U and L are the bottom and the right side.
    const trainer = new CrossTrainer({ up: 'D', front: 'F' }, () => {});
    const left = ALL_TURNS.find((turn) => turn.amount === 1 && trainer.seen(turn) === 'L')!;
    const start = applyTurns(SOLVED, [{ face: 'F', amount: 1 }, { face: 'B', amount: 1 }, { face: 'U', amount: 1 }, { face: 'F', amount: 1 }]);
    for (const amount of [1, 3] as const) {
      trainer.begin(start, { up: 'D', front: 'F' }, []);
      trainer.turn({ ...left, amount }, null, 0);
      for (let i = 0; i < 4; i++) trainer.turn(left, null, i + 1);
      expect(trainer.revealed).toBe(true);
    }
  });

  it('is never put together from the end of one cross and the way to the next', () => {
    const hold = { up: 'D', front: 'F' } as const;
    const trainer = new CrossTrainer(hold, () => {});
    const right = ALL_TURNS.find((turn) => turn.amount === 2 && trainer.seen(turn) === 'R')!;
    trainer.begin(applyTurns(SOLVED, [right]), hold, []);
    trainer.turn(right, 0, 0);
    expect(trainer.phase).toBe('done');
    trainer.begin(SOLVED, hold, [right, { face: 'F', amount: 1 }]);
    trainer.turn(right, 0, 0);
    expect(trainer).toMatchObject({ phase: 'setup', wish: null });
  });
});

describe('the cross with closed eyes', () => {
  it('has its own levels, and only counts whether it was solved', () => {
    const blind = attempt({ isBlind: true, turns: 14 });
    expect(isGood(blind)).toBe(true);
    expect(isGood(attempt({ isBlind: true, outcome: 'missed' }))).toBe(false);
    const list = [blind, blind, blind, blind];
    expect(passedLevels(list)).toBe(0);
    expect(passedLevels(list, true)).toBe(1);
    expect(recentTries([attempt(), blind], 0, '')).toHaveLength(1);
    expect(recentTries([attempt(), blind], 0, '', true)).toEqual([blind]);
  });

  async function openBlind(name: string) {
    const app = await openCross(name);
    app.cross.endCross();
    app.cross.startCross('closed');
    setUp(app);
    return app;
  }

  it('notes a solved cross, and a missed one when the eyes open', async () => {
    const app = await openBlind('cross-blind');
    const { crossTrainer: trainer } = app.cross;
    expect(trainer).toMatchObject({ phase: 'plan', isBlind: true, isInTheDark: false });
    app.turn(trainer.best.slice(0, 1));
    expect(trainer.isInTheDark).toBe(true);
    app.turn(trainer.best.slice(1));
    expect(app.store.crosses.value.at(-1)).toMatchObject({ outcome: 'solved', isBlind: true });

    await askNext(app);
    setUp(app);
    app.turn(trainer.best.slice(0, 1));
    app.cross.openEyes();
    expect(app.store.crosses.value.at(-1)).toMatchObject({ outcome: 'missed', isBlind: true });
    expect(trainer.missing.turns).toBeGreaterThan(0);
    expect(app.cross.crossRun.value!.isDone).toBe(true);
    expect(app.cross.levelTries.value).toHaveLength(2);
    app.store.changeSettings({ crossEyes: 'open' });
    expect(app.cross.levelTries.value).toHaveLength(0);
  });

  it('opens the eyes with a full turn, but shows the way while still planning', async () => {
    const app = await openBlind('cross-lost');
    const { crossTrainer: trainer } = app.cross;
    sign(app, 'L', 4);
    expect(trainer).toMatchObject({ revealed: true, phase: 'plan' });
    app.turn(trainer.best);
    expect(app.store.crosses.value.at(-1)).toMatchObject({ outcome: 'helped' });

    await askNext(app);
    setUp(app);
    const layers = ALL_TURNS.filter(({ amount }) => amount === 1);
    const seenLeft = (turn: Turn) => trainer.seen(turn) === 'L';
    // The first turn is of another layer, and no part of the full turn solves the cross by chance.
    const first = layers.find((turn) => {
      const after = applyTurn(trainer.facelets, turn);
      return !seenLeft(turn) && [0, 1, 2, 3].every((count) => crossLength(applyTurns(after, Array(count).fill(layers.find(seenLeft))), trainer.cross) > 0);
    })!;
    app.turn([first]);
    sign(app, 'L', 4);
    expect(app.store.crosses.value.at(-1)).toMatchObject({ outcome: 'missed', turns: 1 });
  });
});
