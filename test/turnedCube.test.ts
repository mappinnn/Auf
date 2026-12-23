import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crossLength } from '../src/cross/table';
import { holdMap, type Face, type Hold } from '../src/cube/geometry';
import type { Turn } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

const realNow = performance.now.bind(performance);
let passed = 0;
beforeEach(() => {
  passed = 0;
  performance.now = () => realNow() + passed;
});
afterEach(() => void (performance.now = realNow));

/** Somebody whose cube has a sensor, which tells ten times a second how they hold it. */
async function openWithHands(name: string) {
  const app = await openTraining(`turned-${name}`);
  app.store.changeSettings({ basicGrip: false });
  await app.cube.connect();
  let held: Hold = { up: 'U', front: 'F' };
  const hands = {
    app,
    rest(milliseconds = 1000) {
      for (let i = 0; i < milliseconds; i += 100) {
        passed += 100;
        app.hold(held);
      }
    },
    take(hold: Hold) {
      held = hold;
      hands.rest();
    },
    turnCube(rotation: string) {
      hands.take(resolve(parseAlg(rotation), held).hold);
    },
    follow(turns: Turn[]) {
      for (const turn of turns) {
        app.turn([turn]);
        hands.rest(200);
      }
    },
    sign(face: Face, count: number) {
      const real = holdMap(held).toCube[face];
      for (let i = 0; i < count; i++) {
        app.turn([{ face: real, amount: 1 }]);
        hands.rest(100);
      }
    },
    /** Turns that tell what comes next. */
    async ask(face: Face) {
      hands.rest();
      hands.sign(face, 2);
      await sleep(320);
    },
  };
  return hands;
}

const ROTATIONS = ['y', "y'", 'y2'];

describe('signs with a cube that was turned as a whole', () => {
  it.each(ROTATIONS)('mean the same for a cross (%s)', async (rotation) => {
    const hands = await openWithHands(`cross-${rotation}`);
    const { cross } = hands.app;
    const { crossTrainer: trainer } = cross;
    cross.startCross();
    hands.app.showCross();
    const setUp = () => {
      hands.take(trainer.hold);
      if (trainer.phase === 'setup') hands.follow(trainer.tracker!.remaining);
      expect(trainer.phase).toBe('plan');
      hands.turnCube(rotation);
    };
    setUp();
    const { start } = cross.crossRun.value!;
    hands.sign('L', 4);
    expect([trainer.revealed, cross.crossRun.value!.start]).toEqual([true, start]);
    hands.sign('R', 4);
    expect(cross.crossRun.value!.start).not.toBe(start);
    await sleep(320);
    setUp();
    hands.follow(trainer.best);
    expect(cross.crossRun.value).toMatchObject({ isDone: true });
    const done = cross.crossRun.value!.start!;
    await hands.ask('D');
    expect(cross.crossRun.value).toMatchObject({ isDone: false, isRepeat: true });
    expect(crossLength(cross.crossRun.value!.start!, trainer.cross)).toBe(crossLength(done, trainer.cross));
    setUp();
    hands.follow(trainer.best);
    await hands.ask('U');
    expect(cross.crossRun.value).toMatchObject({ isDone: false, isRepeat: false });
  });

  it.each(ROTATIONS)('mean the same for a tactic (%s)', async (rotation) => {
    const hands = await openWithHands(`tactics-${rotation}`);
    const { tactics } = hands.app;
    const { trainer } = tactics;
    const ready = async () => {
      await expect.poll(() => trainer.phase).toBe('try');
      hands.take(trainer.hold);
    };
    tactics.startTactics();
    hands.app.showTactics();
    // Before the first turns, nothing tells where somebody sits.
    for (let i = 0; i < 2; i++) {
      await ready();
      hands.follow(trainer.puzzle!.solutions[0]);
      hands.turnCube(rotation);
      await hands.ask('U');
    }
    await ready();
    const { puzzle } = trainer;
    hands.turnCube(rotation);
    hands.sign('R', 4);
    await expect.poll(() => trainer.puzzle).not.toBe(puzzle);
    await ready();
    hands.turnCube(rotation);
    hands.sign('L', 4);
    expect(trainer.way).not.toBeNull();
  });
});

it('brings the cube back if the hand goes on after a cross has started over', async () => {
  const hands = await openWithHands('left-over');
  const { cross } = hands.app;
  const { crossTrainer: trainer } = cross;
  cross.startCross();
  hands.app.showCross();
  hands.take(trainer.hold);
  if (trainer.phase === 'setup') hands.follow(trainer.tracker!.remaining);
  hands.sign('D', 5);
  expect(trainer.phase).toBe('setup');
  hands.follow(trainer.tracker!.remaining);
  expect(trainer.phase).toBe('plan');
});
