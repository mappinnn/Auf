import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FACES, type Face } from '../src/cube/geometry';
import { FACE, LENGTH } from '../src/game/round';
import type { Scenery } from '../src/ui/scenery';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true }));
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** The game on its page, with somebody who plays it. */
async function open(name: string) {
  const app = await openTraining(`game-${name}`);
  await app.cube.connect();
  const game = await import('../src/ui/game');
  const route = await import('../src/ui/route');
  const timer = await import('../src/ui/timer');
  const { facelets } = await import('../src/ui/cube');
  const round = () => game.gameRun.value!.round;
  const turn = (face: Face, amount: 1 | 3 = 1) => app.turn([{ face, amount }], 0);
  const sign = async (face: Face, count: number) => {
    for (let i = 0; i < count; i++) {
      turn(face);
      await wait(120);
    }
    await wait(350);
  };
  const play = async (count: number, ms = 300) => {
    for (let i = 0; i < count; i++) {
      const [next] = round().queue;
      app.turn([next], 0);
      await wait(ms);
    }
  };
  /** Plays until the time is up. */
  const playToTheEnd = async () => {
    while (round().phase !== 'over') await play(1, 700);
  };
  game.startGame();
  const show = () => {
    const stop = app.cube.receiveTurns(game.gameReceiver);
    return () => (stop(), game.leaveGame());
  };
  return { app, game, route, timer, facelets, round, turn, sign, play, playToTheEnd, leave: show(), show };
}

