import { crossOf, identify, setById, type SetId } from '../src/algs/library';
import { ALL_TURNS, shortestCrosses } from '../src/cross/table';
import { HOLDS, rotateHold, type Hold } from '../src/cube/geometry';
import { applyTurn, applyTurns, SOLVED, type Facelets, type Turn } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { areTopCornersPlaced, areTopEdgesPlaced, CROSS_VIEWS, isCornerSolved, isCrossSolved, isSlotSolved } from '../src/cube/pieces';
import { isReached, type Stage } from '../src/cube/stages';
import { randomScramble } from '../src/scramble/solver';
import { createRecording, type Recording } from '../src/timer/recording';

/** Solves random scrambles the way people do, with one method or the other, and stops to think in between. */

export interface Habits {
  pairs: boolean;
  looks: boolean;
  /** Seconds to think before each part, and seconds per quarter turn. */
  think: number;
  turn: number;
  /** Turns at the start of the cross that lead nowhere. */
  detour?: number;
}

export interface RobotSolve {
  recording: Recording;
  scramble: Turn[];
  time: number;
  turns: number;
  /** The names of the parts in order, and the number of quarter turns after each. */
  parts: [name: string, to: number][];
}

/** Algorithms as single steps, because the robot tries thousands of them. */
const macros = new Map<string, { turns: Turn[]; from: number[] }>();
const LABELS = String.fromCharCode(...Array.from({ length: 54 }, (_, i) => 256 + i));
function macro(alg: string, side: Hold, top: Turn[]) {
  const key = alg + side.up + side.front + (top[0]?.amount ?? 0);
  let known = macros.get(key);
  if (!known) {
    const turns = [...top, ...resolve(parseAlg(alg), side).turns];
    known = { turns, from: [...applyTurns(LABELS, turns)].map((label) => label.charCodeAt(0) - 256) };
    macros.set(key, known);
  }
  return known;
}
const jump = (facelets: Facelets, from: number[]): Facelets => {
  let result = '';
  for (const i of from) result += facelets[i];
  return result;
};

const quarters = (turns: Turn[]): Turn[] =>
  turns.flatMap(({ face, amount }): Turn[] => (amount === 2 ? [{ face, amount: 1 }, { face, amount: 1 }] : [{ face, amount }]));

const LINE = "F R U R' U' F'";
const SUNE = "R U R' U R U2 R' U";
const CYCLE = "U R U' L' U R' U' L";
const RIGHT = "U R U' R' U' F' U F";
const LEFT = "U' L' U L U F U' F'";
const POP = "R U R' U'";

