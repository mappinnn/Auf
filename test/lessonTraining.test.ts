import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETS } from '../src/algs/library';
import { FACES, type Face } from '../src/cube/geometry';
import { resolve } from '../src/cube/notation';
import type { Turn } from '../src/cube/model';
import { openTraining } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'], shouldAdvanceTime: true }));
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Longer than the end of a run stays on the screen. */
const PAUSE = 700;

/** Lessons on their page, with somebody who learns. */
async function open(name: string, ids: string[], storage?: Map<string, string>) {
  const app = await openTraining(`lesson-${name}`, storage);
  const page = await import('../src/ui/lesson');
  const { drill } = page;
  // With the storage of an earlier page, it goes on by itself.
  if (storage) page.resumeLesson();
  await app.cube.connect();
  if (!storage) page.learnCases(ids);
  const show = () => {
    const stop = app.cube.receiveTurns(page.lessonReceiver);
    return () => (stop(), page.leaveLesson());
  };
  const now = () => page.lessonRun.value!;
  const turn = (face: Face, amount: 1 | 3 = 1) => {
    const side = FACES.find((one) => drill.seen({ face: one, amount: 1 }).face === face)!;
    app.turn([{ face: side, amount }], 0);
  };
  const sign = async (face: Face, count: number) => {
    for (let i = 0; i < count; i++) {
      turn(face);
      await wait(110);
    }
    await wait(350);
  };
  /** The turns of a run as somebody does them who knows the algorithm, no matter what the app shows. */
  const turns = (): Turn[] => resolve(now().lesson.moves, { up: 'D', front: 'F' }).turns;
  const run = async (list = turns(), ms = 60) => {
    for (const one of list) {
      app.turn([one], 0);
      await wait(ms);
    }
  };
  return { app, page, drill, now, turn, sign, turns, run, show, leave: show() };
}

