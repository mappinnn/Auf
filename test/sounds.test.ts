import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Face } from '../src/cube/geometry';
import { SOLVED } from '../src/cube/model';
import { DEFAULT_SETTINGS, readSettings } from '../src/data/records';
import { EFFECT_NAMES, makeEffect, type Effect } from '../src/music/effects';
import { RATE } from '../src/music/sounds/basics';
import { findRoute } from '../src/scramble/solver';
import type { Solve } from '../src/timer/stats';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

describe('a short sound', () => {
  const sounds = EFFECT_NAMES.map((name) => [name, makeEffect(name)] as const);

  it.each(sounds)('%s starts at once, never clips and fades away', (_, sound) => {
    for (const side of sound) {
      expect(side.every((x) => Math.abs(x) <= 0.45)).toBe(true);
      expect(side.slice(0, RATE / 50).some((x) => Math.abs(x) > 0.04)).toBe(true);
      expect(side.slice(-RATE / 100).every((x) => Math.abs(x) < 0.002)).toBe(true);
      expect(side.length / RATE).toBeLessThan(4);
    }
  });

  it('is the same every time', () => {
    for (const [name, sound] of sounds) expect(makeEffect(name)).toEqual(sound);
  });
});

/** Speakers that only write down what they should play. */
function fakeSpeakers() {
  const heard: number[] = [];
  vi.stubGlobal('AudioBuffer', class {
    duration: number;
    constructor(readonly how: { length: number; sampleRate: number }) {
      this.duration = how.length / how.sampleRate;
    }
    copyToChannel() {}
  });
  vi.stubGlobal('AudioBufferSourceNode', class {
    constructor(_: unknown, private readonly how: { buffer: { how: { length: number } } }) {}
    connect(to: unknown) {
      return to;
    }
    start() {
      heard.push(this.how.buffer.how.length);
    }
  });
  vi.stubGlobal('GainNode', class {
    connect() {}
  });
  vi.stubGlobal('AudioContext', class {
    currentTime = 0;
    destination = {};
    async resume() {}
    async suspend() {}
  });
  const lengths = new Map(EFFECT_NAMES.map((name) => [makeEffect(name)[0].length, name]));
  return () => heard.splice(0).map((length) => lengths.get(length)!);
}

