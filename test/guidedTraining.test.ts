import { describe, expect, it, vi } from 'vitest';
import { ALL_TURNS } from '../src/cross/table';
import type { Face } from '../src/cube/geometry';
import { applyTurns, SOLVED, type Turn } from '../src/cube/model';
import { readRecording } from '../src/timer/recording';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

type App = Awaited<ReturnType<typeof openTraining>>;

const until = async (check: () => boolean) => {
  for (let i = 0; i < 400 && !check(); i++) await sleep();
  expect(check()).toBe(true);
};
async function open(name: string, storage?: Map<string, string>) {
  const app = await openTraining(name, storage);
  await app.cube.connect();
  return app;
}
async function start(app: App) {
  app.guided.startGuided();
  const close = app.showGuided();
  await until(() => app.guided.course.phase === 'scramble');
  return close;
}

/** Solves with what is on the screen, up to a certain number of steps. */
async function solve(app: App, steps = Infinity) {
  const { course } = app.guided;
  for (let i = 0; i < 80 && course.phase !== 'done' && course.steps.length < steps; i++) {
    if (course.phase === 'scramble') app.turn(course.scramble!.remaining);
    else if (course.phase === 'finish') app.turn([ALL_TURNS.find((turn) => applyTurns(course.facelets, [turn]) === SOLVED)!]);
    else if (course.wanted) await until(() => !course.wanted);
    else if (course.level < 2) app.guided.showMore();
    else app.turn('guide' in course.plan! ? course.plan.guide.remaining : course.plan!.tracker.remaining);
  }
}
const sign = (app: App, face: Face, count: number) => {
  const real = ALL_TURNS.find((turn) => turn.amount === 1 && app.guided.course.seen(turn) === face)!;
  app.turn(Array.from({ length: count }, (): Turn => real));
};

