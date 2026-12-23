import { Euler, Quaternion } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { caseById, topTurnsBefore } from '../src/algs/library';
import { holdMap, type Hold } from '../src/cube/geometry';
import { parseAlg, resolve } from '../src/cube/notation';
import { applyTurn, SOLVED } from '../src/cube/model';
import { heldWays } from '../src/train/grip';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

const angle = (degrees: number) => (degrees * Math.PI) / 180;
/** How the pictures show the cube: yellow on top and green in front. */
const PICTURE: Hold = { up: 'D', front: 'F' };

const realNow = performance.now.bind(performance);
let passed = 0;
beforeEach(() => {
  passed = 0;
  performance.now = () => realNow() + passed;
});
afterEach(() => void (performance.now = realNow));

/** Somebody with a cube that has a sensor. They train cases on the screen or whole last layers, or review 2-look OLL. */
async function openWithPerson(name: string, ids: string[] | 'two' | 'full' | 'review', drift = 0) {
  const app = await openTraining(`hold-${name}`);
  app.store.changeSettings({ setup: 'screen', trainAnyAngle: false, basicGrip: false });
  await app.cube.connect();
  app.goTo(ids === 'review' ? 'review' : 'train');
  if (ids === 'review') {
    app.store.changeSettings({ deck: ['oll2'] });
    app.training.startReview();
  } else if (typeof ids === 'string') app.training.trainLayers(ids);
  else app.training.trainCases(ids);
  app.show();
  await app.ready();
  let held = PICTURE;
  let atStart = PICTURE;
  let picture = PICTURE;
  let leaning = 0;
  const feel = () => app.hold(held, new Quaternion().setFromEuler(new Euler(0, angle((drift * passed) / 1000), 0)), new Quaternion().setFromEuler(new Euler(angle(leaning), 0, 0)));
  const person = {
    app,
    holdLike(hold: Hold) {
      held = hold;
      feel();
    },
    /** Tilts the front of the cube up, as people do who look at it. */
    lean(degrees: number) {
      leaning = -degrees;
      feel();
    },
    wait(milliseconds: number) {
      passed += milliseconds;
      feel();
    },
    /** Looks at the case and is about to begin. */
    getReady(hold: Hold | null, pause = 1500) {
      person.wait(pause);
      if (hold) person.holdLike(hold);
      person.wait(pause);
      atStart = held;
      picture = app.drill.hold;
    },
    /** Turns the whole cube and begins at once, so the sensor hasn't told yet. */
    turnBack(hold: Hold) {
      held = atStart = hold;
    },
    /** The layer that the last turn has moved on the screen. */
    seen: () => holdMap(picture).toHolder[app.drill.lastTurn!.face],
    /** Returns the turns that looked like another layer than the one in the hand. */
    turn(alg: string): string[] {
      const wrong: string[] = [];
      for (const move of parseAlg(alg)) {
        const { turns, hold } = resolve([move], held);
        for (const turn of turns) {
          app.turn([turn]);
          passed += 100;
          const layer = person.seen();
          const inHand = holdMap(atStart).toHolder[turn.face];
          if (layer !== inHand) wrong.push(`${inHand} looks like ${layer}`);
        }
        // The sensor tells a little later than the turn.
        passed += 60;
        person.holdLike(hold);
      }
      return wrong;
    },
    current: () => app.drill.task!.item,
    async next() {
      person.wait(800);
      person.turn('U2');
      await app.ready();
    },
  };
  feel();
  return person;
}

