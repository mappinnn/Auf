import { describe, expect, it, vi } from 'vitest';
import { SOLVED } from '../src/cube/model';
import { findRoute } from '../src/scramble/solver';
import type { Solve } from '../src/timer/stats';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

const solve = (time: number, change: Partial<Solve> = {}): Solve => ({ id: crypto.randomUUID(), date: new Date().toISOString(), time, penalty: 'none', scramble: '', turns: 60, ...change });

describe('a guest', () => {
  it('starts with nothing, and everything of the user is back afterwards', async () => {
    const { store } = await openTraining('guest-basic');
    await store.addSolve(solve(70_000));
    store.changeSettings({ goal: 45, crossLevel: 3 });
    store.enterGuest('  Kim ');
    expect(store.guest.value).toMatchObject({ name: 'Kim' });
    expect(store.solves.value).toEqual([]);
    expect(store.settings.value).toMatchObject({ goal: 45, crossLevel: 0 });

    await store.addSolve(solve(50_000));
    store.changeSettings({ goal: 90 });
    expect(store.ownData().solves).toHaveLength(1);
    expect(store.ownSettings().goal).toBe(45);
    expect(store.guestData().solves).toMatchObject([{ time: 50_000 }]);

    await store.leaveGuest();
    expect(store.guest.value).toBeNull();
    expect(store.solves.value).toMatchObject([{ time: 70_000 }]);
    expect(store.settings.value).toMatchObject({ goal: 45, crossLevel: 3 });
  });

  it('never gets into the stored data or a backup', async () => {
    const app = await openTraining('guest-stored');
    await app.store.addSolve(solve(70_000));
    app.store.enterGuest('Kim');
    await app.store.addSolve(solve(50_000));
    const { createBackup } = await import('../src/data/backup');
    expect(JSON.parse(createBackup()).solves).toMatchObject([{ time: 70_000 }]);
    // Another window doesn't know anything about them.
    const again = await openTraining('guest-stored');
    again.store.resumeGuest();
    expect(again.store.guest.value).toBeNull();
    expect(again.store.solves.value).toMatchObject([{ time: 70_000 }]);
  });

  it('stays when the page is loaded again', async () => {
    const app = await openTraining('guest-reload');
    await app.store.addSolve(solve(70_000));
    app.store.enterGuest('Kim');
    await app.store.addSolve(solve(50_000));
    const again = await openTraining('guest-reload', app.storage);
    again.store.resumeGuest();
    expect(again.store.guest.value!.name).toBe('Kim');
    expect(again.store.solves.value).toMatchObject([{ time: 50_000 }]);
    await again.store.leaveGuest();
    expect(again.store.solves.value).toMatchObject([{ time: 70_000 }]);
    const later = await openTraining('guest-reload', again.storage);
    later.store.resumeGuest();
    expect(later.store.guest.value).toBeNull();
  });

  it('leaves solves to the user that were theirs after all', async () => {
    const { store } = await openTraining('guest-keep');
    await store.addSolve(solve(70_000));
    store.enterGuest();
    const mine = solve(60_000);
    await store.addSolve(solve(50_000));
    await store.addSolve(mine);
    const result = await store.leaveGuest({ solves: [mine] });
    expect(result).toMatchObject({ solves: 1, isSaved: true });
    expect(store.solves.value.map(({ time }) => time)).toEqual([70_000, 60_000]);
    const { store: later } = await openTraining('guest-keep');
    expect(later.solves.value).toHaveLength(2);
  });

  it('can try the demo cube, and comes back from it', async () => {
    const { store, cube } = await openTraining('guest-demo');
    store.enterGuest('Kim');
    await store.addSolve(solve(50_000));
    cube.startDemo();
    expect(store.place.value).toBe('demo');
    expect(store.solves.value).toEqual([]);
    cube.disconnect();
    expect(store.place.value).toBe('guest');
    expect(store.solves.value).toHaveLength(1);
  });

  it('sets a running training aside', async () => {
    const app = await openTraining('guest-training');
    await app.cube.connect();
    app.cross.startCross();
    const run = app.cross.crossRun.value;
    app.store.enterGuest();
    expect(app.cross.crossRun.value).toBeNull();
    await app.store.leaveGuest();
    expect(app.cross.crossRun.value).toEqual(run);
  });

  it("doesn't make the user forget that they have seen the algorithm", async () => {
    const app = await openTraining('guest-revealed');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.training.trainCases(['pll-t']);
    app.show();
    await app.ready();
    app.training.reveal();
    app.store.enterGuest('Kim');
    await app.store.leaveGuest();
    await app.ready();
    app.turn(app.solution());
    expect(app.store.attempts.value).toHaveLength(1);
    expect(app.store.attempts.value[0].outcome).not.toBe('solved');
  });

  it('never gets a solve that somebody else has begun, nor the other way round', async () => {
    const app = await openTraining('guest-solve');
    const { receiver, session } = await import('../src/ui/timer');
    await app.cube.connect();
    const close = app.cube.receiveTurns(receiver);
    /** Scrambles the cube and begins to solve it. Returns the turns that are left. */
    const begin = async () => {
      await vi.waitFor(() => expect(session.phase).toBe('scrambling'), 8000);
      const way = [...session.tracker!.remaining];
      app.turn(way);
      expect(session.phase).toBe('ready');
      const back = findRoute(session.facelets, SOLVED);
      app.turn(back.slice(0, 2));
      expect(session.phase).toBe('solving');
      return back.slice(2);
    };

    let rest = await begin();
    app.store.enterGuest('Kim');
    await sleep();
    app.turn(rest);
    expect(app.store.solves.value).toEqual([]);

    rest = await begin();
    await app.store.leaveGuest();
    await sleep();
    app.turn(rest);
    expect(app.store.solves.value).toEqual([]);

    // The next one counts as usual.
    app.turn(await begin());
    expect(app.store.solves.value).toHaveLength(1);
    close();
  });

  it('gets the whole time to look at the cube', async () => {
    const app = await openTraining('guest-inspection');
    const { receiver, session } = await import('../src/ui/timer');
    await app.cube.connect();
    const close = app.cube.receiveTurns(receiver);
    await vi.waitFor(() => expect(session.phase).toBe('scrambling'), 8000);
    app.turn([...session.tracker!.remaining]);
    await sleep(400);
    expect(session.inspectionLeft).toBeLessThan(14_700);
    app.store.enterGuest();
    await sleep();
    expect(session).toMatchObject({ phase: 'ready' });
    expect(session.inspectionLeft).toBeGreaterThan(14_900);
    await sleep(400);
    await app.store.leaveGuest();
    await sleep();
    expect(session.inspectionLeft).toBeGreaterThan(14_900);
    close();
  });

  it('leaves no stuck training behind, whatever they trained on the same page', async () => {
    const app = await openTraining('guest-same-page');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    const until = async (check: () => boolean) => vi.waitFor(() => expect(check()).toBe(true), 4000);
    const { crossTrainer } = app.cross;
    const { course } = app.guided;
    const trainings = [
      { start: () => app.cross.startCross(), show: app.showCross, isReady: () => ['setup', 'plan'].includes(crossTrainer.phase) },
      { start: () => app.guided.startGuided(), show: app.showGuided, isReady: () => course.phase === 'scramble' },
      { start: () => app.tactics.startTactics(), show: app.showTactics, isReady: () => app.tactics.trainer.phase === 'try' },
      { start: () => app.training.trainCases(['oll2-sune']), show: () => (app.show(), app.hide), isReady: () => app.drill.phase === 'case' },
    ];
    for (const { start, show, isReady } of trainings) {
      start();
      const close = show();
      await until(isReady);
      app.store.enterGuest('Kim');
      start();
      await until(isReady);
      await app.store.leaveGuest();
      await until(isReady);
      close();
    }
  });

  it('can have a name of two words', async () => {
    const { store } = await openTraining('guest-name');
    store.enterGuest();
    for (const typed of ['Anna', 'Anna ', 'Anna L']) {
      store.renameGuest(typed);
      expect(store.guest.value!.name).toBe(typed);
    }
  });
});

describe('the demo cube', () => {
  it('makes room for the real cube, so that its solves are saved', async () => {
    const { store, cube } = await openTraining('demo-then-real');
    cube.startDemo();
    expect(store.isDemo.value).toBe(true);
    await cube.connect();
    expect(cube.cube.value).toMatchObject({ isDemo: false });
    expect(store.isDemo.value).toBe(false);
    await store.addSolve(solve(40_000));
    const again = await openTraining('demo-then-real');
    expect(again.store.solves.value).toMatchObject([{ time: 40_000 }]);
  });

  it('is not the same as letting go of the real cube', async () => {
    const { cube } = await openTraining('demo-disconnect');
    cube.startDemo();
    cube.disconnect();
    expect(cube.isReleased.value).toBe(false);
    await cube.connect();
    cube.disconnect();
    expect(cube.isReleased.value).toBe(true);
    await cube.connect();
    expect(cube.isReleased.value).toBe(false);
  });
});
