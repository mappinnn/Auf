import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import type { CubeEvent } from '../src/bluetooth/source';
import type { Attempt } from '../src/data/records';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { FACES, NORMAL, rightOf, type Face, type Hold } from '../src/cube/geometry';
import { applyTurn, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { solveInLegs } from '../src/game/legs';
import { findRoute, findRoutes, randomScramble } from '../src/scramble/solver';
import { makePuzzle, puzzleFrom } from '../src/tactics/puzzle';

/** The training without a browser: real store, drill and solver, but no page and no Bluetooth. */

export class FakeWorker {
  onmessage: (event: { data: unknown }) => void = () => {};
  terminate() {}
  postMessage({ id, request }: { id: number; request?: any }) {
    // Nobody listens to the music here.
    if (!request) return;
    setTimeout(() => {
      const { kind, from, to, targets, wish, source } = request;
      const answers: Record<string, () => unknown> = {
        scramble: () => randomScramble(),
        route: () => findRoute(from, to),
        routes: () => findRoutes(from, targets, 8, 50),
        puzzle: () => makePuzzle(wish),
        puzzleFrom: () => puzzleFrom(source),
        legs: () => solveInLegs(from),
      };
      this.onmessage({ data: { id, result: answers[kind]() } });
    });
  }
}

/** What the sensor says while somebody holds the cube like this. `viewer` is where they sit, `tilt` how much they tilt it. */
export function sensed({ up, front }: Hold, viewer = new Quaternion(), tilt = new Quaternion()) {
  const axes = [rightOf({ up, front }), up, front].map((face) => new Vector3(...NORMAL[face])) as [Vector3, Vector3, Vector3];
  const held = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(...axes)).invert();
  const { x, y, z, w } = viewer.clone().multiply(tilt).multiply(held);
  return { x, y: -z, z: y, w };
}

/** A cube whose events go through the same handler as the real one. */
class TestCube {
  facelets: Facelets = SOLVED;
  private time = performance.now();

  constructor(private readonly emit: (event: CubeEvent) => void) {}

  source() {
    const disconnect = async () => this.emit({ type: 'disconnect' });
    return { name: 'Test cube', isDemo: false, facelets: this.facelets, markSolved: async () => {}, disconnect };
  }

  /** The cube says where it stands, and that differs from what its turns have told. */
  correct(facelets: Facelets) {
    this.emit({ type: 'state', facelets: (this.facelets = facelets) });
  }

  /** The sensor tells how the cube is held. */
  hold(...how: Parameters<typeof sensed>) {
    this.emit({ type: 'gyro', quaternion: sensed(...how) });
  }

  /** The same with a sensor that doesn't know what is up. */
  sway(...how: Parameters<typeof sensed>) {
    this.emit({ type: 'gyro', quaternion: sensed(...how), isRelative: true });
  }

  turn(turns: Turn[], milliseconds = 100) {
    this.time = Math.max(this.time, performance.now());
    for (const { face, amount } of turns) {
      for (const turn of amount === 2 ? [{ face, amount: 1 as const }, { face, amount: 1 as const }] : [{ face, amount }]) {
        this.time += milliseconds;
        this.facelets = applyTurn(this.facelets, turn);
        this.emit({ type: 'turn', turn, cubeTime: this.time, hostTime: this.time });
      }
    }
  }
}

// Every test loads the modules anew, and this one may be among them.
const state: { cube?: TestCube } = ((globalThis as { trainingApp?: object }).trainingApp ??= {});
/** For `vi.mock('../src/bluetooth/connect')`. */
export const fakeConnection = {
  ConnectError: class extends Error {},
  connectCube: async ({ onEvent }: { onEvent(event: CubeEvent): void }) => (state.cube = new TestCube(onEvent)).source(),
};
/** For `vi.mock('../src/view/cubeView')`. */
export const fakeView = {
  CubeView: class {
    expectHold() {}
    confirmHold() {}
    turnTo() {}
    outline() {}
    resetOrientation() {}
    turn() {}
    show() {}
    place() {}
    followGyro() {}
    ignoreGyro() {}
    highlight() {}
  },
};

/** The way through the pages, without going back. */
const fakeHistory = () => ({
  state: null as unknown,
  pushState(state: unknown) {
    this.state = state;
  },
  replaceState(state: unknown) {
    this.state = state;
  },
  back() {},
});

export const sleep = (milliseconds = 10) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * With the storage of an earlier page, it is the same tab after loading it again.
 *
 * @param stubPage puts something into place that pages can be drawn into
 */
