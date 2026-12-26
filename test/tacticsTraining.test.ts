import { describe, expect, it, vi } from 'vitest';
import { ALL_TURNS } from '../src/cross/table';
import type { Face } from '../src/cube/geometry';
import { applyTurn, applyTurns, type Facelets, type Turn } from '../src/cube/model';
import { isGoal } from '../src/tactics/puzzle';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

type App = Awaited<ReturnType<typeof openTraining>>;

async function ready({ tactics }: App) {
  for (let i = 0; i < 300 && tactics.trainer.phase !== 'try'; i++) await sleep();
  expect(tactics.trainer.phase).toBe('try');
}
async function open(name: string, storage?: Map<string, string>) {
  const app = await openTraining(name, storage);
  await app.cube.connect();
  app.tactics.startTactics();
  app.showTactics();
  await ready(app);
  return app;
}
const sign = ({ tactics, turn }: App, face: Face, count: number) => {
  const real = ALL_TURNS.find((item) => item.amount === 1 && tactics.trainer.seen(item) === face)!;
  turn(Array.from({ length: count }, (): Turn => real));
};
/** Turns that use up the puzzle without solving it. */
function wrongTurns({ tactics }: App): Turn[] {
  const { puzzle } = tactics.trainer;
  let position = puzzle!.start;
  const turns: Turn[] = [];
  while (turns.length < puzzle!.turns) {
    const turn = ALL_TURNS.find((item) => item.amount === 1 && !['', turns.at(-1)?.face].includes(item.face) && (turns.at(-2)?.face ?? '') !== item.face && !isGoal(applyTurn(position, item), puzzle!))!;
    position = applyTurn(position, turn);
    turns.push(turn);
  }
  return turns;
}

