import { Euler, Quaternion } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { caseById, SETS, topTurnsBefore } from '../src/algs/library';
import { HOLDS, holdMap, type Face, type Hold } from '../src/cube/geometry';
import { applyTurns, type Turn } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { isReached } from '../src/cube/stages';
import { readSettings } from '../src/data/records';
import { randomTarget, topTurn } from '../src/train/setup';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

/** Yellow on top and green in front, as the pictures show it for a white cross. */
const BASIC: Hold = { up: 'D', front: 'F' };
const pick = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)];

/** Somebody who goes back to the basic grip every time, with a sensor that tells anything but that. */
async function openWithBasicGrip(name: string, hasSensor = true) {
  const app = await openTraining(`basic-${name}`);
  await app.cube.connect();
  const confuse = () => {
    if (hasSensor) app.hold(pick(HOLDS), new Quaternion().setFromEuler(new Euler(0, Math.random() * 6, 0)));
  };
  const turn = (turns: Turn[]) => {
    for (const one of turns) {
      confuse();
      app.turn([one]);
    }
  };
  return {
    app,
    turn,
    sign: (face: Face, count: number) => turn(Array.from({ length: count }, () => ({ face: holdMap(BASIC).toCube[face], amount: 1 as const }))),
    /** Solves the case, with an own algorithm if there is one. */
    solve(own?: string) {
      const { item } = app.drill.task!;
      const moves = parseAlg(own ?? item.algs[0]);
      const amount = topTurnsBefore(app.drill.facelets, moves, BASIC, item.stage)!;
      const top: Turn[] = amount ? [{ face: BASIC.up, amount: amount as Turn['amount'] }] : [];
      turn([...top, ...resolve(moves, BASIC).turns]);
    },
  };
}

it('is on until the user switches it off', () => {
  expect(readSettings({}).basicGrip).toBe(true);
  expect(readSettings({ basicGrip: false }).basicGrip).toBe(false);
});

