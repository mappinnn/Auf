import { batch, computed, signal } from '@preact/signals';
import type { Hold } from '../cube/geometry';
import { SOLVED } from '../cube/model';
import { isMixed } from '../cube/pieces';
import { addSolve, place, settings, solves } from '../data/store';
import { Scrambler } from '../scramble/scrambler';
import type { Scramble } from '../scramble/solver';
import { newMilestone } from '../timer/goal';
import { SolveSession, type SolveResult } from '../timer/session';
import { average, bestAverage, bestSingle, fastestScramble, finalTime, type Penalty, type Solve } from '../timer/stats';
import { isNew } from './facts';
import { tell } from './parts';
import { goTo } from './route';
import { play } from './sound';
import { confirmHold, cube, expectHold, facelets, learnPicture, learnTurn, lost, noteLost, playDemo, type TurnReceiver } from './cube';

/** Scrambles are written for white on top and green in front. */
export const SCRAMBLE_HOLD: Hold = { up: 'U', front: 'F' };

export const scrambler = new Scrambler();
export const session = new SolveSession({ onSolved: finish, onLost: () => void routeToScramble(true) });

/** Counts changes of the session. */
const updates = signal(0);
const update = () => void updates.value++;

/** The session for a component that has to redraw with every change of it. */
export function watchSession(): typeof session {
  updates.value;
  return session;
}

/** The solve on the big clock. */
export const lastSolveId = signal('');
/** What the last solve got for a long inspection. Later, the user may change it. */
export const judged = signal<Penalty>('none');
export const lastSolve = computed(() => solves.value.find((solve) => solve.id === lastSolveId.value) ?? null);
const SINGLE = 'single';
const RECORDS: [string, (solves: Solve[]) => number | null][] = [
  [SINGLE, bestSingle],
  ['average of 5', (list) => bestAverage(list, 5)],
  ['average of 12', (list) => bestAverage(list, 12)],
];

/** Records broken by the last solve, as long as it counts. */
export const newRecords = computed(() => {
  const last = lastSolve.value;
  if (!last || !Number.isFinite(finalTime(last))) return [];
  const upTo = solves.value.slice(0, solves.value.indexOf(last) + 1);
  const before = upTo.slice(0, -1);
  // Only the newest averages can be new records.
  const now = [finalTime(last), average(upTo, 5), average(upTo, 12)];
  return RECORDS.flatMap(([name, best], i) => {
    const [old, value] = [best(before), now[i]];
    // Without any finished solve before, the best is infinite.
    return old !== null && Number.isFinite(old) && value !== null && value < old ? [name] : [];
  });
});
/** The round time on the way to the goal that nobody has beaten before the last solve, or null. */
export const milestone = computed(() => {
  const last = lastSolve.value;
  if (!last || !Number.isFinite(finalTime(last))) return null;
  const upTo = solves.value.slice(0, solves.value.indexOf(last) + 1);
  return newMilestone(upTo.map(finalTime).filter(Number.isFinite), settings.value.goal);
});
// The clock never shows a solve of the demo or a guest among the user's, or the other way round.
place.subscribe(() => void (lastSolveId.value = ''));
/** The least time for a scramble so far, or null. */
export const fastest = computed(() => fastestScramble(solves.value));
/** The scramble was replaced by another way to the same position. */
export const rerouted = signal(false);

let scramble: Scramble | null = null;
/** The cube is mixed already, so the timer begins with that. */
let startsMixed = false;

/** The cube is mixed well enough. A solve from anywhere else would be a best time that isn't one. */
export const canSolveNow = computed(() => isMixed(facelets.value));

/** Goes to the timer and solves the cube as it is now. */
export function solveAsItIs(): void {
  startsMixed = canSolveNow.value;
  goTo('timer');
}

/** Counts requests, so that an outdated answer from the solver can be ignored. */
let request = 0;