export function robotSolve(habits: Habits, hold: Hold = HOLDS[0], random = Math.random, from?: Facelets): RobotSolve {
  const { turns: scramble, target } = from ? { turns: [], target: from } : randomScramble();
  const cross = crossOf(hold);
  const view = CROSS_VIEWS[cross];
  let state = target;
  const all: Turn[] = [];
  const times: number[] = [];
  const parts: [string, number][] = [];
  let time = -habits.think * 1000;

  const play = (name: string, turns: Turn[], thinks = true) => {
    if (thinks) time += habits.think * 1000 * (0.4 + 1.2 * random());
    for (const turn of quarters(turns)) {
      time += habits.turn * 1000 * (0.7 + 0.6 * random());
      state = applyTurn(state, turn);
      all.push(turn);
      times.push(time);
    }
    parts.push([name, all.length]);
  };
  const sides = [0, 1, 2, 3].map((n) => rotateHold(hold, 'y', n));
  const tops = ([0, 1, 2, 3] as const).map((amount): Turn[] => (amount ? [{ face: hold.up, amount }] : []));
  /** The first of the algorithms that reaches the goal, from any side and with any turn of the top. */
  const find = (algs: string[], isGoal: (next: Facelets) => boolean): Turn[] | null => {
    for (const alg of algs) {
      for (const side of sides) {
        for (const top of tops) {
          const { turns, from } = macro(alg, side, top);
          if (isGoal(jump(state, from))) return turns;
        }
      }
    }
    return null;
  };

  // Nobody finds the shortest way at first, so the robot starts with some turns that don't help.
  const detour = Array.from({ length: habits.detour ?? 0 }, () => ALL_TURNS[Math.floor(random() * ALL_TURNS.length)]);
  play('cross', [...detour, ...shortestCrosses(applyTurns(state, detour), cross)[0]], false);

  const count = (is: (facelets: Facelets, slot: (typeof view.slots)[0]) => boolean, facelets: Facelets) =>
    isCrossSolved(facelets, view) ? view.slots.filter((slot) => is(facelets, slot)).length : -1;
  const fill = (name: string, algs: string[], is: typeof isSlotSolved) => {
    while (count(is, state) < 4) {
      const now = count(is, state);
      const step = find(algs, (next) => count(is, next) > now);
      if (step) play(name, step);
      // The piece is stuck in a wrong place, so it has to come out first.
      else {
        const stuck = [...sides].sort(() => random() - 0.5).find((side) => view.slots.some((slot) => !is(state, slot) && slot.faces.includes(side.front) && slot.faces.includes(rotateHold(side, 'y', 1).front)))!;
        play(`${name} out`, resolve(parseAlg(is === isSlotSolved && !habits.pairs ? RIGHT : POP), stuck).turns);
      }
    }
  };
  if (habits.pairs) {
    fill('pair', setById('f2l').cases.map((item) => item.algs[0]), isSlotSolved);
  } else {
    fill('corner', [1, 2, 3, 4, 5, 6].map((n) => `${POP} `.repeat(n)), isCornerSolved);
    fill('middle', [RIGHT, LEFT], isSlotSolved);
  }

  if (habits.looks) {
    const look = (set: SetId, stage: Stage) => {
      if (isReached(state, stage, cross)) return;
      const item = identify(state, set, cross)!;
      play(item.id, find(item.algs, (next) => isReached(next, stage, cross))!);
    };
    look('oll2', 'oll-edges');
    look('oll2', 'oll');
    look('pll2', 'pll-corners');
    look('pll2', 'pll');
  } else {
    const repeat = (name: string, alg: string, isDone: (facelets: Facelets) => boolean) => {
      // The fewest repetitions from the best side, as somebody finds out by trying.
      let ways = [{ at: state, turns: [] as Turn[] }];
      const seen = new Set([state]);
      while (!ways.some(({ at }) => isDone(at))) {
        ways = ways.flatMap(({ at, turns }) =>
          sides.flatMap((side) =>
            tops.flatMap((top) => {
              const step = macro(alg, side, top);
              const next = jump(at, step.from);
              if (seen.has(next)) return [];
              seen.add(next);
              return [{ at: next, turns: [...turns, ...step.turns] }];
            }),
          ),
        );
      }
      const { turns } = ways.find(({ at }) => isDone(at))!;
      if (turns.length) play(name, turns);
    };
    repeat('top cross', LINE, (next) => isReached(next, 'oll-edges', cross));
    repeat('place edges', SUNE, (next) => areTopEdgesPlaced(next, view));
    repeat('place corners', CYCLE, (next) => areTopEdgesPlaced(next, view) && areTopCornersPlaced(next, view));
    if (!isReached(state, 'pll', cross)) {
      const twist: Turn[] = [];
      let next = state;
      const add = (alg: string) => {
        const { turns } = resolve(parseAlg(alg), hold);
        twist.push(...turns);
        next = applyTurns(next, turns);
      };
      const corner = view.topCorners.find(({ faces }) => faces.includes(hold.front) && faces.includes(rotateHold(hold, 'y', 1).front))!;
      for (let i = 0; i < 4; i++) {
        while (next[corner.stickers[corner.faces.indexOf(hold.up)]] !== hold.up) add("R' D' R D");
        add('U');
      }
      play('turn corners', twist);
    }
  }
  if (state !== SOLVED) play('line up', tops.find((turns) => applyTurns(state, turns) === SOLVED)!, false);

  return { recording: createRecording(target, all, times.map((at) => at - times[0])), scramble, time: Math.round(times.at(-1)! - times[0]), turns: all.length, parts };
}