describe('the tactics on the page', () => {
  it('takes the turns of any cube, counts the first try and goes on only when asked', async () => {
    const app = await open('tactics-basic');
    const { trainer, tacticRun, rating } = app.tactics;
    const before = rating.value;
    app.turn(trainer.puzzle!.solutions[0]);
    expect(trainer.phase).toBe('done');
    expect(tacticRun.value).toMatchObject({ isDone: true, isFirst: false, before });
    expect(app.store.tactics.value).toMatchObject([{ solved: true, turns: trainer.puzzle!.turns }]);
    expect(rating.value).toBeGreaterThan(before);
    expect(tacticRun.value!.after).toBe(rating.value);

    const { puzzle } = trainer;
    await sleep(450);
    sign(app, 'D', 2);
    await sleep(350);
    expect(trainer).toMatchObject({ phase: 'try', puzzle });
    app.turn(puzzle!.solutions.at(-1)!);
    expect(tacticRun.value!.isDone).toBe(true);
    expect(app.store.tactics.value).toHaveLength(1);

    await sleep(450);
    sign(app, 'U', 2);
    await sleep(350);
    await ready(app);
    expect(tacticRun.value!.isDone).toBe(false);
    expect(trainer.puzzle).not.toBe(puzzle);
  });

  it('skips a puzzle with all turns of the command, also right after a turn of the same side', async () => {
    const app = await open('tactics-skip');
    const { trainer } = app.tactics;
    const { puzzle } = trainer;
    for (let i = 0; i < 5; i++) {
      sign(app, 'R', 1);
      await sleep(60);
    }
    await ready(app);
    expect(trainer.puzzle).not.toBe(puzzle);
    expect(trainer.turns).toEqual([]);
    await sleep(450); // right after the command, a turn of the same side still belongs to it
    app.turn(trainer.puzzle!.solutions[0]);
    expect(app.store.tactics.value.at(-1)).toMatchObject({ solved: true });
  });

  it('starts over with the same puzzle after a disconnect, and nothing counts as missed', async () => {
    const app = await open('tactics-gone');
    const { trainer } = app.tactics;
    const { puzzle } = trainer;
    app.turn(wrongTurns(app));
    expect(trainer.isOver).toBe(true);
    await app.cube.connect();
    await sleep(app.tactics.REST + 300);
    expect(app.store.tactics.value).toHaveLength(0);
    expect(trainer).toMatchObject({ phase: 'try', puzzle, turns: [], isFirst: true });
  });

  it('brings a puzzle of the kind that was chosen last, even while another one is on its way', async () => {
    const app = await open('tactics-kind');
    const { trainer, changeTheme, nextTactic } = app.tactics;
    for (const theme of ['cross', 'pair', 'cross'] as const) {
      nextTactic();
      changeTheme(theme);
      await ready(app);
      expect(trainer.puzzle!.theme).toBe(theme);
    }
  });

  it('lets turns be taken back, and counts a miss only when the hands rest', async () => {
    const app = await open('tactics-miss');
    const { trainer } = app.tactics;
    const [first, ...rest] = wrongTurns(app);
    app.turn([first]);
    app.turn([{ ...first, amount: (4 - first.amount) as Turn['amount'] }]);
    expect(trainer.turns).toEqual([]);
    expect(trainer.position).toBe(trainer.puzzle!.start);
    app.turn([first, ...rest]);
    expect(trainer.isOver).toBe(true);
    expect(app.store.tactics.value).toHaveLength(0);
    // There is time to see it and to take the last turn back.
    await sleep(app.tactics.REST - 700);
    expect(app.store.tactics.value).toHaveLength(0);
    const last = rest.at(-1)!;
    app.turn([{ ...last, amount: (4 - last.amount) as Turn['amount'] }]);
    await sleep(1000);
    expect(trainer.isOver).toBe(false);
    expect(app.store.tactics.value).toHaveLength(0);
    app.turn([last]);
    await sleep(app.tactics.REST + 100);
    expect(app.store.tactics.value).toMatchObject([{ solved: false }]);
    expect(trainer).toMatchObject({ phase: 'try', turns: [], miss: { isLong: false } });
    // Solving it afterwards doesn't change the result.
    app.turn(trainer.puzzle!.solutions[0]);
    expect(app.tactics.tacticRun.value!.isDone).toBe(true);
    expect(app.store.tactics.value).toHaveLength(1);
  });

  it("doesn't cost anything while no cube is connected", async () => {
    const app = await open('tactics-no-cube');
    await app.cube.disconnect();
    app.tactics.showSolution();
    expect(app.tactics.trainer.way).toBeNull();
    expect(app.store.tactics.value).toHaveLength(0);
  });

  it('never brings a puzzle to another page', async () => {
    const app = await open('tactics-leave');
    app.tactics.nextTactic();
    app.tactics.leaveTactics();
    await sleep(300);
    expect(app.tactics.tacticRun.value!.puzzle).toBeNull();
    // It is there as soon as the user is back.
    app.showTactics();
    await ready(app);
  });

  it('shows an old puzzle again, and not a new one', async () => {
    const app = await open('tactics-from-statistics');
    app.turn(app.tactics.trainer.puzzle!.solutions[0]);
    const [old] = app.store.tactics.value;
    app.tactics.endTactics();
    // From the statistics: first the training starts, then its page appears.
    const other = await openTraining('tactics-from-statistics', app.storage);
    await other.cube.connect();
    other.tactics.startTactics(old);
    other.showTactics();
    await ready(other);
    expect(other.tactics.tacticRun.value!.isReplay).toBe(true);
    expect(other.tactics.trainer.puzzle!.start).toBe(old.start);
    expect(other.tactics.tacticRun.value!.wanted).toBeNull();
  });

  it('shows the solution, starts over and skips with the cube alone', async () => {
    const app = await open('tactics-signs');
    const { trainer } = app.tactics;
    // The puzzle needs a first turn after which no part of a full turn solves it by chance.
    const isCalm = (from: Facelets, face: Face) => {
      const layer = ALL_TURNS.find((item) => item.amount === 1 && trainer.seen(item) === face)!;
      return [1, 2, 3].every((count) => !isGoal(applyTurns(from, Array(count).fill(layer)), trainer.puzzle!));
    };
    const start = () => trainer.puzzle!.start;
    for (let i = 0; i < 30 && !(isCalm(start(), 'L') && isCalm(start(), 'R')); i++) {
      app.tactics.nextTactic();
      await ready(app);
    }
    const first = ALL_TURNS.find((item) => item.amount === 1 && trainer.seen(item) === 'F' && !isGoal(applyTurn(start(), item), trainer.puzzle!) && isCalm(applyTurn(start(), item), 'D'));
    if (first) app.turn([first]);
    sign(app, 'D', 4);
    expect(trainer).toMatchObject({ turns: [], position: trainer.puzzle!.start });
    sign(app, 'L', 4);
    await sleep(450);
    expect(trainer.way!.remaining).toHaveLength(trainer.puzzle!.turns);
    expect(app.store.tactics.value).toMatchObject([{ solved: false }]);
    app.turn(trainer.way!.remaining);
    expect(app.tactics.tacticRun.value!.isDone).toBe(true);

    await sleep(450);
    sign(app, 'U', 2);
    await sleep(350);
    await ready(app);
    const { puzzle } = trainer;
    sign(app, 'R', 4);
    await ready(app);
    expect(trainer.puzzle).not.toBe(puzzle);
    // A puzzle that was only skipped doesn't change the rating.
    expect(app.store.tactics.value).toHaveLength(1);
  });

  it('brings back a missed puzzle for practice only, and goes on after a reload', async () => {
    const app = await open('tactics-replay');
    const { trainer } = app.tactics;
    app.tactics.showSolution();
    const [missed] = app.store.tactics.value;
    app.tactics.startTactics(missed);
    await ready(app);
    expect(trainer.puzzle).toMatchObject({ start: missed.start, theme: missed.theme, turns: missed.turns });
    app.turn(trainer.puzzle!.solutions[0]);
    expect(app.store.tactics.value).toHaveLength(1);
    app.tactics.nextTactic();
    await ready(app);
    const { start } = trainer.puzzle!;
    app.leavePage();

    const again = await openTraining('tactics-replay', app.storage);
    again.tactics.resumeTactics();
    await again.cube.connect();
    again.showTactics();
    expect(again.tactics.trainer.puzzle!.start).toBe(start);
    expect(again.tactics.rating.value).toBe(app.tactics.rating.value);
  });

  it('changes nothing of a running solve on the cube, and keeps guests apart', async () => {
    const app = await open('tactics-guest');
    app.turn(app.tactics.trainer.puzzle!.solutions[0]);
    app.store.enterGuest();
    expect(app.tactics.tacticRun.value).toBeNull();
    expect(app.tactics.rating.value).toBe(700);
    expect(app.tactics.triesToday.value).toHaveLength(0);
    app.tactics.startTactics();
    await ready(app);
    app.tactics.showSolution();
    expect(app.store.tactics.value).toHaveLength(1);
    await app.store.leaveGuest();
    expect(app.store.tactics.value).toHaveLength(1);
    expect(app.store.tactics.value[0].solved).toBe(true);
    expect(app.tactics.tacticRun.value).not.toBeNull();
  });
});