export const receiver: TurnReceiver = {
  turn(turn, cubeTime, hostTime) {
    const phase = session.phase;
    batch(() => {
      rerouted.value = false;
      if (phase === 'scrambling') learnPicture(turn, SCRAMBLE_HOLD);
      else learnTurn(turn);
      session.turn(turn, cubeTime, hostTime);
      if (phase === 'scrambling' && session.phase === 'ready') confirmHold(SCRAMBLE_HOLD);
      if (phase === 'ready' && session.phase === 'solving') {
        lost.value = '';
        isStuck.value = false;
      }
      update();
      // Somebody has repeated an algorithm until the cube was solved again. Then the scramble fits as it is.
      if (session.tracker?.fix.length && session.facelets === SOLVED) void routeToScramble();
    });
  },
  rotated: (rotation, at) => session.rotate(rotation, at),
  moved() {
    const wasSolving = session.phase === 'solving';
    const wasMixed = startsMixed;
    startsMixed = false;
    session.setFacelets(facelets.value);
    if (wasSolving && cube.value) {
      // A running solve just continues from the corrected position.
      if (facelets.value !== SOLVED) return;
      tell("This solve doesn't count, because the app had lost track of your cube.");
      return void newScramble();
    }
    // The inspection was for another position. Without this, two turns of a cube marked as solved would be a solve.
    if (session.phase === 'ready') session.reset();
    expectHold(SCRAMBLE_HOLD);
    if (!cube.value) {
      if (wasSolving) noteLost('solve');
      request++;
      scramble = null;
      session.reset();
      return update();
    }
    if (wasMixed) {
      scramble = null;
      session.reset();
      return useOwnScramble();
    }
    void (scramble ? routeToScramble() : newScramble());
  },
  handOver() {
    // The time that somebody else has looked at the cube doesn't count.
    if (session.phase === 'ready') return inspectAgain();
    // Nobody can finish the solve of somebody else.
    if (session.phase !== 'solving') return;
    tell("This solve isn't saved, because guest mode was switched on or off.");
    void newScramble();
  },
};

/** Called when another page takes over. An unfinished solve doesn't count. */
export function leaveTimer(): void {
  if (session.phase === 'solving') tell("Your solve isn't saved, because you left the timer.");
  lost.value = '';
  isStuck.value = false;
  request++;
  if (session.phase !== 'scrambling') scramble = null;
  session.reset();
}

export async function newScramble(): Promise<void> {
  const mine = ++request;
  session.reset();
  scramble = null;
  update();
  const next = await scrambler.next();
  if (mine !== request) return;
  scramble = next;
  await routeToScramble();
}

/** Shows the way from the cube's current position to the scramble. */
async function routeToScramble(isDetour = false): Promise<void> {
  if (!scramble) return;
  const mine = ++request;
  const { turns, target } = scramble;
  for (;;) {
    const from = session.facelets;
    const route = from === SOLVED ? turns : await scrambler.route(from, target);
    // Meanwhile the user may have reached the scramble or used their own.
    if (mine !== request || session.phase === 'ready' || session.phase === 'solving') return;
    if (from !== session.facelets) continue; // turned while the solver was busy
    session.setScramble(turns, route);
    rerouted.value = isDetour;
    return update();
  }
}

export function useOwnScramble(): void {
  request++;
  session.useCurrentPosition();
  update();
}

// Another tab may change this as well.
settings.subscribe(({ inspection }) => {
  if (session.inspection === inspection) return;
  session.inspection = inspection;
  update();
});

isNew.subscribe((isNew) => {
  session.hasPenalties = !isNew;
  update();
});

export function scrambleDemo(): void {
  const { tracker } = session;
  if (tracker) playDemo(tracker.remaining);
}

/** Solves the demo cube, where somebody can hardly do that themselves. The phone app brings this. */
export const demoSolver = signal<(() => void) | null>(null);

/** Somebody has given up on a solve that took long, or has just begun. Then there is a way to finish it with help. */
export const isStuck = signal(false);
/** Whoever is faster knows how to solve a cube. */
const LONG_SOLVE = 60_000;

/** Throws the running solve away. */
export function discardSolve(): void {
  isStuck.value = isNew.value || session.elapsed > LONG_SOLVE;
  void newScramble();
}

/** What the button for that does. The phone app asks first, because its button is where the hands are. */
export const discard = signal<() => void>(discardSolve);

/** Gives the whole time to look at the cube again. */
export function inspectAgain(): void {
  session.inspectAgain();
  update();
}

function finish(result: SolveResult): void {
  const solve: Solve = { id: crypto.randomUUID(), date: new Date().toISOString(), ...result };
  lastSolveId.value = solve.id;
  judged.value = solve.penalty;
  void addSolve(solve);
  if (newRecords.value.includes(SINGLE)) play('best');
  void newScramble();
}