describe('the basic grip', () => {
  it.each([true, false])('counts from the very first case on, whatever the sensor says (sensor: %s)', async (hasSensor) => {
    const { app, solve, sign, turn } = await openWithBasicGrip(`cases-${hasSensor}`, hasSensor);
    app.store.changeSettings({ setup: 'screen', trainAnyAngle: true });
    app.goTo('train');
    // With the left hand, from the side, with wide turns and with turns of the middle.
    const own: Record<string, string> = { 'oll2-antisune': "L' U' L U' L' U2 L", 'oll2-l': "x R' U R D' R' U' R D x'" };
    app.training.trainCases(['oll2-antisune', 'oll2-l', 'oll2-t', 'oll2-dot', 'pll2-h', 'pll2-ua']);
    app.show();
    for (let i = 0; i < 24; i++) {
      await app.ready();
      const { task } = app.drill;
      const { id } = task!.item;
      expect(app.drill.knowsSides).toBe(true);
      expect(app.drill.hold).toEqual(BASIC);
      if (i % 4 === 1) {
        sign('L', 4);
        expect(app.drill.revealed).toBe(true);
      }
      if (i % 4 === 2) {
        turn(resolve(parseAlg("R U R'"), BASIC).turns);
        sign('D', 4);
        expect([app.drill.task!.item.id, app.drill.started]).toEqual([id, false]);
        await sleep(320);
      }
      if (i % 4 === 3) {
        sign('R', 4);
        expect(app.drill.task).not.toBe(task);
        await sleep(320);
        continue;
      }
      const before = app.drill.facelets;
      const top = holdMap(BASIC).toCube.U;
      turn([{ face: top, amount: 1 }]);
      expect(app.drill.lastTurn).toEqual({ face: top, amount: 1 });
      turn([{ face: top, amount: 3 }]);
      expect(app.drill.facelets).toBe(before);
      solve(own[id]);
      expect([id, app.training.isWaiting()]).toEqual([id, true]);
      sign(i % 8 === 0 ? 'D' : 'U', 2);
      expect(app.training.isWaiting()).toBe(false);
      await sleep(320);
    }
  });

  it('takes every grade of a review as it is meant', async () => {
    const { app, solve, sign } = await openWithBasicGrip('review');
    app.store.changeSettings({ setup: 'screen', deck: ['oll2'] });
    app.goTo('review');
    app.training.startReview();
    app.show();
    for (const [face, grade] of [['R', 'easy'], ['L', 'hard'], ['F', 'good'], ['D', 'again'], ['R', 'easy']] as const) {
      await app.ready();
      solve();
      expect(app.training.isWaiting()).toBe(true);
      await sleep(450);
      sign(face, 2);
      await sleep(350);
      expect(app.training.lastAnswer.value!.attempt.grade).toBe(grade);
      sign('U', 2);
      expect(app.training.isWaiting()).toBe(false);
      await sleep(320);
    }
  });

  it('is the same again after an algorithm that ends with the cube turned', async () => {
    const turned = ['pll-aa', 'pll-ab', 'pll-e', 'pll-gb', 'pll-gd', 'pll-v', 'pll-y', 'pll-f', 'pll-ra', 'pll-rb'].filter((id) => {
      const { up, front } = resolve(parseAlg(caseById(id)!.algs[0]), BASIC).hold;
      return up !== BASIC.up || front !== BASIC.front;
    });
    expect(turned.length).toBeGreaterThan(0);
    const { app, solve, sign } = await openWithBasicGrip('turned');
    app.store.changeSettings({ setup: 'screen' });
    app.goTo('train');
    app.training.trainCases(turned);
    app.show();
    for (let i = 0; i < 6; i++) {
      await app.ready();
      expect(app.drill.hold).toEqual(BASIC);
      solve();
      expect(app.training.isWaiting()).toBe(true);
      expect(app.drill.hold).toEqual(BASIC);
      sign('U', 2);
      expect(app.training.isWaiting()).toBe(false);
      await sleep(320);
    }
  });

  it('counts for cases that are set up on the real cube', async () => {
    const { app, turn, solve, sign } = await openWithBasicGrip('real-cube');
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'oll2-t', 'pll2-ua']);
    app.show();
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 100 && app.drill.phase !== 'case'; k++) {
        await sleep();
        if (app.drill.phase === 'setup') turn(app.drill.setup!.current.remaining);
      }
      expect(app.drill.hold).toEqual(BASIC);
      const { task } = app.drill;
      if (i === 2) {
        sign('R', 4);
        expect(app.drill.task).not.toBe(task);
        continue;
      }
      solve();
      expect(app.training.isWaiting()).toBe(true);
      await sleep(1050);
      sign('U', 2);
      await sleep(350);
      expect(app.training.isWaiting()).toBe(false);
    }
  });

  it('counts for whole last layers', async () => {
    const { app, turn, solve, sign } = await openWithBasicGrip('layers');
    app.store.changeSettings({ setup: 'screen' });
    app.goTo('train');
    app.training.trainLayers('full');
    app.show();
    for (let i = 0; i < 8; i++) {
      await app.ready();
      for (let k = 0; k < 4 && app.drill.phase === 'case'; k++) {
        expect(app.drill.hold).toEqual(BASIC);
        solve();
      }
      for (let k = 0; k < 4 && app.drill.phase === 'finish'; k++) turn([{ face: BASIC.up, amount: 1 }]);
      expect(app.training.isWaiting()).toBe(true);
      await sleep(450);
      sign('U', 2);
      await sleep(350);
      expect(app.training.isWaiting()).toBe(false);
    }
  });

  it('lines up the top even if the last algorithm has tipped the cube over', async () => {
    const { app, turn, solve } = await openWithBasicGrip('tipped');
    app.store.changeSettings({ setup: 'screen' });
    app.goTo('train');
    app.training.trainLayers('full');
    app.show();
    let tried = 0;
    for (let i = 0; i < 40 && tried < 2; i++) {
      await app.ready();
      while (app.drill.phase === 'case') solve();
      if (app.drill.phase === 'finish') {
        tried++;
        // After x or x', the back or the front is on top.
        const face = tried === 1 ? 'F' : 'B';
        for (let k = 0; k < 3 && app.drill.phase === 'finish'; k++) turn([{ face, amount: 1 }]);
      }
      expect(app.training.isWaiting()).toBe(true);
      app.training.next();
    }
    expect(tried).toBe(2);
  });

  it('counts for crosses and tactics', async () => {
    const { app, turn, sign } = await openWithBasicGrip('others');
    const { crossTrainer, crossRun, startCross } = app.cross;
    startCross();
    app.showCross();
    for (let i = 0; i < 3; i++) {
      if (crossTrainer.phase === 'setup') turn(crossTrainer.tracker!.remaining);
      const { start } = crossRun.value!;
      sign('L', 4);
      expect(crossTrainer.revealed).toBe(true);
      sign('R', 4);
      expect(crossRun.value!.start).not.toBe(start);
      await sleep(320);
    }
    app.tactics.startTactics();
    app.showTactics();
    const { trainer } = app.tactics;
    await expect.poll(() => trainer.phase).toBe('try');
    const { puzzle } = trainer;
    sign('R', 4);
    await expect.poll(() => trainer.phase === 'try' && trainer.puzzle !== puzzle).toBe(true);
    sign('L', 4);
    expect(trainer.way).not.toBeNull();
  });

  it.each(['screen', 'cube'] as const)('starts over even if the turns have led back to the start (setup: %s)', async (setup) => {
    const { app, turn, sign } = await openWithBasicGrip(`back-${setup}`);
    app.store.changeSettings({ setup });
    app.goTo('train');
    app.training.trainCases(['oll2-h']);
    app.show();
    const wrong = resolve(parseAlg("F R U R' U' R U R' U' R U R' U' F'"), BASIC).turns;
    for (let i = 0; i < 3; i++) {
      await app.setUpCase();
      const { caseStart } = app.drill;
      // Twice in a row, these turns change nothing.
      turn([...wrong, ...wrong]);
      expect([app.drill.facelets === caseStart, app.drill.started]).toEqual([true, true]);
      sign('D', 4);
      await app.setUpCase();
      expect([app.drill.task!.item.id, app.drill.started, app.drill.elapsed]).toEqual(['oll2-h', false, 0]);
      // On the real cube, it is the same case with other colours at the sides.
      if (setup === 'screen') expect(app.drill.caseStart).toBe(caseStart);
      await sleep(320);
    }
    // Nothing to start over yet.
    const { task } = app.drill;
    sign('D', 4);
    expect([app.drill.task, app.drill.started, app.drill.revealed]).toEqual([task, false, false]);
  });

  it('says how to turn the top if the algorithm was done from the wrong angle', async () => {
    const { app, turn } = await openWithBasicGrip('angle');
    app.store.changeSettings({ setup: 'screen' });
    app.goTo('train');
    const cases = SETS.filter(({ id }) => id === 'oll2' || id === 'pll2').flatMap((set) => set.cases);
    expect(cases.length).toBeGreaterThan(14);
    app.training.trainCases(cases.map(({ id }) => id));
    app.show();
    await app.ready();
    const { drill } = app;
    const { task, caseStart } = drill;
    const { item } = task!;
    let told = 0;
    for (const other of cases) {
      const start = randomTarget(other, other.algs[0], BASIC, 0);
      for (const alg of other.algs) {
        const { turns } = resolve(parseAlg(alg), BASIC);
        const right = topTurnsBefore(start, parseAlg(alg), BASIC, other.stage)!;
        for (const first of [0, 1, 2, 3] as const) {
          drill.show({ ...task!, item: other, alg: other.algs[0], known: other.algs }, start, BASIC, true);
          for (const one of [...topTurn(BASIC, first), ...turns]) {
            if (drill.phase !== 'case') break;
            // Some algorithms solve the case a little earlier than others.
            expect(drill.rightTop === null || first !== right).toBe(true);
            app.drill.turn(one, null, performance.now());
          }
          if (drill.phase !== 'case') continue;
          const top = drill.rightTop!;
          expect([other.id, alg, first, top]).toEqual([other.id, alg, first, expect.any(Number)]);
          if (top) expect([other.id, alg, first, isReached(applyTurns(start, turns), other.stage, 'U')]).toEqual([other.id, alg, first, false]);
          const again = applyTurns(start, [...topTurn(BASIC, top), ...turns]);
          expect([other.id, alg, first, isReached(again, other.stage, 'U')]).toEqual([other.id, alg, first, true]);
          told++;
        }
      }
    }
    expect(told).toBeGreaterThan(60);
    // Another algorithm is another mistake.
    drill.show(task!, caseStart, BASIC, true);
    turn(resolve(parseAlg("R U R' U'"), BASIC).turns);
    expect([item.id, drill.rightTop]).toEqual([item.id, null]);
    app.store.changeSettings({ basicGrip: false });
    expect(drill.rightTop).toBeNull();
  });

  it('can be switched off in the middle of a training', async () => {
    const { app, solve } = await openWithBasicGrip('off', false);
    app.store.changeSettings({ setup: 'screen' });
    app.goTo('train');
    app.training.trainCases(['oll2-t', 'oll2-sune']);
    app.show();
    await app.ready();
    app.store.changeSettings({ basicGrip: false });
    solve();
    expect(app.training.isWaiting()).toBe(true);
    app.training.next();
    await app.ready();
    // Somebody who holds the cube in another way now.
    const { hold } = app.drill;
    const held: Hold = { up: 'R', front: 'B' };
    expect(hold).toEqual(BASIC);
    const moves = parseAlg(app.drill.task!.item.algs[0]);
    app.turn(resolve(moves, held).turns);
    expect(app.training.isWaiting()).toBe(true);
  });
});
