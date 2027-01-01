import { readFileSync } from 'node:fs';
import { Euler, Quaternion } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Hold } from '../src/cube/geometry';
import { applyTurns, parseTurns, SOLVED } from '../src/cube/model';
import { isApart, type Quaternion as Rotation } from '../src/cube/rotation';
import { isMotion, MotionRecorder, readMotion, type TimedRotation } from '../src/timer/motion';
import { SolveSession, type SolveResult } from '../src/timer/session';
import type { Recording } from './fakeBluetooth';
import { openTraining, sensed, sleep } from './trainingApp';

vi.mock('../src/view/cubeView', async () => (await import('./trainingApp')).fakeView);
vi.mock('../src/bluetooth/connect', async () => (await import('./trainingApp')).fakeConnection);

const WHITE_UP: Hold = { up: 'U', front: 'F' };
const RED_IN_FRONT: Hold = { up: 'U', front: 'R' };
const angle = (degrees: number) => (degrees * Math.PI) / 180;
const tilted = (x: number, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(angle(x), angle(y), angle(z)));

/** The rotation at a time, with a steady movement between two that are known. */
function rotationAt(list: TimedRotation[], time: number): Rotation {
  const i = Math.max(0, list.findLastIndex(({ at }) => at <= time));
  const [a, b] = [list[i], list[i + 1] ?? list[i]];
  const share = b.at > a.at ? (time - a.at) / (b.at - a.at) : 0;
  const of = ({ rotation: { x, y, z, w } }: TimedRotation) => new Quaternion(x, y, z, w);
  return of(a).slerp(of(b), share);
}

/** How the cube was held, if that is clear. */
const heldLike = (rotation: Rotation) => [WHITE_UP, RED_IN_FRONT].find((hold) => !isApart(rotation, sensed(hold), 44));

describe('how a cube was turned as a whole', () => {
  it('is kept with few numbers, as a real GAN i4 told it', () => {
    const fixture: Recording = JSON.parse(readFileSync(new URL('./fixtures/gan-i4-gen4.json', import.meta.url), 'utf8'));
    const told = fixture.events.flatMap(({ t, event }) => (event.type === 'GYRO' ? [{ at: t, rotation: event.quaternion as Rotation }] : []));
    const recorder = new MotionRecorder();
    for (const { rotation, at } of told) recorder.add(rotation, at);
    const start = told[0].at + 2000;
    const motion = recorder.since(start)!;
    const list = readMotion(motion);
    expect(motion.gaps[0]).toBe(-2000);
    expect(list.at(-1)!.at).toBe(told.at(-1)!.at - start);
    expect(list.length).toBeLessThan(told.length * 0.7);
    for (const { rotation, at } of told) expect(isApart(rotationAt(list, at - start), rotation, 9)).toBe(false);
  });

  it('needs next to nothing while the cube rests', () => {
    const recorder = new MotionRecorder();
    for (let i = 0; i < 1000; i++) recorder.add(tilted(Math.sin(i)), i * 90);
    recorder.add(tilted(90), 90_000);
    const { gaps } = recorder.since(0)!;
    expect(gaps).toEqual([0, 89_910, 90]);
  });

  it('is unknown without a sensor', () => {
    expect(new MotionRecorder().since(0)).toBeNull();
  });

  it('tells damaged data', () => {
    const good = { gaps: [-5, 10], rotations: 'PPP}PpPp' };
    expect(isMotion(good)).toBe(true);
    for (const bad of [null, {}, { ...good, gaps: [] }, { ...good, gaps: [-5, -1] }, { ...good, gaps: [1] }, { ...good, rotations: 'PPPPPpPp' }, { ...good, rotations: 'PPP}Pp p' }, { ...good, rotations: [1, 2] }]) {
      expect(isMotion(bad)).toBe(false);
    }
  });
});

