import { describe, expect, it } from 'vitest';
import { caseById, setById } from '../src/algs/library';
import { crossLength } from '../src/cross/table';
import { HOLDS, type Hold } from '../src/cube/geometry';
import { applyTurn, applyTurns, formatTurn, type Facelets } from '../src/cube/model';
import { CROSS_VIEWS, isCornerSolved, isCrossSolved, isSlotSolved } from '../src/cube/pieces';
import { isReached } from '../src/cube/stages';
import { analyse, nameOf, type Analysis } from '../src/timer/analysis';
import { breakDown, type Breakdown } from '../src/timer/breakdown';
import { noticeable, pausesOf } from '../src/timer/pauses';
import { readRecording, type Recording } from '../src/timer/recording';
import { asSeenBy } from '../src/train/setup';
import { robotSolve } from './robot';
import { CROSS, F_SUNE, HEADLIGHTS, LINE, PAIRS, solveWith, T_PERM, UA } from './solveWith';

interface Looked extends Analysis {
  breakdown: Breakdown;
  recording: Recording;
  /** The position before every quarter turn, and the one at the end. */
  states: Facelets[];
}

function look(recording: Recording): Looked {
  const turns = readRecording(recording);
  const breakdown = breakDown(recording)!;
  const states = [recording.start];
  for (const { turn } of turns) states.push(applyTurn(states.at(-1)!, turn));
  return { ...analyse(recording, breakdown, pausesOf(turns, breakdown), ({ algs }) => algs), breakdown, recording, states };
}

const lookAt = (parts: string[], hold: Hold = HOLDS[0]) => look(solveWith(parts, hold).recording);
/** No shorter way leads to it. */
const SHORT_CROSS = "R F' L2";

const find = ({ lines }: Analysis, name: string) => lines.find((line) => nameOf(line) === name)!;

/** Whatever happened in a solve, this has to be true. */
function check({ lines, detours, breakdown: { cross, steps }, recording, states }: Looked) {
  const turns = readRecording(recording);
  // Every turn is in exactly one line and in one of its moves.
  expect(lines[0].from).toBe(0);
  expect(lines.at(-1)!.to).toBe(turns.length);
  lines.forEach((line, i) => {
    if (i) expect(line.from).toBe(lines[i - 1].to);
    expect(line.played[0].from).toBe(line.from);
    expect(line.played.at(-1)!.to).toBe(line.to);
    line.played.forEach((played, n) => {
      if (n) expect(played.from).toBe(line.played[n - 1].to);
      expect(applyTurns(states[played.from], played.turn ? [played.turn] : [])).toBe(states[played.to]);
    });
    if (!line.better) return;
    // A better way is shorter and gets at least as far.
    expect(line.better.length).toBeLessThan(line.turns);
    const end = applyTurns(states[line.from], line.better);
    if (line.algCase) return expect(isReached(end, line.algCase.stage, cross)).toBe(true);
    const { slots } = CROSS_VIEWS[cross];
    expect(isCrossSolved(end, CROSS_VIEWS[cross])).toBe(true);
    if (line.step === 'cross') return;
    for (const slot of slots) {
      if (line.step === 'corners' && isCornerSolved(states[line.to], slot)) expect(isCornerSolved(end, slot)).toBe(true);
      if (line.step !== 'corners' && isSlotSolved(states[line.to], slot)) expect(isSlotSolved(end, slot)).toBe(true);
    }
  });
  const list = lines.filter(({ step }) => step === 'cross').flatMap(({ played }) => played);
  for (const { from, to, mark } of list) {
    const change = crossLength(states[to], cross) - crossLength(states[from], cross);
    expect(mark).toBe(change < 0 ? 'closer' : change > 0 ? 'away' : 'idle');
  }
  detours.forEach((detour, i) => {
    expect(detour.time).toBeGreaterThanOrEqual(noticeable(steps.at(-1)!.end));
    if (i) expect(detour.time).toBeLessThanOrEqual(detours[i - 1].time);
    if (!detour.wrong) return expect(detour.better.length).toBeLessThan(detour.turns);
    expect(detour.better.length).toBeLessThanOrEqual(detour.turns);
    expect(isCrossSolved(applyTurns(states[detour.index], detour.better), CROSS_VIEWS[cross])).toBe(true);
    expect(detour.better).toHaveLength(crossLength(states[detour.index], cross));
    expect(detour.index).toBeLessThan(detour.line.to);
  });
}