describe('sounds in the app', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true }));
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  async function open(name: string) {
    const heard = fakeSpeakers();
    const app = await openTraining(`sounds-${name}`);
    await app.cube.connect();
    app.store.changeSettings({ gameMusic: false, hopMusic: false });
    /** What was played since the last time. */
    const since = async (ms = 0): Promise<Effect[]> => {
      await wait(ms);
      return heard();
    };
    return { app, since };
  }

  it('can be turned off, and only the cross with closed eyes keeps them', async () => {
    expect(DEFAULT_SETTINGS.sounds).toBe(true);
    expect(readSettings({ gameSound: false }).sounds).toBe(true);
    expect(readSettings({ sounds: false })).toMatchObject({ sounds: false });
    const { app, since } = await open('off');
    const { play, playAlways } = await import('../src/ui/sound');
    play('go');
    expect(await since()).toEqual(['go']);
    app.store.changeSettings({ sounds: false });
    play('go');
    void playAlways('missed');
    expect(await since()).toEqual(['missed']);
  });

  it('celebrate only a new best time', async () => {
    const { app, since } = await open('best');
    const timer = await import('../src/ui/timer');
    // The clock of this cube runs ahead, so the 15 seconds would be over too early.
    app.store.changeSettings({ inspection: false });
    app.goTo('timer');
    app.cube.receiveTurns(timer.receiver);
    const solve = async (pause: number) => {
      for (let i = 0; i < 300 && timer.session.phase !== 'scrambling'; i++) await wait(10);
      for (let i = 0; i < 300 && !timer.session.tracker; i++) await wait(10);
      app.turn(timer.session.tracker!.remaining);
      const way = findRoute(app.cube.facelets.value, SOLVED);
      app.turn(way.slice(0, -1), pause);
      app.turn(way.slice(-1), pause);
      return since(10);
    };
    // Without an older one, there is nothing to beat.
    expect(await solve(300)).toEqual([]);
    expect(await solve(100)).toEqual(['best']);
    expect(await solve(900)).toEqual([]);
    expect(app.store.solves.value).toHaveLength(3);
    const [, best]: Solve[] = app.store.solves.value;
    expect(best.time).toBe(Math.min(...app.store.solves.value.map(({ time }) => time)));
  });

  it('tell whether a case was solved', async () => {
    const { app, since } = await open('training');
    app.store.changeSettings({ setup: 'screen' });
    app.goTo('train');
    app.training.trainCases(['oll2-sune']);
    app.show();
    await app.ready();
    const solution = app.solution();
    app.turn(solution);
    expect(await since(2000)).toEqual(['solved']);
    app.training.next();
    await app.ready();
    /** The whole algorithm, but with a slip at the end. */
    const slip = () => {
      const way = app.solution();
      const last = way.at(-1)!;
      app.turn([...way.slice(0, -1), { ...last, amount: last.amount === 1 ? 3 : 1 }]);
    };
    slip();
    expect(app.drill.shouldBeSolved).toBe(true);
    // The algorithm could still go on.
    expect(await since(800)).toEqual([]);
    const other = (['R', 'F'] as Face[]).find((face) => face !== solution.at(-1)!.face)!;
    app.turn([{ face: other, amount: 1 }]);
    expect(await since(800)).toEqual([]);
    expect(await since(400)).toEqual(['missed']);
    // Once is enough.
    app.turn([{ face: other, amount: 1 }]);
    expect(await since(3000)).toEqual([]);
    app.training.setUpAgain();
    await app.ready();
    slip();
    expect(await since(1200)).toEqual(['missed']);
    // Whoever looks at the algorithm knows.
    app.training.setUpAgain();
    await app.ready();
    slip();
    app.training.reveal();
    expect(await since(3000)).toEqual([]);
  });

  it('are the only answer to a cross with closed eyes, even if they are off', async () => {
    const { app, since } = await open('cross');
    app.store.changeSettings({ sounds: false });
    app.cross.startCross('closed');
    app.showCross();
    const { crossTrainer: trainer } = app.cross;
    app.turn(trainer.tracker!.remaining);
    app.turn(trainer.best.slice(0, -1));
    expect(await since(3000)).toEqual([]);
    app.turn(trainer.best.slice(-1));
    expect(await since()).toEqual(['solved']);
    await wait(2000);
    app.cross.next();
    app.turn(trainer.tracker!.remaining);
    app.turn(trainer.best.slice(0, 1));
    expect(await since(4900)).toEqual([]);
    expect(await since(200)).toEqual(['missed']);
  });

  it('tell when the cube is gone, unless somebody wanted that or has put it away', async () => {
    const { app, since } = await open('lost');
    const lose = () => app.cube.cube.value!.disconnect();
    await lose();
    expect(await since(10)).toEqual(['lost']);
    await app.cube.connect();
    app.cube.disconnect();
    expect(await since(10)).toEqual([]);
    await app.cube.connect();
    (document as { hidden: boolean }).hidden = true;
    await lose();
    expect(await since(10)).toEqual([]);
    (document as { hidden: boolean }).hidden = false;
    await app.cube.connect();
    await lose();
    expect(await since(10)).toEqual(['lost']);
    app.cube.startDemo();
    app.cube.disconnect();
    expect(await since(10)).toEqual([]);
  });

  it('count down in Case Rush, and tell about mistakes and the end', async () => {
    const { app, since } = await open('rush');
    const rush = await import('../src/ui/rush');
    rush.startRush();
    app.cube.receiveTurns(rush.rushReceiver);
    rush.go();
    expect(await since(10)).toEqual(['count']);
    expect(await since(700)).toEqual(['count']);
    expect(await since(700)).toEqual(['count']);
    expect(await since(700)).toEqual(['go']);
    const { drill } = rush;
    for (const turn of drill.inHand(drill.guide!.remaining)) app.turn([turn], 0), await wait(60);
    await wait(300);
    // A solved case is quiet here.
    expect(rush.rushRun.value!.round.score).toBe(1);
    expect(await since()).toEqual([]);
    // A turn of the top layer doesn't begin a case yet, and some start with one.
    for (const turn of drill.inHand(drill.guide!.remaining)) if (!drill.started) app.turn([turn], 0);
    rush.restart();
    expect(await since(10)).toEqual(['broken']);
    expect(await since(70_000)).toEqual(['over']);
  });

  it('tell about mistakes in Scramble Tunnel and when the time is up', async () => {
    const { app, since } = await open('tunnel');
    const game = await import('../src/ui/game');
    game.startGame();
    app.cube.receiveTurns(game.gameReceiver);
    const { round } = game.gameRun.value!;
    const right = () => app.turn([round.queue[0]], 0);
    for (let i = 0; i < 10; i++) right(), await wait(200);
    expect(round.score).toBe(10);
    expect(await since()).toEqual([]);
    const wrong = (['U', 'R', 'F', 'D', 'L', 'B'] as Face[]).find((face) => !round.queue.slice(0, 2).some((next) => next.face === face))!;
    app.turn([{ face: wrong, amount: 1 }], 0);
    expect(await since(10)).toEqual(['broken']);
    // Another wrong turn on top of it, and the way back.
    app.turn([{ face: wrong, amount: 1 }], 0);
    app.turn([{ face: wrong, amount: 3 }, { face: wrong, amount: 3 }], 0);
    expect(round.isOff).toBe(false);
    right();
    expect(await since(10)).toEqual([]);
    expect(await since(65_000)).toEqual(['over']);
  });

  it('leave the end of a round to the song, if there is one', async () => {
    const { app, since } = await open('song');
    const { raceSong } = await import('../src/ui/raceMusic');
    const game = await import('../src/ui/game');
    game.startGame();
    app.cube.receiveTurns(game.gameReceiver);
    app.turn([game.gameRun.value!.round.queue[0]], 0);
    raceSong.value = { name: 'A song' } as never;
    expect(await since(62_000)).toEqual([]);
    expect(game.gameRun.value!.result).not.toBeNull();
  });

  it('come with every sticker that is lost in Turn Tide', async () => {
    const { app, since } = await open('tide');
    const game = await import('../src/ui/hop');
    game.startHop();
    app.cube.receiveTurns(game.hopReceiver);
    game.go();
    const { hop } = game.hopRun.value!;
    const heard: Effect[] = [];
    for (let i = 0; i < 4000 && hop.phase === 'play'; i++) {
      game.frame(performance.now());
      heard.push(...(await since(20)));
    }
    expect(hop.phase).toBe('over');
    expect(heard).toEqual(Array(9).fill('slip'));
  });
});