describe('the cube on the screen', () => {
  it('turns like the one in the hand after the cube was turned back', async () => {
    const person = await openWithPerson('back', ['oll2-sune', 'oll2-l', 'oll2-antisune', 'oll2-dot']);
    // All of these end with another side in front or on top.
    const algs: Record<string, string> = { 'oll2-sune': "y' R' U2 R U R' U R", 'oll2-antisune': "y L' U' L U' L' U2 L", 'oll2-l': "F R' F' r U R U' r'", 'oll2-dot': "F R U R' U' F' f R U R' U' f'" };
    for (let i = 0; i < 16; i++) {
      person.getReady(PICTURE);
      const { id, stage } = person.current();
      const amount = topTurnsBefore(person.app.drill.facelets, parseAlg(algs[id]), PICTURE, stage)!;
      expect([id, person.turn(['', 'U ', 'U2 ', "U' "][amount] + algs[id])]).toEqual([id, []]);
      expect(person.app.training.isWaiting()).toBe(true);
      await person.next();
    }
  });

  it.each([true, false])('turns like the one in the hand after a try that was broken off between two slices (turned back: %s)', async (isTurnedBack) => {
    for (const broken of ["M'", "M' U M2", 'M U', "M2 U M2 U M'"]) {
      const person = await openWithPerson(`broken-${broken}-${isTurnedBack}`, ['pll2-z', 'pll2-h']);
      const solve = () => person.turn(person.current().algs[0]);
      person.getReady(PICTURE);
      expect(solve()).toEqual([]);
      await person.next();
      person.getReady(PICTURE);
      person.turn(broken);
      person.turn('D D D D');
      await person.app.ready();
      expect(person.app.drill.started).toBe(false);
      // The middle has turned along, so now another colour is on top.
      person.getReady(isTurnedBack ? PICTURE : null);
      expect([broken, person.turn("U U'"), solve()]).toEqual([broken, [], []]);
      expect(person.app.training.isWaiting()).toBe(true);
    }
  });

  it('is not fooled by another algorithm than the one for the case', async () => {
    const person = await openWithPerson('other', ['pll2-z', 'pll2-ua', 'pll2-ub']);
    for (let i = 0; i < 6; i++) {
      person.getReady(PICTURE);
      expect(person.turn(caseById('pll2-h')!.algs[0])).toEqual([]);
      person.turn('D D D D');
      await person.app.ready();
      person.getReady(PICTURE);
      person.turn(person.current().algs[0]);
      await person.next();
    }
  });

  it('stays right for a long time, although the sensor drifts away', async () => {
    const person = await openWithPerson('drift', ['pll2-z', 'pll2-h', 'pll2-ua'], 0.5);
    for (let i = 0; i < 60; i++) {
      person.getReady(PICTURE);
      person.wait(8000);
      expect([i, person.turn(person.current().algs[0])]).toEqual([i, []]);
      await person.next();
    }
    // By now, it is off by more than the side that is in front.
    expect((passed / 1000) * 0.5).toBeGreaterThan(180);
  });

  it.each([true, false])('turns like the one in the hand in whole last layers (turned back: %s)', async (isTurnedBack) => {
    const person = await openWithPerson(`layers-${isTurnedBack}`, 'two');
    const { drill } = person.app;
    for (let i = 0; i < 40; i++) {
      await person.app.ready();
      if (drill.phase === 'case') {
        // Some cases are known at once.
        person.getReady(isTurnedBack ? PICTURE : null, i % 2 ? 1500 : 250);
        const { algs, stage, id } = person.current();
        const amount = topTurnsBefore(drill.facelets, parseAlg(algs[0]), drill.hold, stage)!;
        expect([i, id, person.turn(['', 'U ', 'U2 ', "U' "][amount] + algs[0])]).toEqual([i, id, []]);
      }
      if (drill.phase === 'finish') {
        person.getReady(isTurnedBack ? PICTURE : null);
        const amount = ([1, 2, 3] as const).find((turns) => applyTurn(drill.facelets, { face: drill.hold.up, amount: turns }) === SOLVED)!;
        person.turn(['', 'U', 'U2', "U'"][amount]);
      }
      if (person.app.training.isWaiting()) await person.next();
    }
  });

  it.each(['x', "x'", 'z', "z'", 'y', 'x2'])('understands somebody who has looked at the cube from another side (%s) and turns it back right before the first turn', async (rotation) => {
    const person = await openWithPerson(`back-${rotation}`, ['pll2-headlights', 'pll2-ua']);
    const tipped = resolve(parseAlg(rotation), PICTURE).hold;
    for (let i = 0; i < 6; i++) {
      person.getReady(PICTURE);
      expect(person.turn(person.current().algs[0])).toEqual([]);
      person.holdLike(tipped);
      await person.next();
      person.getReady(null);
      person.turnBack(PICTURE);
      person.turn('U');
      expect(person.seen()).toBe('U');
      expect([person.turn("U'"), person.turn(person.current().algs[0])]).toEqual([[], []]);
      expect(person.app.training.isWaiting()).toBe(true);
      await person.next();
    }
  });

  it('does not take a single start from another side for a habit', async () => {
    const person = await openWithPerson('once', ['oll2-t', 'oll2-line']);
    for (const hold of [PICTURE, PICTURE, { up: 'D', front: 'L' }, PICTURE, PICTURE] as Hold[]) {
      person.getReady(hold);
      const wrong = person.turn(person.current().algs[0]);
      if (hold === PICTURE) expect(wrong).toEqual([]);
      await person.next();
    }
  });

  it('follows somebody who starts to hold the cube in another way', async () => {
    const person = await openWithPerson('other-way', ['oll2-t', 'oll2-line']);
    for (const hold of [PICTURE, { up: 'R', front: 'B' }, { up: 'D', front: 'L' }] as Hold[]) {
      // The first time, it could also be a look at the case from another side.
      person.getReady(hold);
      person.turn(person.current().algs[0]);
      expect(person.app.training.isWaiting()).toBe(true);
      await person.next();
      for (let i = 0; i < 2; i++) {
        person.getReady(hold);
        expect(person.turn(person.current().algs[0])).toEqual([]);
        await person.next();
      }
    }
  });
});