describe('the analysis of a solve', () => {
  it('holds true for solves with every method', () => {
    for (let i = 0; i < 24; i++) {
      const way = { pairs: i % 2 === 0, looks: i % 4 < 2, think: 1 + (i % 3), turn: 0.2 };
      check(look(robotSolve(way, HOLDS[i % HOLDS.length]).recording));
    }
  });

  it('marks a wrong turn in the cross and shows the way from there', () => {
    // D takes three edges out again. After some more turns, it goes back.
    const analysis = lookAt(["R F' L", "D R U", "U' R' D' L", ...PAIRS, F_SUNE, T_PERM]);
    check(analysis);
    const [cross] = analysis.lines;
    expect(cross.played.map(({ mark }) => mark)).toEqual(['closer', 'closer', 'idle', 'away', 'away', 'idle', 'idle', 'closer', 'closer', 'closer']);
    expect(cross.isClean).toBe(false);
    expect(analysis.detours).toHaveLength(1);
    expect(analysis.detours[0]).toMatchObject({ index: 3, line: cross, wrong: { lost: 3 }, turns: 1 });
    expect(analysis.detours[0].better).toHaveLength(1);
  });

  it('counts how much longer a cross was', () => {
    const analysis = lookAt(["R F' L2 D", "R2 U B2", ...PAIRS, F_SUNE, T_PERM]);
    check(analysis);
    const [cross] = analysis.lines;
    expect(cross.better).toHaveLength(crossLength(analysis.states[0], analysis.breakdown.cross));
  });

  it('has little to say about a good solve', () => {
    const { lines, detours, states, breakdown } = lookAt([SHORT_CROSS, ...PAIRS, F_SUNE, T_PERM]);
    const [cross] = lines;
    expect(crossLength(states[0], breakdown.cross)).toBe(cross.turns);
    expect(cross).toMatchObject({ better: null, isClean: true });
    expect(cross.played.every(({ mark }) => mark === 'closer')).toBe(true);
    // Three turns more than needed in the second pair are worth a hint, but they cost less than a second.
    expect(lines.filter(({ better }) => better).map((line) => [nameOf(line), line.turns, line.better!.length])).toEqual([['Pair 2', 8, 5]]);
    expect(detours).toEqual([]);
  });

  it('finds the short way for a pair', () => {
    // Six times the same four turns change nothing.
    const around = "R U R' U' ".repeat(6);
    const analysis = lookAt([SHORT_CROSS, `${around} ${PAIRS[0]}`, ...PAIRS.slice(1), F_SUNE, T_PERM]);
    check(analysis);
    const first = find(analysis, 'Pair 1');
    expect(first.better!.length).toBeLessThanOrEqual(4);
    expect(first.isClean).toBe(false);
    expect(find(analysis, 'Pair 3')).toMatchObject({ better: null, isClean: true });
    // The pair falls into place early, so the rest of these turns belongs to the second one.
    expect(analysis.detours.map(({ line }) => line)).toEqual([first, find(analysis, 'Pair 2')]);
    expect(analysis.detours[0]).toMatchObject({ index: first.from, turns: first.turns, wrong: null, better: first.better });
  });

  it('measures the last layer by its algorithms', () => {
    const { lines } = lookAt([CROSS, ...PAIRS, `U2 ${F_SUNE}`, `${T_PERM} U`]);
    expect(lines.slice(-2).map((line) => [nameOf(line), line.better, line.isClean])).toEqual([
      ['OLL Sune', null, true],
      ['PLL Headlights', null, true],
    ]);
    const long = lookAt([CROSS, ...PAIRS, `U ${"R U R' U' ".repeat(6)} ${F_SUNE}`, T_PERM]);
    check(long);
    const oll = find(long, 'OLL Sune');
    expect(oll.better).toHaveLength(8);
    expect(oll.isClean).toBe(false);
    expect(long.detours[0].line).toBe(oll);
  });

  it('never calls a way shorter that does only half of the work', () => {
    // A Sune that runs right into a T permutation, as fast hands turn it. The top never has one colour before the end.
    const analysis = lookAt([CROSS, ...PAIRS, "R U R' U R U' R' U' R' F R2 U' R' U' R U R' F'"]);
    check(analysis);
    expect(analysis.breakdown.steps.at(-1)!.skipped).toBe(true);
    expect(analysis.lines.at(-1)).toMatchObject({ step: 'oll', better: null });
    expect(analysis.detours).toEqual([]);
  });

  it('never says that an algorithm of the app for a pair cost time', () => {
    let seen = 0;
    for (const { algs, label } of setById('f2l').cases) {
      // At ten turns per second and without stops, three turns are already worth a word.
      const { recording, ends } = solveWith([SHORT_CROSS, ...PAIRS.slice(0, 3), `y ${algs[0]}`, F_SUNE, T_PERM], HOLDS[0], 0);
      const analysis = look(recording);
      check(analysis);
      // If another pair falls into place early, the rest of its turns belongs to this one.
      if (find(analysis, 'Pair 4').from !== ends[3]) continue;
      seen++;
      expect(analysis.detours.filter(({ line }) => line.part === 'Pair 4'), label).toEqual([]);
    }
    expect(seen).toBeGreaterThan(30);
  });

  it('puts turns together, except where the hands stood still', () => {
    const analysis = lookAt([CROSS, 'U', `U ${PAIRS[0]}`, ...PAIRS.slice(1), F_SUNE, T_PERM]);
    const seen = analysis.lines[1].played.map(({ turn, stop }) => [turn && formatTurn(asSeenBy(HOLDS[0], turn)), stop]);
    expect(seen.slice(0, 3)).toEqual([['U', 1000], ['U2', 1000], ['R', 0]]);
    // There and back is one move that did nothing.
    const back = lookAt([CROSS, `U U' ${PAIRS[0]}`, ...PAIRS.slice(1), F_SUNE, T_PERM]);
    expect(formatTurn(asSeenBy(HOLDS[0], back.lines[1].played[0].turn!))).toBe('U');
    const nothing = lookAt([CROSS, `R R' ${PAIRS[0]}`, ...PAIRS.slice(1), F_SUNE, T_PERM]);
    expect(nothing.lines[1].played[0].turn).toBeNull();
  });

  it('tells what was solved by luck', () => {
    const luck = (...parts: string[]) => lookAt([CROSS, ...PAIRS, ...parts]).luck.map(({ what, odds }) => `${what} 1/${odds}`);
    expect(luck(LINE, F_SUNE, HEADLIGHTS, UA)).toEqual([]);
    expect(luck(T_PERM)).toEqual(['OLL 1/216', 'PLL edges 1/12']);
    expect(luck(LINE, F_SUNE, UA)).toEqual(['PLL corners 1/6']);
    // Somebody who knows the full case doesn't need luck.
    expect(luck(LINE, F_SUNE, caseById('pll-ja')!.algs[0])).toEqual([]);
  });

  it('is quick enough to open a solve', () => {
    const solves = Array.from({ length: 10 }, () => robotSolve({ pairs: false, looks: false, think: 1, turn: 0.2 }, HOLDS[0]).recording);
    look(solves[0]);
    const start = performance.now();
    for (const recording of solves) look(recording);
    const perSolve = (performance.now() - start) / solves.length;
    if (process.env.SHOW_TIMING) process.stderr.write(`${perSolve.toFixed(0)} ms per analysis\n`);
    expect(perSolve).toBeLessThan(1000);
  });
});