describe('a solve', () => {
  function setUp() {
    let time = 1000;
    const results: SolveResult[] = [];
    const session = new SolveSession({ onSolved: (result) => results.push(result), onLost() {} }, () => time);
    const hold = (how: Hold, tilt?: Quaternion) => session.rotate(sensed(how, undefined, tilt), time);
    const turn = (alg: string, ms = 100) => {
      for (const item of parseTurns(alg)) {
        time += ms;
        session.turn(item, time, time);
      }
    };
    return { session, results, hold, turn, wait: (ms: number) => void (time += ms) };
  }

  it('notes the rotations from the end of its scramble on, with times that fit the turns', () => {
    const { session, results, hold, turn, wait } = setUp();
    const scramble = parseTurns('R F U');
    session.setScramble(scramble, scramble);
    hold(RED_IN_FRONT); // during the scramble
    wait(500);
    hold(WHITE_UP);
    turn('R F U');
    wait(2000);
    hold(WHITE_UP, tilted(40)); // looks at the back
    wait(1000);
    hold(WHITE_UP);
    turn("U'");
    wait(300);
    hold(RED_IN_FRONT);
    turn("F' R'");
    const list = readMotion(results[0].recording.motion!);
    expect(list.map(({ at }) => at)).toEqual([-3100, -1100, -100, 300]);
    const held = list.map(({ rotation }) => heldLike(rotation));
    expect(held).toEqual([WHITE_UP, WHITE_UP, WHITE_UP, RED_IN_FRONT]);

    // The next one starts with how the cube is held then.
    session.setScramble(scramble, scramble);
    hold(WHITE_UP);
    turn('R F U');
    wait(700);
    turn("U' F' R'");
    expect(readMotion(results[1].recording.motion!).map(({ at }) => at)).toEqual([-800]);
  });

  it('forgets a long look at the scramble, except how the cube was held at first', () => {
    const { session, results, hold, turn, wait } = setUp();
    const scramble = parseTurns('R F U');
    session.setScramble(scramble, scramble);
    hold(WHITE_UP);
    turn('R F U');
    for (let i = 0; i < 1000; i++) {
      wait(1000);
      hold(i % 2 ? WHITE_UP : RED_IN_FRONT);
    }
    turn("U' F' R'");
    const list = readMotion(results[0].recording.motion!);
    expect(list[0].at).toBe(-1_000_100);
    expect(list.length).toBeLessThan(65);
    expect(heldLike(list[1].rotation)).toBeDefined();
  });

  it('has none with a cube that has no sensor', () => {
    const { session, results, turn } = setUp();
    session.setScramble(parseTurns('R'), parseTurns('R'));
    turn("R R'");
    expect(results[0].recording).not.toHaveProperty('motion');
  });

  it('does not come from a sensor that has no idea what is up, but the picture still follows it', async () => {
    const app = await openTraining('sway');
    const { CubeView } = await import('../src/view/cubeView');
    const follow = vi.spyOn(CubeView.prototype, 'followGyro');
    await app.cube.connect();
    app.sway(WHITE_UP);
    expect(follow).toHaveBeenCalledTimes(1);
    expect([app.cube.lastMoment(), app.cube.heldNow(() => 1)]).toEqual([[], null]);
    app.hold(WHITE_UP);
    expect(follow).toHaveBeenCalledTimes(2);
    expect(app.cube.lastMoment()).toHaveLength(1);
  });

  it('is stored with its rotations, also those that came while the cube was still', async () => {
    const app = await openTraining('motion');
    const { receiver, session } = await import('../src/ui/timer');
    await app.cube.connect();
    app.hold(WHITE_UP);
    app.cube.receiveTurns(receiver);
    for (let i = 0; i < 400 && session.phase !== 'scrambling'; i++) await sleep();
    app.hold(WHITE_UP);
    app.turn(session.tracker!.remaining);
    expect(session.phase).toBe('ready');
    const { findRoute } = await import('../src/scramble/solver');
    const route = findRoute(session.facelets, SOLVED);
    app.turn(route.slice(0, 5));
    app.hold(RED_IN_FRONT);
    app.turn(route.slice(5));
    const [solve] = app.store.solves.value;
    expect(applyTurns(SOLVED, parseTurns(solve.scramble))).toBe(solve.recording!.start);
    const list = readMotion(solve.recording!.motion!);
    expect(heldLike(list.at(-1)!.rotation)).toEqual(RED_IN_FRONT);
    const later = await openTraining('motion');
    expect(later.store.solves.value).toEqual([solve]);
  });
});