export async function openTraining(name: string, storage = new Map<string, string>(), stubPage?: () => void) {
  const leaving: (() => void)[] = [];
  const following: (() => void)[] = [];
  const element = () => ({ className: '', style: {}, append() {}, addEventListener() {} });
  vi.stubGlobal('Worker', FakeWorker);
  const keep = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) };
  vi.stubGlobal('localStorage', keep);
  vi.stubGlobal('sessionStorage', keep);
  if (stubPage) stubPage();
  else vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {}, createElement: element, querySelector: () => null });
  vi.stubGlobal('history', fakeHistory());
  vi.stubGlobal('window', { ...globalThis, performance, setInterval, setTimeout, addEventListener: (type: string, listener: () => void) => type === 'hashchange' && following.push(listener), location: { hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal('location', { hash: '' });
  vi.stubGlobal('addEventListener', (type: string, listener: () => void) => type === 'pagehide' && leaving.push(listener));
  vi.stubGlobal('navigator', { bluetooth: {}, storage: {} });
  vi.resetModules();
  const store = await import('../src/data/store');
  await store.openStore(name);
  const route = await import('../src/ui/route');
  const cube = await import('../src/ui/cube');
  const training = await import('../src/ui/drill');
  const cross = await import('../src/ui/cross');
  const guided = await import('../src/ui/guided');
  const tactics = await import('../src/ui/tactics');
  const { Database } = await import('../src/data/db');
  const { drill } = training;

  let stop: (() => void) | null = null;
  /** What the screen of the training does when it appears and disappears. */
  const show = () => void (stop ??= cube.receiveTurns(training.receiver));
  const hide = () => {
    if (!stop) return;
    stop();
    stop = null;
    training.leaveDrill();
  };
  return {
    storage,
    leavePage: () => leaving.forEach((listener) => listener()),
    /** The address has changed. */
    followAddress: () => following.forEach((listener) => listener()),
    store,
    cube,
    training,
    cross,
    guided,
    tactics,
    drill,
    /** The screen of the cross trainer appears. */
    showCross: () => cube.receiveTurns(cross.crossReceiver),
    showGuided: () => cube.receiveTurns(guided.guidedReceiver),
    showTactics: () => cube.receiveTurns(tactics.tacticReceiver),
    show,
    hide,
    /** To what is under way in a section, or to another page. */
    goTo(page: 'timer' | 'train' | 'review' | 'progress') {
      hide();
      route.goTo(page === 'timer' ? page : page === 'progress' ? 'progress/solves' : `${page}/now`);
      if (training.run.value) show();
    },
    /** Waits for the next case or its setup. */
    async ready() {
      for (let i = 0; i < 300 && drill.phase === 'idle'; i++) await sleep();
    },
    turn: (turns: Turn[], milliseconds?: number) => state.cube!.turn(turns, milliseconds),
    correct: (facelets: Facelets) => state.cube!.correct(facelets),
    hold: (...how: Parameters<typeof sensed>) => state.cube!.hold(...how),
    sway: (...how: Parameters<typeof sensed>) => state.cube!.sway(...how),
    /** How the sensor alone says that the cube is held. Null if that isn't clear. */
    heldBySensor() {
      const now = cube.heldNow(() => 1);
      return now && now.certainty >= 0.5 ? now.hold : null;
    },
    /** The turns with the real cube that solve the case. */
    solution: () => drill.inHand(drill.guide!.remaining),
    /** Follows the setup until the case is there. */
    async setUpCase() {
      for (let i = 0; i < 100 && drill.phase !== 'case'; i++) {
        await sleep();
        if (drill.phase === 'setup') state.cube!.turn(drill.setup!.current.remaining);
      }
    },
    /** Quarter turns of a layer as somebody sees it who holds the cube like the app says. */
    sign: (face: Face, count: number) => () => {
      const seen = FACES.find((side) => drill.seen({ face: side, amount: 1 }).face === face)!;
      state.cube!.turn(Array.from({ length: count }, () => ({ face: seen, amount: 1 })));
    },
    /** Lines up the top at the end of a last layer. */
    lineUp() {
      if (drill.phase !== 'finish') return;
      const all = FACES.flatMap((face) => ([1, 2, 3] as const).map((amount) => ({ face, amount })));
      state.cube!.turn(drill.inHand([all.find((turn) => applyTurn(drill.facelets, turn) === SOLVED)!]));
    },
    storedAttempts: async () => (await Database.open(name)).all<Attempt>('attempts'),
  };
}