describe('the guided solve on the page', () => {
  it('leads from the scramble to the result, notes it, and goes on only when asked', async () => {
    const app = await open('guided-basic');
    await start(app);
    await solve(app);
    expect(app.guided.guidedRun.value!.result).not.toBeNull();
    expect(app.store.guided.value).toHaveLength(1);
    expect(app.store.guided.value[0].steps).toHaveLength(9);
    const { recording } = app.store.guided.value[0];
    expect(applyTurns(recording!.start, readRecording(recording!).map(({ turn }) => turn))).toBe(SOLVED);
    // Nothing of it counts as a timed solve.
    expect(app.store.solves.value).toHaveLength(0);
    expect(app.guided.helpedCases.value.length).toBeGreaterThan(0);

    await sleep(600);
    expect(app.guided.guidedRun.value!.result).not.toBeNull();
    sign(app, 'U', 2);
    await sleep(350);
    expect(app.guided.guidedRun.value!.result).toBeNull();
    await until(() => app.guided.course.phase === 'scramble');

    app.guided.endGuided();
    expect(app.guided.guidedRun.value).toBeNull();
    expect(app.store.guided.value).toHaveLength(1);
  });

  it('shows all turns to somebody new, but only if they have not chosen anything else', async () => {
    const app = await open('guided-new');
    const { settings, changeSettings } = app.store;
    app.guided.startGuided({ isNew: true });
    expect(settings.value.guide).toBe('turns');
    app.guided.endGuided();
    for (const guide of ['ask', 'turns'] as const) {
      changeSettings({ guide });
      app.guided.startGuided({ isNew: true });
      expect(settings.value.guide).toBe(guide);
      app.guided.endGuided();
    }
    changeSettings({ guide: 'look' });
    await start(app);
    expect(settings.value.guide).toBe('look');
    await solve(app);
    expect(app.store.guided.value).toHaveLength(1);
    app.guided.endGuided();
    app.guided.startGuided({ isNew: true });
    expect(settings.value.guide).toBe('look');
  });

  it('starts with the cube as it is', async () => {
    const app = await open('guided-as-is');
    await start(app);
    app.turn(app.guided.course.scramble!.remaining.slice(0, 5));
    const position = app.cube.facelets.value;
    app.guided.solveAsIs();
    expect(app.guided.course).toMatchObject({ phase: 'solve', facelets: position });
  });

  it('finds a new way to the same scramble when the cube is far off', async () => {
    const app = await open('guided-lost');
    await start(app);
    const target = app.guided.course.scrambled;
    app.turn([{ face: 'R', amount: 1 }, { face: 'D', amount: 1 }, { face: 'B', amount: 1 }, { face: 'L', amount: 1 }, { face: 'U', amount: 1 }, { face: 'F', amount: 1 }, { face: 'D', amount: 3 }]);
    await until(() => app.guided.course.phase === 'scramble' && !app.guided.course.isLost);
    expect(app.guided.course.scrambled).toBe(target);
    app.turn(app.guided.course.scramble!.remaining);
    expect(app.cube.facelets.value).toBe(target);
    expect(app.guided.course.phase).toBe('solve');
  });

  it('goes on after the page was loaded again, and on another page', async () => {
    const app = await open('guided-reload');
    const close = await start(app);
    await solve(app, 2);
    const done = app.guided.course.steps.length;
    expect(done).toBeGreaterThanOrEqual(2);
    close();
    app.guided.leaveGuided();
    app.showGuided();
    expect(app.guided.course.steps).toHaveLength(done);
    app.leavePage();

    const again = await open('guided-reload', app.storage);
    again.guided.resumeGuided();
    expect(again.guided.guidedRun.value).not.toBeNull();
    expect(again.guided.course.steps).toHaveLength(done);
    expect(again.guided.course.phase).toBe('solve');
  });

  it('has its scramble again after the page was loaded before the first turn', async () => {
    const app = await open('guided-reload-early');
    await start(app);
    const { scrambled } = app.guided.course;
    app.leavePage();

    const again = await open('guided-reload-early', app.storage);
    again.guided.resumeGuided();
    again.showGuided();
    // A turn may come while the way to the scramble isn't there yet.
    again.turn([{ face: 'R', amount: 1 }]);
    await until(() => !!again.guided.course.scramble);
    again.turn(again.guided.course.scramble!.remaining);
    expect(again.guided.course).toMatchObject({ phase: 'solve', facelets: scrambled });
  });

  it('ends only with the back after its result', async () => {
    const app = await open('guided-end');
    await start(app);
    await solve(app);
    await sleep(600);
    for (const face of ['L', 'R', 'F'] as const) {
      sign(app, face, 4);
      await sleep(350);
      expect(app.guided.guidedRun.value!.result, face).not.toBeNull();
    }
    sign(app, 'B', 4);
    await sleep(350);
    expect(app.guided.guidedRun.value).toBeNull();
  });

  it('has no recording if the app has missed some of the turns', async () => {
    const app = await open('guided-missed');
    const close = await start(app);
    await solve(app, 2);
    close();
    app.guided.leaveGuided();
    app.turn([{ face: 'R', amount: 1 }]);
    app.showGuided();
    await solve(app);
    expect(app.store.guided.value).toHaveLength(1);
    expect(app.store.guided.value[0].recording).toBeUndefined();
  });

  it('is set aside for a guest, who has their own', async () => {
    const app = await open('guided-guest');
    await start(app);
    await solve(app, 1);
    const { id } = app.guided.guidedRun.value!;
    app.store.enterGuest('Kim');
    expect(app.guided.guidedRun.value).toBeNull();
    app.guided.startGuided();
    await until(() => app.guided.course.phase === 'scramble');
    await app.store.leaveGuest();
    expect(app.guided.guidedRun.value!.id).toBe(id);
    expect(app.guided.course.steps.length).toBeGreaterThanOrEqual(1);
    expect(app.store.guided.value).toHaveLength(0);
  });

  it("isn't saved when the cube comes back solved", async () => {
    const app = await open('guided-solved-elsewhere');
    await start(app);
    await solve(app, 2);
    const { id } = app.guided.guidedRun.value!;
    // The same as a solved cube that connects again, or "Mark as solved".
    await app.cube.connect();
    expect(app.cube.facelets.value).toBe(SOLVED);
    await until(() => app.guided.course.phase === 'scramble');
    expect(app.store.guided.value).toHaveLength(0);
    expect(app.guided.guidedRun.value!.id).not.toBe(id);
    expect(app.guided.course.steps).toHaveLength(0);
  });

  it('keeps its scramble when the page appears again', async () => {
    const app = await open('guided-same-scramble');
    app.guided.startGuided();
    expect(app.guided.course.phase).toBe('idle');
    const close = app.showGuided();
    await until(() => app.guided.course.phase === 'scramble');
    app.turn(app.guided.course.scramble!.remaining.slice(0, 5));
    const { scramble, scrambled } = app.guided.course;
    close();
    app.guided.leaveGuided();
    app.showGuided();
    await sleep(400);
    expect(app.guided.course.scrambled).toBe(scrambled);
    expect(app.guided.course.scramble).toBe(scramble);
  });

  it('never runs next to another training', async () => {
    const app = await open('guided-alone');
    await start(app);
    app.cross.startCross();
    expect(app.guided.guidedRun.value).toBeNull();
    app.guided.startGuided();
    expect(app.cross.crossRun.value).toBeNull();
    app.tactics.startTactics();
    expect(app.guided.guidedRun.value).toBeNull();
  });
});