describe('learning an algorithm in parts', () => {
  it('works for every algorithm', async () => {
    const ids = SETS.flatMap(({ cases }) => cases.map(({ id }) => id));
    const { app, page, now, run, sign } = await open('all', ids);
    for (let i = 0; i < ids.length; i++) {
      expect(page.currentCase().id).toBe(ids[i]);
      const { parts } = now().lesson;
      for (let part = 0; part < parts.length; part++) {
        const { times } = now().lesson;
        for (let n = 0; n <= times; n++) {
          expect(now().lesson, ids[i]).toMatchObject({ part, isShown: n === 0, right: Math.max(0, n - 1), isKnown: false });
          await run();
          expect(now().last, ids[i]).toBe('right');
          // Some begin the next run at once.
          if ((i + n) % 2) await wait(PAUSE);
        }
        expect(page.isWaiting()).toBe(true);
        await wait(450);
        await sign('U', 2);
      }
    }
    expect(page.lessonRun.value).toBeNull();
    expect(app.training.run.value).toMatchObject({ mode: 'train', cases: ids });
    // Learning is no test, so nothing of it counts.
    expect(app.store.attempts.value).toEqual([]);
  }, 60_000);

  it('shows a pair with a grey last layer until the lesson is left', async () => {
    const { app, page, run, now, leave } = await open('grey', ['f2l-1', 'pll-t']);
    const look = vi.spyOn(app.cube.liveView().view, 'highlight');
    await run();
    await wait(PAUSE);
    expect(now().last).toBe('right');
    expect(look.mock.calls.length).toBeGreaterThan(0);
    for (const [pieces] of look.mock.calls) {
      expect(pieces).toHaveLength(12);
      expect(pieces!.flat()).not.toContain('D');
    }
    leave();
    expect(look.mock.lastCall![0]).toBeNull();
    page.endLessons();
    page.learnCases(['pll-t']);
    app.cube.receiveTurns(page.lessonReceiver);
    await run();
    expect(look.mock.lastCall![0]).toBeNull();
  });

  it('helps after a wrong turn, but only somebody who needs it', async () => {
    const { app, now, run, turns, turn, drill } = await open('wrong', ['pll-t']);
    await run();
    await wait(PAUSE);
    // Noticed at once and taken back: still from memory.
    await run(turns().slice(0, 2));
    turn('B');
    await wait(200);
    turn('B', 3);
    await wait(2000);
    expect(drill.revealed).toBe(false);
    await run(turns().slice(2));
    expect(now()).toMatchObject({ last: 'right' });
    expect(now().lesson.right).toBe(1);
    await wait(PAUSE);

    await run(turns().slice(0, 2));
    turn('B');
    await wait(1000);
    expect(drill.revealed).toBe(true);
    app.turn(drill.guide!.fix, 0);
    await run(turns().slice(2));
    expect(now()).toMatchObject({ last: 'helped' });
    expect(now().lesson).toMatchObject({ right: 0, isShown: false });
  });

  it('begins the run again when somebody is lost', async () => {
    const { now, run, turns, turn, drill } = await open('lost', ['pll-t']);
    await run();
    await wait(PAUSE);
    await run(turns().slice(0, 1));
    for (const face of ['B', 'U', 'F', 'B', 'L', 'D', 'F', 'L', 'U'] as Face[]) {
      turn(face);
      await wait(80);
    }
    await wait(1000);
    expect(now().last).toBe('wrong');
    expect(drill.started).toBe(false);
    await run();
    expect(now().last).toBe('right');
  });

  it('is controlled with the cube', async () => {
    const { app, page, now, run, sign, drill } = await open('signs', ['pll-t', 'pll-h']);
    await run();
    await wait(PAUSE);
    await sign('L', 4);
    expect(drill.revealed).toBe(true);
    await run();
    expect(now().last).toBe('helped');
    await wait(PAUSE);
    await run((await import('../src/cube/notation')).resolve(now().lesson.moves.slice(0, 2), { up: 'D', front: 'F' }).turns);
    await sign('D', 4);
    expect(now().last).toBe('wrong');
    expect(drill.started).toBe(false);
    expect(now().lesson.isShown).toBe(true);
    // Whoever knows a part already goes on.
    await sign('R', 4);
    expect(now().lesson).toMatchObject({ part: 1, isShown: true });
    for (let i = 0; i < 3; i++) {
      await run();
      await wait(PAUSE);
    }
    expect(page.isWaiting()).toBe(true);
    await sign('D', 2);
    expect(now().lesson).toMatchObject({ part: 1, isKnown: false, right: now().lesson.times - 1 });
    await run();
    await wait(PAUSE);
    expect(page.isWaiting()).toBe(true);
    // One turn alone means nothing.
    await sign('U', 1);
    expect(page.isWaiting()).toBe(true);
    await sign('B', 4);
    expect(page.lessonRun.value).toBeNull();
    expect(app.training.run.value).toBeNull();
  });

  it('goes on after a break, without the cube, and never mixes with a guest', async () => {
    const { app, page, now, run, sign, show, leave, drill } = await open('break', ['pll-t']);
    for (let i = 0; i < 3; i++) {
      await run();
      await wait(PAUSE);
    }
    await sign('U', 2);
    expect(now().lesson.part).toBe(1);
    leave();
    expect(drill.phase).toBe('idle');
    show();
    expect(now().lesson.part).toBe(1);
    expect(drill.phase).toBe('case');

    await app.cube.cube.value!.disconnect();
    await app.cube.connect();
    await wait(10);
    expect(drill.phase).toBe('case');
    await run();
    expect(now()).toMatchObject({ last: 'right' });

    app.store.enterGuest('Kim');
    await wait(10);
    expect(page.lessonRun.value).toBeNull();
    await app.store.leaveGuest();
    await wait(10);
    expect(now().lesson).toMatchObject({ part: 1, isShown: false });
    app.cross.startCross();
    expect(page.lessonRun.value).toBeNull();
  });

  it('goes on after the page was loaded again', async () => {
    const ids = ['pll-t', 'pll-ua', 'pll-h'];
    const { app, page, now, run, sign } = await open('reload', ids);
    page.next();
    await run();
    await wait(PAUSE);
    await run();
    await wait(PAUSE);
    const { start, lesson } = now();
    expect(lesson).toMatchObject({ part: 1, isShown: false, right: 1 });
    app.leavePage();

    const again = await open('reload', ids, app.storage);
    expect(again.now()).toMatchObject({ cases: ids, at: 0, start });
    expect(again.now().lesson).toMatchObject({ part: 1, isShown: false, right: 1, parts: lesson.parts });
    expect(again.drill.phase).toBe('case');
    await again.run();
    await wait(PAUSE);
    expect(again.page.isWaiting()).toBe(true);
    await again.sign('U', 2);
    expect(again.now().lesson.part).toBe(2);
    again.page.endLessons();
    again.app.leavePage();
    expect((await open('reload', ids, app.storage)).page.lessonRun.value).toBeNull();
    void sign;
  });

  it('says so when something else takes its place', async () => {
    const { app, page, run } = await open('replaced', ['pll-t']);
    const parts = await import('../src/ui/parts');
    app.cross.startCross();
    expect(parts.message.value).toBeNull();
    page.learnCases(['pll-t']);
    await run();
    await wait(PAUSE);
    app.cross.startCross();
    expect(parts.message.value?.text).toBe('This replaces your lesson for Full PLL T.');
    // At the end, training goes on with what was learned.
    parts.hush();
    page.learnCases(['pll-t']);
    for (let i = 0; i < 5 && page.lessonRun.value; i++) {
      await run();
      await wait(PAUSE);
      page.next();
    }
    expect(app.training.run.value?.cases).toEqual(['pll-t']);
    expect(parts.message.value).toBeNull();
  });

  it('works without the basic grip as well', async () => {
    const ids = ['oll-28', 'oll2-t', 'pll-t', 'pll-ua'];
    const { app, page, now, run } = await open('grip', ids);
    app.store.changeSettings({ basicGrip: false });
    page.learnCases(ids);
    for (const id of ids) {
      expect(page.currentCase().id).toBe(id);
      const { length } = now().lesson.parts;
      for (let part = 0; part < length; part++) {
        for (let n = 0, { times } = now().lesson; n <= times; n++) {
          await run();
          expect(now().last, id).toBe('right');
          await wait(PAUSE);
        }
        page.next();
      }
    }
  });
});
