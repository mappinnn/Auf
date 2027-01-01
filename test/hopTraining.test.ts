import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Face } from '../src/cube/geometry';
import { Player, seeded, SKILLS } from './hopPlayers';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const STEP = 10;

/** The islands on their page, with somebody who is always a little late. */
async function open(name: string, late = 0) {
  const app = await openTraining(`hop-${name}`);
  await app.cube.connect();
  app.store.changeSettings({ hopMusic: false });
  const game = await import('../src/ui/hop');
  const route = await import('../src/ui/route');
  const { facelets } = await import('../src/ui/cube');
  const hop = () => game.hopRun.value!.hop;
  const turn = (face: Face, amount: 1 | 3 = 1) => app.turn([{ face, amount }], 0);
  /** Frame by frame, with a player or without one. */
  const pass = async (seconds: number, player?: Player) => {
    for (let i = 0; i < (seconds * 1000) / STEP; i++) {
      game.frame(performance.now());
      if (hop()?.phase === 'play' && player) {
        const { phase, next } = hop();
        const eyes = { phase, next, delay: 0, time: (now: number) => hop().time(now - late), turn: ({ face, amount }: { face: Face; amount: 1 | 3 }) => turn(face, amount) };
        player.play(eyes as never, performance.now());
      }
      await wait(STEP);
    }
  };
  const steady = () => new Player({ ...SKILLS[3], slips: 0, spread: 15, slowness: 0.4, reading: 0.05 }, seeded(5));
  const sign = async (face: Face, count: number) => {
    for (let i = 0; i < count; i++) {
      turn(face);
      await wait(120);
    }
    await wait(350);
  };
  const playToTheEnd = async (seconds = 12) => {
    await pass(seconds, steady());
    while (hop().phase === 'play') await pass(0.5);
  };
  game.startHop();
  const show = () => {
    const stop = app.cube.receiveTurns(game.hopReceiver);
    return () => (stop(), game.leaveHop());
  };
  return { app, game, route, facelets, hop, turn, pass, steady, sign, playToTheEnd, leave: show(), show };
}

