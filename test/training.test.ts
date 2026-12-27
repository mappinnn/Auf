import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { algTurns, caseById, SETS, topTurnsBefore } from '../src/algs/library';
import { FACES, type Face, type Hold } from '../src/cube/geometry';
import { applyTurn, SOLVED, type Turn } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { isReached } from '../src/cube/stages';
import { readRecording, type Recording } from '../src/timer/recording';
import { disguiseFor } from '../src/train/disguise';
import { asSeenBy } from '../src/train/setup';
import { openTraining, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

type App = Awaited<ReturnType<typeof openTraining>>;
const quarters = (turns: Turn[]) => turns.reduce((sum, { amount }) => sum + (amount === 2 ? 2 : 1), 0);

/** Trains last layers on the screen until one needs an OLL and a PLL, and solves the OLL. */
async function solveOll(app: App) {
  app.store.changeSettings({ setup: 'screen' });
  await app.cube.connect();
  for (let i = 0; i < 20; i++) {
    app.training.trainLayers('full');
    app.show();
    await app.ready();
    app.turn(app.solution());
    if (app.drill.phase === 'case') return;
    // By chance, the PLL was already done. That would count as another layer.
    for (const { id } of app.store.attempts.value) app.store.removeAttempt(id);
  }
}

describe('a whole last layer', () => {
  it('counts with its time if it was solved without a break', async () => {
    const app = await openTraining('layer');
    await solveOll(app);
    app.turn(app.solution());
    app.lineUp();
    expect(app.training.layers.value).toHaveLength(1);
    expect(app.training.layers.value[0]).toMatchObject({ isClean: true });
  });

  it('has no time as a whole after a visit to another page, but its cases count', async () => {
    const app = await openTraining('broken-layer');
    await solveOll(app);
    app.turn(app.solution().slice(0, 3));
    app.goTo('progress');
    app.goTo('train');
    await app.ready();
    const before = app.store.attempts.value.length;
    app.turn(app.solution());
    app.lineUp();
    expect(app.store.attempts.value).toHaveLength(before + 1);
    expect(app.training.layers.value).toHaveLength(0);

    // The next one is whole again.
    app.training.next();
    await app.ready();
    while (app.drill.phase === 'case') app.turn(app.solution());
    app.lineUp();
    expect(app.training.layers.value).toHaveLength(1);
  });

  it('is no whole one any more after one of its cases was deleted', async () => {
    const app = await openTraining('deleted-case');
    await solveOll(app);
    app.turn(app.solution());
    app.lineUp();
    const [{ attempts, time }] = app.training.layers.value;
    const undo = app.store.removeAttempt(attempts[0].id);
    expect(app.training.layers.value).toHaveLength(0);
    expect(app.store.attempts.value.some(({ id }) => id === attempts[1].id)).toBe(true);
    await expect.poll(async () => (await app.storedAttempts()).some((attempt) => attempt.layer)).toBe(false);
    undo();
    expect(app.training.layers.value).toMatchObject([{ time }]);
  });
});

describe('training', () => {
  it('goes on when the cube was exchanged for the demo cube on another page', async () => {
    const app = await openTraining('demo');
    await app.cube.connect();
    app.training.trainCases(['oll2-sune', 'pll2-ua']);
    app.show();
    await app.ready();
    app.goTo('timer');
    app.cube.disconnect();
    await sleep();
    app.cube.startDemo();
    await sleep();
    app.goTo('train');
    await app.ready();
    expect(app.drill.phase).not.toBe('idle');
  });

  it('is still there after a visit to the demo', async () => {
    const app = await openTraining('demo-visit');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua']);
    app.show();
    await app.ready();
    app.turn(app.solution());
    app.training.next();
    await app.ready();
    const { id, attempts, current } = app.training.run.value!;
    expect(attempts).toHaveLength(1);
    app.cube.disconnect();
    await sleep();
    app.cube.startDemo();
    await app.ready();
    expect(app.training.run.value).toMatchObject({ title: '2 cases', attempts: [] });
    app.cube.disconnect();
    await sleep();
    expect(app.training.run.value).toMatchObject({ id, attempts, current });
    await app.cube.connect();
    await app.ready();
    expect(app.drill.task!.item.id).toBe(current);
  });

  it('goes on after the page was loaded again', async () => {
    const app = await openTraining('reload');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua', 'oll2-t']);
    app.show();
    await app.ready();
    app.turn(app.solution());
    app.training.next();
    await app.ready();
    app.training.reveal();
    const { id, title, attempts, current } = app.training.run.value!;
    app.leavePage();

    const again = await openTraining('reload', app.storage);
    again.training.resumeRuns();
    again.goTo('train');
    expect(again.training.run.value).toMatchObject({ id, title, attempts, current, isRetry: true });
    expect(again.training.run.value!.rounds).toMatchObject({ round: 1, done: 1, size: 3 });
    await again.cube.connect();
    await again.ready();
    expect(again.drill.task!.item.id).toBe(current);
  });

  it('waits after a case until the cube asks for the next one', async () => {
    const app = await openTraining('waits');
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua', 'oll2-t']);
    app.show();
    const solved: string[] = [];
    for (const sign of [app.sign('U', 2), app.sign('U', 2)]) {
      await app.setUpCase();
      solved.push(app.drill.task!.item.id);
      app.turn(app.solution());
      expect(app.training.isWaiting()).toBe(true);
      // A single turn or a full circle of something else means nothing.
      app.sign('U', 1)();
      await sleep(1050);
      app.sign('L', 4)();
      await sleep(350);
      expect([app.training.isWaiting(), app.drill.phase]).toEqual([true, 'idle']);
      sign();
      await sleep(400);
      expect(app.training.isWaiting()).toBe(false);
      await app.ready();
      expect(solved).not.toContain(app.drill.task!.item.id);
    }
  });

  it('gives time to line up the top after a PLL', async () => {
    const app = await openTraining('line-up');
    app.store.changeSettings({ trainAnyAngle: true });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['pll2-ua', 'pll2-ub']);
    app.show();
    for (let i = 0; i < 20; i++) {
      await app.setUpCase();
      app.turn(app.solution());
      if (app.drill.facelets !== SOLVED) break;
      app.training.next();
    }
    expect(app.drill.facelets).not.toBe(SOLVED);
    await sleep(600);
    const top = app.drill.hold.up;
    app.turn([([1, 2, 3] as const).map((amount) => ({ face: top, amount })).find((turn) => applyTurn(app.drill.facelets, turn) === SOLVED)!]);
    await sleep(400);
    expect([app.training.isWaiting(), app.drill.facelets]).toEqual([true, SOLVED]);
    app.sign('U', 2)();
    await sleep(400);
    expect(app.training.isWaiting()).toBe(false);
  });

  it('goes on at once after a case on the screen, and tells a case that is not solved', async () => {
    const app = await openTraining('at-once');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-l', 'oll2-t', 'oll2-sune']);
    app.show();
    for (let i = 0; i < 6; i++) {
      await app.ready();
      const solution = app.solution();
      app.turn(solution.slice(0, -1));
      expect(app.drill.shouldBeSolved).toBe(false);
      if (i % 2) {
        // One slip at the end, and the case stays as it is.
        const slip = { ...solution.at(-1)!, amount: solution.at(-1)!.amount === 1 ? 3 : 1 } as const;
        app.turn([slip]);
        expect([app.drill.shouldBeSolved, app.training.isWaiting()]).toEqual([true, false]);
        app.turn([{ ...slip, amount: 2 }]);
      } else app.turn(solution.slice(-1));
      expect(app.training.isWaiting()).toBe(true);
      await sleep(200);
      app.sign('U', 1)();
      await sleep(200);
      app.sign('U', 1)();
      await sleep(400);
      expect(app.training.isWaiting()).toBe(false);
    }
  });

  describe('after a last wide turn that was done with the other side', () => {
    /** Solves a case that ends with a wide turn, and leaves the cube tipped over in the hand. */
    async function solveTipped(app: App, id: string, hasSensor: boolean, isTipped = true) {
      while (app.drill.task?.item.id !== id || app.drill.phase !== 'case') {
        if (app.drill.phase === 'case') app.training.skip();
        await app.ready();
      }
      const solution = app.solution();
      const start = app.drill.grip!;
      if (hasSensor) app.hold(start);
      await sleep(750);
      app.turn(solution);
      expect(app.training.isWaiting()).toBe(true);
      const held = (isTipped && app.drill.heldIfTipped) || app.drill.heldAfter!;
      if (hasSensor) app.hold(held);
      return (face: Face, count = 2) => {
        const layer = FACES.find((side) => asSeenBy(held, { face: side, amount: 1 }).face === face)!;
        app.turn(Array.from({ length: count }, () => ({ face: layer, amount: 1 })));
        // Turns that follow within 400 ms would still belong to the case.
        return sleep(450);
      };
    }

    it.each([true, false])('goes on and repeats (sensor: %s)', async (hasSensor) => {
      const app = await openTraining(`tipped-${hasSensor}`);
      app.store.changeSettings({ setup: 'screen' });
      await app.cube.connect();
      app.goTo('train');
      app.training.trainCases(['oll2-l', 'oll2-dot', 'oll2-sune']);
      app.show();
      for (const id of ['oll2-l', 'oll2-dot']) {
        const turn = await solveTipped(app, id, hasSensor);
        await turn('D');
        await app.ready();
        expect([app.training.isWaiting(), app.drill.task!.item.id]).toEqual([false, id]);
        const again = await solveTipped(app, id, hasSensor);
        await again('U');
        expect(app.training.isWaiting()).toBe(false);
      }
      const turn = await solveTipped(app, 'oll2-l', hasSensor, false);
      await turn('U');
      expect(app.training.isWaiting()).toBe(false);
    });

    it('takes grades with the sensor, and ends the review', async () => {
      const app = await openTraining('tipped-review');
      // The first of them looks the same from no other side, so the app knows the sides from then on.
      const ids = ['oll2-u', 'oll2-l', 'oll2-sune'];
      for (const { id } of SETS.find((set) => set.id === 'oll2')!.cases) if (!ids.includes(id)) app.store.changeChoice(id, { paused: true });
      app.store.changeSettings({ setup: 'screen', deck: ['oll2'], reviewAnyAngle: false });
      await app.cube.connect();
      app.goTo('review');
      app.training.startReview();
      app.show();
      for (const id of ids) {
        await app.ready();
        const turn = await solveTipped(app, id, true, id === 'oll2-l');
        for (const [face, grade] of [['L', 'hard'], ['R', 'easy'], ['F', 'good'], ['D', 'again']] as const) {
          await turn(face);
          expect([id, app.training.lastAnswer.value!.attempt.grade, app.training.isWaiting()]).toEqual([id, grade, true]);
        }
        if (id === 'oll2-sune') await turn('B', 4);
        else await turn('U');
        expect(app.training.isWaiting()).toBe(false);
      }
      expect(app.training.run.value).toBe(null);
    });
  });

  it('goes on with half a turn of the top, even if that also lines up the cube on the screen', async () => {
    const app = await openTraining('no-line-up');
    app.store.changeSettings({ setup: 'screen', trainAnyAngle: true });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['pll2-h', 'pll2-z']);
    app.show();
    let tried = 0;
    for (let i = 0; tried < 2 && i < 60; i++) {
      await app.ready();
      app.turn(app.solution());
      expect(app.training.isWaiting()).toBe(true);
      const { facelets, hold } = app.drill;
      if (applyTurn(facelets, { face: hold.up, amount: 2 }) !== SOLVED) {
        app.training.next();
        continue;
      }
      tried++;
      app.sign('U', 2)();
      expect(app.training.isWaiting()).toBe(false);
      // Right after a sign, the same layer still belongs to it.
      await sleep(320);
    }
    expect(tried).toBe(2);
  });

  it('goes on at once after a case on the screen, and turns that are left over mean nothing', async () => {
    const app = await openTraining('at-once');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'oll2-t', 'oll2-l']);
    app.show();
    for (const [face, count] of [['U', 2], ['U', 3], ['D', 2], ['D', 4], ['U', 4]] as const) {
      await app.ready();
      const { id } = app.drill.task!.item;
      app.turn(app.solution());
      const before = app.store.attempts.value.length;
      app.sign(face, count)();
      expect([app.training.isWaiting(), app.drill.phase, app.drill.started]).toEqual([false, 'case', false]);
      expect(app.drill.task!.item.id === id).toBe(face === 'D');
      expect(app.store.attempts.value).toHaveLength(before);
    }
    // After a moment, the same layer belongs to the case again.
    await sleep(320);
    app.sign('U', 1)();
    expect(app.drill.started).toBe(true);
  });

  it('still waits for the hands before it sets up the next case on the real cube', async () => {
    const app = await openTraining('calm');
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'oll2-t']);
    app.show();
    await app.setUpCase();
    app.turn(app.solution());
    app.sign('U', 2)();
    expect(app.training.isWaiting()).toBe(true);
    await sleep(350);
    expect(app.training.isWaiting()).toBe(false);
  });

  describe('all the way round during a case', () => {
    const realNow = performance.now.bind(performance);
    let passed = 0;
    beforeEach(() => {
      passed = 0;
      performance.now = () => realNow() + passed;
    });
    afterEach(() => void (performance.now = realNow));

    /** Trains on the screen with the cube in somebody's hands. */
    async function openWithHands(name: string, hasSensor: boolean) {
      const app = await openTraining(name);
      app.store.changeSettings({ setup: 'screen', basicGrip: false });
      await app.cube.connect();
      app.goTo('train');
      app.training.trainCases(['oll2-t', 'oll2-antisune', 'oll2-pi']);
      app.show();
      let held: Hold = { up: 'D', front: 'B' };
      /** The sensor tells ten times a second how the cube is held. */
      const feel = () => {
        for (let i = 0; hasSensor && i < 10; i++) {
          passed += 100;
          app.hold(held);
        }
      };
      return {
        app,
        /** Goes to the case and solves it with this algorithm, without turning the whole cube. */
        async solve(id: string, alg: string) {
          while (app.drill.phase !== 'case' || app.drill.task!.item.id !== id) {
            if (app.training.isWaiting()) app.training.next();
            else if (app.drill.phase === 'case') app.training.skip();
            await app.ready();
          }
          const moves = parseAlg(alg);
          const amount = topTurnsBefore(app.drill.facelets, moves, app.drill.hold, app.drill.task!.item.stage)!;
          feel();
          let now = held;
          for (const move of [...(amount ? parseAlg(['U', 'U2', "U'"][amount - 1]) : []), ...moves]) {
            const { turns, hold } = resolve([move], now);
            now = hold;
            app.turn(turns);
            passed += 160;
            if (hasSensor) app.hold(now);
          }
          held = now;
          expect(app.training.isWaiting()).toBe(true);
          feel();
          app.training.next();
          await app.ready();
        },
        turnCube(rotation: string) {
          held = resolve(parseAlg(rotation), held).hold;
          feel();
        },
        /** Turns a layer all the way round. Returns what comes of it. */
        ask(face: Face) {
          const { task } = app.drill;
          feel();
          app.turn(resolve(parseAlg(`${face} ${face} ${face} ${face}`), held).turns);
          return app.drill.task !== task ? 'skipped' : app.drill.revealed ? 'shown' : 'nothing';
        },
      };
    }
    const RIGHT_HANDED = "r U R' U' r' F R F'";
    const LEFT_HANDED = "L' U' L U' L' U2 L";

    it('knows right from left after an algorithm with the left hand', async () => {
      const { app, solve, ask } = await openWithHands('left-hand', true);
      await solve('oll2-t', RIGHT_HANDED);
      for (const [face, what] of [['R', 'skipped'], ['L', 'shown']] as const) {
        await solve('oll2-antisune', LEFT_HANDED);
        expect(ask(face)).toBe(what);
        await app.ready();
      }
    });

    it.each(['y', "y'", 'y2'])('knows right from left after the cube was turned (%s)', async (rotation) => {
      const { app, solve, turnCube, ask } = await openWithHands(`turned-${rotation}`, true);
      await solve('oll2-t', RIGHT_HANDED);
      turnCube(rotation);
      expect(ask('L')).toBe('shown');
      expect(ask('R')).toBe('skipped');
      await app.ready();
      turnCube(rotation);
      expect(ask('R')).toBe('skipped');
    });

    it('skips a case with any side once its algorithm is there, if the app takes one side for another', async () => {
      const { solve, turnCube, ask } = await openWithHands('no-sensor', false);
      await solve('oll2-t', RIGHT_HANDED);
      turnCube('y');
      expect([ask('R'), ask('R')]).toEqual(['shown', 'skipped']);
    });

    it('knows right from left while the cases are set up on the real cube', async () => {
      const app = await openTraining('real-cube');
      app.store.changeSettings({ basicGrip: false });
      await app.cube.connect();
      app.goTo('train');
      app.training.trainCases(['oll2-t', 'pll2-diagonal']);
      app.show();
      const feel = (held: Hold) => {
        for (let i = 0; i < 10; i++) {
          passed += 100;
          app.hold(held);
        }
      };
      for (const rotation of ['y', 'y2', "y'"]) {
        await app.setUpCase();
        feel(app.drill.hold);
        app.turn(app.solution());
        const held = resolve(parseAlg(rotation), app.drill.heldAfter!).hold;
        app.training.next();
        await app.setUpCase();
        // The sensor is late, so the cube stays like that for a moment.
        feel(app.drill.hold);
        feel(held);
        const { task } = app.drill;
        app.turn(resolve(parseAlg('L L L L'), held).turns);
        expect([rotation, app.drill.task === task, app.drill.revealed]).toEqual([rotation, true, true]);
        app.turn(resolve(parseAlg('R R R R'), held).turns);
        await app.ready();
        expect([rotation, app.drill.task === task]).toEqual([rotation, false]);
      }
    });

    it('forgets how the cube was held when it disconnects', async () => {
      const { app, solve } = await openWithHands('gone', true);
      await solve('oll2-t', RIGHT_HANDED);
      expect(app.heldBySensor()).toEqual({ up: 'D', front: 'B' });
      app.cube.disconnect();
      expect(app.heldBySensor()).toBe(null);
      await app.cube.connect();
      app.hold({ up: 'U', front: 'F' });
      expect(app.heldBySensor()).toBe(null);
    });
  });

  it('repeats a case with a short setup, and counts it once', async () => {
    const app = await openTraining('repeat');
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua', 'oll2-t']);
    app.show();
    await app.setUpCase();
    const { id } = app.drill.task!.item;
    for (let i = 1; i <= 2; i++) {
      app.turn(app.solution());
      await sleep(500);
      app.sign('D', 2)();
      await sleep(400);
      await app.ready();
      expect([app.drill.phase, app.drill.task!.item.id, app.drill.task!.isRetry]).toEqual(['setup', id, false]);
      // The solver would only find a way for one side in front, and a longer one.
      expect(app.drill.setup!.plans).toHaveLength(4);
      await app.setUpCase();
      expect(app.training.run.value!.attempts).toHaveLength(i);
      expect(app.training.run.value!.rounds).toMatchObject({ done: 1, size: 3 });
    }
  });

  it('repeats the same last layer as a new one', async () => {
    const app = await openTraining('repeat-layer');
    await solveOll(app);
    const { first } = app.training.run.value!;
    app.turn(app.solution());
    app.lineUp();
    expect(app.training.isWaiting()).toBe(true);
    app.training.repeat();
    await app.ready();
    expect(app.drill.facelets).toBe(first);
    while (app.drill.phase === 'case') app.turn(app.solution());
    app.lineUp();
    expect(app.training.layers.value).toHaveLength(2);
    expect(app.training.layers.value.every(({ isClean }) => isClean)).toBe(true);
  });

  it('ends after a full turn of the back', async () => {
    const app = await openTraining('end');
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua']);
    app.show();
    await app.setUpCase();
    app.turn(app.solution());
    await sleep(500);
    app.sign('B', 4)();
    await sleep(400);
    expect([app.training.run.value, app.training.finished.value?.attempts.length]).toEqual([null, 1]);
  });

  describe('the bottom all the way round, in the middle of an algorithm', () => {
    const FULL_TURN = 'D D D D';
    /** Trains one case with the cube held as on the screen, or with another side in front. */
    async function openCase(name: string, id: string, change: Parameters<App['store']['changeSettings']>[0] = { setup: 'screen' }) {
      const app = await openTraining(name);
      app.store.changeSettings(change);
      await app.cube.connect();
      app.goTo('train');
      app.training.trainCases([id]);
      app.show();
      await app.setUpCase();
      const { task, hold } = app.drill;
      return {
        app,
        /** Turns this, and whether that starts the case over at once. */
        async startsOver(turned: string, rotation = '') {
          const amount = topTurnsBefore(app.drill.facelets, parseAlg(task!.alg), hold, task!.item.stage)!;
          const held = resolve(parseAlg(rotation), hold).hold;
          app.turn([...(amount ? [{ face: held.up, amount } as Turn] : []), ...resolve(parseAlg(`${turned} ${FULL_TURN}`), held).turns]);
          await app.ready();
          return app.training.run.value!.isRetry && !app.drill.revealed;
        },
      };
    }

    // The app has not seen a single solution yet that tells how the cube is held.
    it.each([
      ['oll2-sune', "R U R' U"],
      ['oll2-sune', "R U R' U'"],
      ['oll2-sune', "R U R' U r"],
      ['oll2-t', "r U R' U'"],
      ['oll2-t', "r U R' U' R'"],
      ['oll2-l', "F R' F' r U"],
      ['oll2-l', "F R' F' R U"],
      ['pll2-ua', "R U' R U'"],
    ])('starts the first case of a training over (%s, %s)', async (id, turned) => {
      const { startsOver } = await openCase(`again-${id}-${turned}`, id);
      expect(await startsOver(turned)).toBe(true);
    });

    it('starts over when another side is in front than on the screen', async () => {
      for (const rotation of ['y', 'y2', "y'"]) {
        const { startsOver } = await openCase(`again-${rotation}`, 'oll2-t', { setup: 'screen', basicGrip: false });
        expect([rotation, await startsOver("r U R' U'", rotation)]).toEqual([rotation, true]);
      }
    });

    it('starts over after a wrong wide turn with a case on the real cube', async () => {
      const { startsOver } = await openCase('again-cube', 'oll2-sune', { setup: 'cube' });
      expect(await startsOver("R U R' U r")).toBe(true);
    });

    it('is no wrong turn while the algorithm is there', async () => {
      const { app } = await openCase('asking', 'oll2-sune');
      const { hold } = app.drill;
      const turn = (alg: string) => app.turn(resolve(parseAlg(alg), hold).turns);
      app.drill.reveal();
      app.turn(app.solution().slice(0, 3));
      expect(app.drill.asking).toBe(null);
      for (let i = 0; i < 3; i++) {
        turn('D');
        expect(app.drill.asking).toEqual({ face: 'D', wish: 'again' });
      }
      turn("D'");
      turn('D2');
      expect(app.drill.guide!.fix).toEqual([]);
      expect(app.drill.asking).toBe(null);
      turn('F');
      expect(app.drill.guide!.fix).toHaveLength(1);
      expect(app.drill.asking).toBe(null);
    });
  });

  describe('what was turned', () => {
    const open = async (name: string, setup: 'cube' | 'screen') => {
      const app = await openTraining(name);
      app.store.changeSettings({ setup });
      await app.cube.connect();
      app.goTo('train');
      app.training.trainCases(['oll2-sune']);
      app.show();
      await app.setUpCase();
      return app;
    };
    const { stage } = caseById('oll2-sune')!;
    /** The position after a recorded try. */
    const endOf = (recording: Recording) => readRecording(recording).reduce((position, { turn }) => applyTurn(position, turn), recording.start);

    it.each(['cube', 'screen'] as const)('is noted turn by turn with its times (%s)', async (setup) => {
      const app = await open(`noted-${setup}`, setup);
      const { caseStart } = app.drill;
      app.turn(app.solution(), 150);
      const [{ recording, execution, earlier }] = app.store.attempts.value;
      expect(recording!.start).toBe(caseStart);
      expect(isReached(endOf(recording!), stage, 'U')).toBe(true);
      expect(recording!.gaps.slice(1).every((gap) => gap === 150)).toBe(true);
      expect(readRecording(recording!).at(-1)!.time).toBe(execution);
      expect(earlier).toBeUndefined();
      await expect.poll(async () => (await app.storedAttempts())[0]?.recording).toEqual(recording);
    });

    it('includes tries that were started over, but not those of a skipped case', async () => {
      const app = await open('noted-again', 'screen');
      const { caseStart } = app.drill;
      const wrong = app.solution().slice(0, 3);
      app.turn(wrong);
      app.training.setUpAgain();
      await app.ready();
      app.turn(app.solution().slice(0, 2));
      app.goTo('progress');
      app.goTo('train');
      await app.ready();
      app.turn(app.solution());
      const [first] = app.store.attempts.value;
      expect(first.outcome).toBe('helped');
      expect(first.earlier!.map(({ turns, start }) => [turns.length, start])).toEqual([[quarters(wrong), caseStart], [expect.any(Number), caseStart]]);
      expect(isReached(endOf(first.recording!), stage, 'U')).toBe(true);

      app.training.next();
      await app.ready();
      app.turn(app.solution().slice(0, 3));
      app.training.skip();
      await app.ready();
      app.turn(app.solution());
      expect(app.store.attempts.value).toHaveLength(2);
      expect(app.store.attempts.value[1].earlier).toBeUndefined();
    });

    it('is still there after the page was loaded again', async () => {
      const app = await open('noted-reload', 'screen');
      app.turn(app.solution().slice(0, 3));
      app.training.setUpAgain();
      await app.ready();
      app.leavePage();
      const later = await openTraining('noted-reload', app.storage);
      later.training.resumeRuns();
      await later.cube.connect();
      later.goTo('train');
      await later.ready();
      later.turn(later.solution());
      expect(later.store.attempts.value[0].earlier).toHaveLength(1);
    });

    it('goes from case to case in a whole last layer', async () => {
      const app = await openTraining('noted-layer');
      await solveOll(app);
      app.turn(app.solution());
      const list = app.store.attempts.value.slice(-2);
      expect(endOf(list[0].recording!)).toBe(list[1].recording!.start);
      expect(isReached(endOf(list[1].recording!), 'pll', 'U')).toBe(true);
    });
  });

  it('obeys full turns during a case', async () => {
    const app = await openTraining('signs');
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua']);
    app.show();
    await app.setUpCase();
    const { id } = app.drill.task!.item;
    app.sign('L', 4)();
    expect([app.drill.revealed, app.drill.isRunning]).toEqual([true, false]);
    app.turn(app.solution().slice(0, 2));
    app.sign('D', 4)();
    await app.ready();
    expect([app.drill.phase, app.drill.task!.item.id, app.drill.task!.isRetry]).toEqual(['setup', id, true]);
    app.sign('R', 4)();
    await app.ready();
    expect(app.drill.task!.item.id).not.toBe(id);
    expect(app.training.run.value!.rounds).toMatchObject({ done: 0, size: 1 });
  });

  it('still waits after a visit to another page and after the page was loaded again', async () => {
    const app = await openTraining('waiting');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua', 'oll2-t']);
    app.show();
    await app.ready();
    const { id } = app.drill.task!.item;
    app.turn(app.solution());
    app.goTo('progress');
    app.goTo('train');
    await sleep(30);
    expect([app.training.isWaiting(), app.drill.phase]).toEqual([true, 'idle']);
    app.leavePage();

    const again = await openTraining('waiting', app.storage);
    again.training.resumeRuns();
    again.goTo('train');
    await again.cube.connect();
    await sleep(30);
    expect([again.training.isWaiting(), again.drill.phase]).toEqual([true, 'idle']);
    again.training.repeat();
    await again.ready();
    expect(again.drill.task!.item.id).toBe(id);
  });

  it('leaves a skipped case out instead of counting it', async () => {
    const app = await openTraining('skip');
    app.store.changeSettings({ setup: 'screen' });
    await app.cube.connect();
    app.goTo('train');
    app.training.trainCases(['oll2-sune', 'pll2-ua', 'oll2-t']);
    app.show();
    await app.ready();
    app.training.skip();
    expect(app.training.run.value!.rounds).toMatchObject({ round: 1, done: 0, size: 2 });
  });

  it('never shows a setup that gives the algorithm away, also after a skipped case', async () => {
    const app = await openTraining('skipping');
    await app.cube.connect();
    app.training.trainCases(['oll2-sune', 'oll2-antisune', 'pll2-ua', 'pll2-ub']);
    app.show();
    for (let i = 0; i < 24; i++) {
      await app.ready();
      expect(app.drill.phase).toBe('setup');
      const { hold, turns } = app.drill.setup!.plans[0];
      const { id } = app.drill.task!.item;
      const isDisguised = disguiseFor(caseById(id)!.algs.map(algTurns));
      expect(isDisguised(turns.map((turn) => asSeenBy(hold, turn))), `${id} ${JSON.stringify(turns)}`).toBe(true);
      // Goes to the case and skips it there, so that the solver has to find the way to the next one.
      while (app.drill.phase === 'setup') app.turn([app.drill.setup!.current.remaining[0]]);
      app.training.skip();
    }
  });
});