describe('the scramble game on the page', () => {
  it('saves a round when its time is up, even if nobody turns any more', async () => {
    const { app, game, round, play } = await open('basic');
    await play(FACE + 2);
    expect(round()).toMatchObject({ phase: 'play', score: FACE + 2, faces: 1 });
    await wait(LENGTH - (FACE + 2) * 300);
    expect(game.gameRun.value!.result).toBeNull(); // one more second for the full face
    await wait(1100);
    expect(game.gameRun.value!.result).toMatchObject({ score: FACE + 2, streak: FACE + 2, mistakes: 0, time: LENGTH + 1000 });
    expect(app.store.games.value).toEqual([game.gameRun.value!.result]);
    const { Database } = await import('../src/data/db');
    expect(await (await Database.open('game-basic')).all('games')).toEqual(app.store.games.value);
  });

  it('shows what happens in the tunnel', async () => {
    const { round, play, turn } = await open('tunnel');
    const seen: string[] = [];
    const scenery: Scenery = {
      phase: 'ready',
      heat: 0,
      points: 0,
      isOff: false,
      isAway: false,
      hit: (face) => seen.push(face),
      full: () => seen.push('full'),
      miss: () => seen.push('miss'),
      arrive: () => seen.push('arrive'),
    };
    const { playIn } = await import('../src/ui/scenery');
    playIn(scenery);
    const faces = [];
    for (let i = 0; i < FACE; i++) {
      faces.push(round().queue[0].face);
      await play(1);
    }
    expect(seen).toEqual([...faces, 'full']);
    expect(scenery).toMatchObject({ phase: 'play', heat: FACE / 30, points: FACE, isOff: false });
    const wrong = FACES.find((face) => round().queue.slice(0, 2).every((next) => next.face !== face))!;
    turn(wrong);
    expect(seen.at(-1)).toBe('miss');
    expect(scenery).toMatchObject({ heat: 0, isOff: true });
    turn(wrong, 3);
    expect(scenery.isOff).toBe(false);
  });

  it('never takes the turns of a round that is just over for commands', async () => {
    const { game, turn, playToTheEnd, route } = await open('spill');
    for (const face of ['U', 'F', 'B'] as const) {
      await playToTheEnd();
      const { result } = game.gameRun.value!;
      // The hands go on for a while, with the same layer over and over in the worst case.
      for (let i = 0; i < 12; i++) {
        turn(face);
        await wait(180);
      }
      await wait(400);
      expect(game.gameRun.value).toMatchObject({ result });
      expect(route.page.value).toBe('games/now');
      await wait(700);
      expect(game.gameRun.value!.isListening).toBe(true);
      game.again();
    }
  });

  it('is controlled with the cube afterwards', async () => {
    const { app, game, round, sign, playToTheEnd, route } = await open('signs');
    for (let i = 0; i < 6; i++) {
      await playToTheEnd();
      await wait(1500);
      await sign('U', 2);
      expect(round()).toMatchObject({ phase: 'ready', score: 0 });
      expect(game.gameRun.value!.best).toBe(Math.max(...app.store.games.value.map(({ score }) => score)));
      // A turn too many doesn't start it.
      await sign('U', 1);
      expect(round().phase).toBe('ready');
    }
    await playToTheEnd();
    await wait(1500);
    await sign('B', 4);
    expect(game.gameRun.value).toBeNull();
    expect(route.page.value).toBe('games/scramble-tunnel');

    game.startGame();
    await sign('B', 4);
    expect(game.gameRun.value).toBeNull();
    expect(app.store.games.value).toHaveLength(7);
  });

  it('hands the mixed cube over to the timer', async () => {
    const { app, game, sign, playToTheEnd, route, leave, facelets, timer } = await open('solve');
    await playToTheEnd();
    await wait(1500);
    await sign('F', 2);
    expect(route.page.value).toBe('timer');
    leave();
    expect(game.gameRun.value).toBeNull();
    const close = app.cube.receiveTurns(timer.receiver);
    expect(timer.session.phase).toBe('ready');
    const { findRoute } = await import('../src/scramble/solver');
    const { SOLVED } = await import('../src/cube/model');
    await wait(3000);
    app.turn(findRoute(facelets.value, SOLVED), 50);
    expect(app.store.solves.value).toMatchObject([{ scramble: '', penalty: 'none' }]);
    // The next one is a scramble as usual.
    await vi.waitFor(() => expect(timer.session.phase).toBe('scrambling'), 8000);
    close();
  });

  it("doesn't save a round that was left, disconnected or handed over", async () => {
    const { app, game, round, play, leave, show } = await open('gone');
    await play(5);
    app.store.enterGuest('Kim');
    await wait(10);
    expect(round()).toMatchObject({ phase: 'ready', score: 0 });
    await play(4);
    await app.store.leaveGuest();
    await wait(10);
    expect(round().phase).toBe('ready');

    await play(5);
    await app.cube.cube.value!.disconnect();
    expect(round().phase).toBe('ready');
    expect(app.cube.notice.value).toContain('in the middle of your round');
    await app.cube.connect();
    await play(3);
    expect(round().score).toBe(3);
    leave();
    expect(game.gameRun.value).toBeNull();
    await wait(LENGTH + 5000);
    expect(app.store.games.value).toEqual([]);

    game.startGame();
    show();
    await play(2);
    expect(round().score).toBe(2);
  });

  it("shows nobody somebody else's result", async () => {
    const { app, game, round, playToTheEnd } = await open('guest');
    await playToTheEnd();
    app.store.enterGuest('Kim');
    await wait(10);
    expect(game.gameRun.value).toMatchObject({ result: null, best: null });
    await playToTheEnd();
    await wait(1500);
    expect(app.store.games.value).toHaveLength(1);
    await app.store.leaveGuest();
    await wait(10);
    expect(round().phase).toBe('ready');
    expect(app.store.games.value).toHaveLength(1);
    expect(game.gameRun.value!.best).toBe(app.store.games.value[0].score);
  });

  it('makes room for other trainings, and the other way round', async () => {
    const { app, game, leave } = await open('others');
    app.cross.startCross();
    leave();
    expect(game.gameRun.value).toBeNull();
    game.startGame();
    expect(app.cross.crossRun.value).toBeNull();
  });

  it('understands commands with the sensor of the cube as well', async () => {
    const { app, game, sign, playToTheEnd } = await open('grip');
    app.store.changeSettings({ basicGrip: false });
    await playToTheEnd();
    app.hold({ up: 'U', front: 'F' });
    await wait(1500);
    app.hold({ up: 'U', front: 'F' });
    await sign('F', 1);
    expect(game.gameRun.value!.result).not.toBeNull();
    await sign('U', 2);
    expect(game.gameRun.value!.result).toBeNull();
  });
});