describe('between two cases of a review', () => {
  it.each([0, 30, 60])('the turns mean the same when the cube leans by %s degrees', async (degrees) => {
    const person = await openWithPerson(`lean-${degrees}`, 'review');
    const { training } = person.app;
    for (let i = 0; i < 5; i++) {
      person.lean(0);
      person.getReady(PICTURE);
      const { algs, stage } = person.current();
      const amount = topTurnsBefore(person.app.drill.facelets, parseAlg(algs[0]), PICTURE, stage)!;
      expect(person.turn(['', 'U ', 'U2 ', "U' "][amount] + algs[0])).toEqual([]);
      const answer = training.lastAnswer.value!.attempt;
      person.wait(500);
      person.holdLike(PICTURE);
      person.lean(degrees);
      person.wait(500);
      // At first, the app may not know the sides yet.
      if (i > 0) {
        person.turn('R2');
        await sleep(320);
        expect(training.lastAnswer.value!.attempt.grade).toBe('easy');
        person.wait(500);
      }
      person.turn('U2');
      await person.app.ready();
      expect(training.isWaiting()).toBe(false);
      if (i > 0) expect(person.app.store.attempts.value.find(({ id }) => id === answer.id)!.grade).toBe('easy');
    }
  });
});

it('takes the grade from the cube even if the very first case was a one-handed one from the other side', async () => {
  const person = await openWithPerson('one-handed', 'review');
  const { app } = person;
  // The user's algorithm for the case isn't among those that the app knows.
  while (person.current().id !== 'oll2-antisune') {
    app.training.skip();
    await app.ready();
  }
  person.getReady(PICTURE);
  const amount = topTurnsBefore(app.drill.facelets, parseAlg("L' U' L U' L' U2 L"), PICTURE, person.current().stage)!;
  person.turn(['', 'U ', 'U2 ', "U' "][amount] + "L' U' L U' L' U2 L");
  expect(app.training.isWaiting()).toBe(true);
  person.wait(900);
  person.turn('R2');
  person.wait(200);
  await sleep(320);
  expect(app.training.lastAnswer.value!.attempt.grade).toBe('easy');
});

it('is not misled by a sensor that was late in the very first case', async () => {
  const person = await openWithPerson('first', ['oll2-dot']);
  // At the end of the algorithm, the sensor still tells the same as before the first turn.
  person.getReady({ up: 'R', front: 'F' });
  person.turnBack(PICTURE);
  person.turn(person.current().algs[0]);
  for (let i = 0; i < 10; i++) person.wait(100);
  expect([PICTURE, null]).toContainEqual(person.app.heldBySensor());
});

it('finds all ways in which an algorithm can have been turned', () => {
  const ways = (alg: string) => heldWays(resolve(parseAlg(alg), PICTURE).turns, [alg]);
  expect(ways("F R U R' U' F'")).toEqual([{ before: PICTURE, after: PICTURE, isClear: true, isSteady: true, isTipped: false }]);
  // From the back, it's the same.
  expect(ways('M2 U M2 U2 M2 U M2').map(({ before }) => before)).toContainEqual({ up: 'D', front: 'B' });
  // A last wide turn may have been done with the other side.
  const [first, second] = ways("F R' F' r U R U' r'");
  expect([first.before, second.before]).toEqual([PICTURE, PICTURE]);
  expect(first.after).not.toEqual(second.after);
  expect([first.isSteady, second.isSteady]).toEqual([false, false]);
  expect([first.isTipped, second.isTipped]).toEqual([false, true]);
  expect(heldWays(resolve(parseAlg("R U R'"), PICTURE).turns, ["F R U R' U' F'"])).toEqual([]);
});