describe('a review', () => {
  it('starts with cases from all sets', async () => {
    const app = await openTraining('mixed');
    expect(new Set(app.training.queue.value.fresh.map((id) => id.split('-')[0]))).toEqual(new Set(['f2l', 'oll2', 'pll2']));
  });

  it('asks again as if nothing had happened after a wrong result was deleted', async () => {
    const app = await openTraining('undo-review');
    app.store.changeSettings({ setup: 'screen', deck: ['oll2'], newPerDay: 5 });
    await app.cube.connect();
    app.goTo('review');
    app.training.startReview();
    app.show();
    await app.ready();
    app.turn(app.solution());
    app.training.regrade('easy');
    const { attempt } = app.training.lastAnswer.value!;
    app.store.removeAttempt(attempt.id);
    expect(app.store.cards.value.has(attempt.caseId)).toBe(false);
    expect(app.training.queue.value.fresh).toContain(attempt.caseId);
  });

  it('takes its grades from the cube, and only then goes on', async () => {
    const app = await openTraining('grades');
    app.store.changeSettings({ deck: ['oll2'], newPerDay: 5 });
    await app.cube.connect();
    app.goTo('review');
    app.training.startReview();
    app.show();
    await app.setUpCase();
    const { id } = app.drill.task!.item;
    app.turn(app.solution());
    expect(app.training.lastAnswer.value!.attempt.grade).toBe('good');
    await sleep(500);
    for (const [face, grade] of [['L', 'hard'], ['R', 'easy'], ['F', 'good'], ['D', 'again']] as const) {
      app.sign(face, 2)();
      await sleep(400);
      expect([app.training.lastAnswer.value!.attempt.grade, app.training.isWaiting()]).toEqual([grade, true]);
    }
    app.sign('U', 2)();
    await sleep(400);
    await app.ready();
    expect(app.drill.task!.item.id).not.toBe(id);
    expect(app.store.cards.value.get(id)!.state).toBe('learning');
  });

  it('takes another grade for the last answer after the page was loaded again', async () => {
    const open = async (storage?: Map<string, string>) => {
      const app = await openTraining('grade-later', storage);
      app.store.changeSettings({ setup: 'screen', deck: ['oll2'], newPerDay: 5 });
      await app.cube.connect();
      app.goTo('review');
      return app;
    };
    const app = await open();
    app.training.startReview();
    app.show();
    await app.ready();
    app.turn(app.solution());
    const { attempt, card } = app.training.lastAnswer.value!;
    await sleep(30);
    app.leavePage();

    const again = await open(app.storage);
    again.training.resumeRuns();
    again.show();
    expect(again.training.lastAnswer.value).toMatchObject({ attempt: { id: attempt.id, grade: 'good' }, card });
    again.training.regrade('easy');
    expect(again.store.attempts.value.at(-1)).toMatchObject({ id: attempt.id, grade: 'easy' });
    expect(again.store.cards.value.get(attempt.caseId)!.due).toBeGreaterThan(card.due);
    expect(again.training.lastAnswer.value!.attempt.grade).toBe('easy');

    // A card that was reviewed again in the meantime has another answer.
    again.store.addAttempt({ ...attempt, id: 'later' }, { ...card, reviews: card.reviews + 1 });
    expect(again.training.lastAnswer.value).toBeNull();
  });

  it('leaves deleted answers out of its session', async () => {
    const app = await openTraining('deleted-now');
    app.store.changeSettings({ setup: 'screen', deck: ['oll2'], newPerDay: 5 });
    await app.cube.connect();
    app.goTo('review');
    app.training.startReview();
    app.show();
    await app.ready();
    app.turn(app.solution());
    app.training.next();
    await app.ready();
    app.turn(app.solution());
    const [first, second] = app.training.solvedNow.value;
    const undo = app.store.removeAttempt(second.id);
    expect(app.training.solvedNow.value.map(({ id }) => id)).toEqual([first.id]);
    expect(app.training.lastAnswer.value).toBeNull();
    undo();
    expect(app.training.solvedNow.value).toHaveLength(2);
    expect(app.training.lastAnswer.value!.attempt.id).toBe(second.id);
  });

  it('forgets a deleted answer for good', async () => {
    const app = await openTraining('review');
    app.store.changeSettings({ setup: 'screen', deck: ['oll2'], newPerDay: 5 });
    await app.cube.connect();
    app.goTo('review');
    app.training.startReview();
    app.show();
    await app.ready();
    app.turn(app.solution());
    app.hide();
    app.training.endRun();
    app.store.removeAttempt(app.training.lastAnswer.value!.attempt.id);
    app.training.regrade('easy');
    await sleep(30);
    expect(app.store.attempts.value).toHaveLength(0);
    expect(await app.storedAttempts()).toHaveLength(0);
  });
});