describe('Turn Tide on the page', () => {
  it('starts with a turn of the cube and saves the run when the last sticker is gone', async () => {
    const { game, hop, sign, playToTheEnd } = await open('basic');
    expect(hop().phase).toBe('ready');
    await sign('U', 2);
    expect(hop().phase).toBe('play');
    await playToTheEnd(16);
    const { result } = game.hopRun.value!;
    expect(result).toMatchObject({ streak: hop().longest, mistakes: 9, turns: {}, hop: { hits: hop().hits, solves: 0, perfect: hop().perfect, combo: hop().points.highest } });
    expect(result!.hop!.hits).toBeGreaterThan(8);
    expect(result!.score).toBe(hop().points.total);
    expect(result!.score).toBeGreaterThanOrEqual(hop().hits * 50);
    const tiles = Object.values(result!.hop!.slips).reduce(([count, wrong], [a, b]) => [count + a, wrong + b], [0, 0]);
    expect(tiles).toEqual([hop().hits + 9, 9]);
    const { Database } = await import('../src/data/db');
    expect(await (await Database.open('hop-basic')).all('games')).toEqual([result]);
    // The same after loading the page again.
    const { readGame } = await import('../src/data/records');
    expect(readGame(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it('saves a run that somebody ends, but not one without a right turn', async () => {
    const { app, game, hop, sign, pass, steady } = await open('ended');
    await sign('U', 2);
    game.stopHop();
    expect(game.hopRun.value).toBeNull();
    expect(app.store.games.value).toEqual([]);
    game.startHop();
    await sign('U', 2);
    await pass(12, steady());
    const { total } = hop().points;
    expect(total).toBeGreaterThan(0);
    game.stopHop();
    expect(hop().phase).toBe('over');
    expect(game.hopRun.value!.result).toMatchObject({ score: total, mistakes: hop().mistakes });
    expect(app.store.games.value).toEqual([game.hopRun.value!.result]);
    // The same button leaves the result.
    game.stopHop();
    expect(game.hopRun.value).toBeNull();
    expect(app.store.games.value).toHaveLength(1);
  });

  it('ends in a break with four turns of the back', async () => {
    const { app, game, hop, sign, pass, steady } = await open('ended-by-cube');
    await sign('U', 2);
    await pass(12, steady());
    const { total } = hop().points;
    game.togglePause();
    await sign('B', 4);
    expect(hop().phase).toBe('over');
    expect(app.store.games.value).toMatchObject([{ score: total }]);
  });

  it('learns how late the cube is, and remembers it', async () => {
    const { app, game, hop, sign, pass, steady, playToTheEnd } = await open('late', 230);
    expect(app.store.settings.value.hopDelay).toBe(75);
    await sign('U', 2);
    await pass(25, steady());
    expect(hop().delay).toBeGreaterThan(190);
    expect(hop().lives).toBeGreaterThan(5);
    await playToTheEnd(1);
    expect(game.hopRun.value!.result).not.toBeNull();
    expect(app.store.settings.value.hopDelay).toBeGreaterThan(190);
  });

  it('waits while it is paused, and goes on with the turns that were made in between', async () => {
    const { game, hop, sign, turn, pass, steady } = await open('pause');
    await sign('U', 2);
    const player = steady();
    await pass(9, player);
    game.togglePause();
    const [time, { lives }] = [hop().time(), hop()];
    turn('R');
    await pass(5);
    expect(hop().time()).toBeCloseTo(time, 5);
    await wait(500);
    await sign('U', 2);
    expect(hop().isPaused).toBe(false);
    await pass(8, player);
    expect(hop().lives).toBe(lives);
    expect(hop().streak).toBeGreaterThan(4);
  });

  it('never takes the last turns for commands, but the ones after them', async () => {
    // How far a run gets depends on how the cube is mixed.
    vi.spyOn(Math, 'random').mockImplementation(seeded(7));
    const { app, game, hop, sign, turn, playToTheEnd, route } = await open('signs');
    await sign('U', 2);
    await playToTheEnd();
    const { result } = game.hopRun.value!;
    for (let i = 0; i < 10; i++) {
      turn('U');
      await wait(180);
    }
    expect(game.hopRun.value).toMatchObject({ result });
    await wait(1500);
    // The next run goes on with the cube as it is, and the longest one is known.
    await sign('U', 2);
    expect(hop().phase).toBe('play');
    expect(game.hopRun.value).toMatchObject({ result: null, best: result!.score });
    await playToTheEnd();
    expect(app.store.games.value).toHaveLength(2);
    await wait(1500);
    // A part of the cube was solved in the run, so the rest is nothing for the timer.
    expect(['pair', 'oll', 'pll']).toContain(hop().leg?.kind);
    expect(game.isSolvable.value).toBe(false);
    await sign('F', 2);
    expect(route.page.value).toBe('games/now');
  });

  it('hands the cube over to the timer only if it is mixed and nothing is solved yet', async () => {
    const { app, game, hop, sign, route } = await open('hand-over');
    const { parseTurns } = await import('../src/cube/model');
    // The run begins with a mixed cube, and ends before the cross is done.
    app.turn(parseTurns("R U2 F' L D B2 R' F L2 U' B D' R F2 L' U R2 B' D L"), 0);
    await wait(1500);
    await sign('U', 2);
    while (hop().phase === 'play') {
      game.frame(performance.now());
      await wait(STEP);
    }
    await wait(1500);
    expect([hop().leg?.kind, game.isSolvable.value]).toEqual(['cross', true]);
    await sign('F', 2);
    expect(route.page.value).toBe('timer');
  });

  it('ends a run as "End" does when the cube disconnects, and says so', async () => {
    const { app, game, hop, sign, pass, steady } = await open('cut');
    await sign('U', 2);
    await app.cube.cube.value!.disconnect();
    // Nothing was hit yet, so there is nothing to keep.
    expect(hop().phase).toBe('ready');
    expect(app.store.games.value).toEqual([]);
    await app.cube.connect();
    await wait(100);
    await sign('U', 2);
    await pass(12, steady());
    const { total } = hop().points;
    expect(total).toBeGreaterThan(0);
    await app.cube.cube.value!.disconnect();
    expect(hop().phase).toBe('over');
    expect(app.store.games.value).toMatchObject([{ score: total }]);
    expect(game.hopRun.value!.cut).toBe('The cube disconnected, so the run ended here.');
    // It stays until the next run, whatever the cube does.
    await app.cube.connect();
    await wait(2000);
    expect([hop().phase, game.hopRun.value!.cut]).toEqual(['over', 'The cube disconnected, so the run ended here.']);
    await sign('U', 2);
    expect([hop().phase, game.hopRun.value!.cut]).toEqual(['play', '']);
  });

  it("doesn't save a run that was left or handed over", async () => {
    const { app, game, hop, sign, pass, steady, leave, show } = await open('gone');
    await sign('U', 2);
    await pass(10, steady());
    expect(hop().hits).toBeGreaterThan(0);
    app.store.enterGuest('Kim');
    await wait(10);
    expect(hop()).toMatchObject({ phase: 'ready', hits: 0 });
    await app.store.leaveGuest();
    await wait(10);

    await sign('U', 2);
    await pass(10, steady());
    leave();
    expect(game.hopRun.value).toBeNull();
    expect(app.store.games.value).toEqual([]);

    game.startHop();
    const close = show();
    await sign('B', 4);
    expect(game.hopRun.value).toBeNull();
    close();
  });

  it('makes room for the other games, and they keep their own scores', async () => {
    const { app, game, sign, playToTheEnd } = await open('others');
    await sign('U', 2);
    await playToTheEnd();
    const { gameRun, startGame } = await import('../src/ui/game');
    startGame();
    expect(game.hopRun.value).toBeNull();
    expect(gameRun.value!.best).toBeNull();
    game.startHop();
    expect(gameRun.value).toBeNull();
    expect(game.hopRun.value!.best).toBe(app.store.games.value[0].score);
  });
});
