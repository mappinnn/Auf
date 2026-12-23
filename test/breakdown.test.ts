import { describe, expect, it } from 'vitest';
import { caseById, crossOf } from '../src/algs/library';
import { HOLDS, type Hold } from '../src/cube/geometry';
import { applyTurns, invert, SOLVED, type Turn } from '../src/cube/model';
import { parseAlg, resolve } from '../src/cube/notation';
import { randomScramble } from '../src/scramble/solver';
import { breakDown, type Learned } from '../src/timer/breakdown';
import { cleanRecording, createRecording, readRecording } from '../src/timer/recording';

const quarters = (turns: Turn[]): Turn[] =>
  turns.flatMap(({ face, amount }): Turn[] =>
    amount === 2 ? [{ face, amount: 1 }, { face, amount: 1 }] : [{ face, amount }],
  );

/** Plays a solve in which every part takes one second to recognise and 100 ms per turn. */
function solveWith(parts: string[], hold: Hold) {
  const turns: Turn[] = [];
  const times: number[] = [];
  const ends: number[] = [];
  let time = -1000;
  let held = hold;
  for (const part of parts) {
    const played = resolve(parseAlg(part), held);
    held = played.hold;
    time += 900;
    for (const turn of quarters(played.turns)) {
      turns.push(turn);
      times.push((time += 100));
    }
    ends.push(turns.length);
  }
  const start = applyTurns(SOLVED, invert(turns));
  return { recording: createRecording(start, turns, times), ends };
}

/** After every y another slot is at the front right. */
const PAIRS = ["U (R U' R')", "y U' (R U R') U (R U R')", "y (R U R')", "y U' (R U' R') U (R U R')"];
const CROSS = "D F' R2 B L'";
const F_SUNE = "R U R' U R U2 R'";
const LINE = "F R U R' U' F'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
const HEADLIGHTS = caseById('pll2-headlights')!.algs[0];
const UA = caseById('pll2-ua')!.algs[0];

describe('breakdown', () => {
  it('finds cross, pairs, OLL and PLL on every cross colour', () => {
    for (const hold of HOLDS) {
      const { recording, ends } = solveWith([CROSS, ...PAIRS, F_SUNE, T_PERM], hold);
      const result = breakDown(recording)!;
      expect(result.cross).toBe(crossOf(hold));
      expect(result.steps.map((step) => step.id)).toEqual(['cross', 'f2l', 'oll', 'pll']);
      expect(result.steps.map((step) => step.to)).toEqual([ends[0], ends[4], ends[5], ends[6]]);
      expect(result.steps[1].parts.map((part) => part.to)).toEqual(ends.slice(1, 5));
      expect(result.steps[2].algCase?.label).toBe('Full OLL 27');
      expect(result.steps[3].algCase?.label).toBe('Full PLL T');
    }
  });

  it('splits time into recognition and execution without losing any', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, F_SUNE, T_PERM], HOLDS[0]);
    const { steps } = breakDown(recording)!;
    const total = readRecording(recording).at(-1)!.time;
    expect(steps[0].start).toBe(0);
    expect(steps.at(-1)!.end).toBe(total);
    steps.slice(1).forEach((step, i) => expect(step.start).toBe(steps[i].end));
    expect(steps[2].recognition).toBe(1000);
    expect(steps[2].end - steps[2].start).toBe(1000 + 700);
    expect(steps[2].turns).toBe(7);
  });

  it('names both halves of a 2-look last layer', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, LINE, F_SUNE, HEADLIGHTS, UA], HOLDS[5]);
    const { steps, cases } = breakDown(recording)!;
    expect(steps[2].parts.map((part) => part.label)).toEqual(['Edges', 'Corners']);
    expect(steps[3].parts.map((part) => part.label)).toEqual(['Corners', 'Edges']);
    expect(cases.map(({ algCase }) => algCase.label)).toEqual(['OLL Line', 'OLL Sune', 'PLL Headlights', 'PLL Ua']);
  });

  it('adds up every look of a step', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, LINE, F_SUNE, HEADLIGHTS, UA], HOLDS[0]);
    const { steps } = breakDown(recording)!;
    expect(steps.map(({ recognition }) => recognition)).toEqual([0, 4000, 2000, 2000]);
  });

  it('sees one look if the last layer took only one algorithm each', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, F_SUNE, `${T_PERM} U`], HOLDS[0]);
    const { steps, cases } = breakDown(recording)!;
    expect(steps[3].parts).toEqual([]);
    // The T permutation is also the way to swap the corners in 2-look PLL. Here, it happened to do the edges as well.
    expect(cases.map(({ algCase }) => algCase.label)).toEqual(['OLL Sune', 'PLL Headlights']);

    const full = caseById('oll-21')!.algs[0];
    const dot = caseById('oll-1')!.algs[0];
    for (const [alg, label] of [[full, 'OLL H'], [dot, 'Full OLL 1']]) {
      const { cases: looks } = breakDown(solveWith([CROSS, ...PAIRS, alg, T_PERM], HOLDS[0]).recording)!;
      expect(looks[0].algCase.label).toBe(label);
    }
  });

  it('calls a case by the name of the set that the user has learned', () => {
    const labels = (alg: string, learned?: Learned) =>
      breakDown(solveWith([CROSS, ...PAIRS, F_SUNE, alg], HOLDS[0]).recording, learned)!.cases.map(({ algCase }) => algCase.label).at(-1);
    const algsOf: Learned['algsOf'] = ({ algs }) => algs;
    const never = { algsOf, hasTrained: () => false };
    // From every side, and with the top lined up before and after it.
    for (const alg of [T_PERM, `U ${T_PERM} U'`, `y ${T_PERM}`, `U2 y' ${T_PERM} U2`]) expect(labels(alg, never)).toBe('PLL Headlights');
    expect(labels(T_PERM, { algsOf, hasTrained: ({ id }) => id === 'pll-t' })).toBe('Full PLL T');
    // Nobody turns this one for a 2-look case.
    const [ja] = caseById('pll-ja')!.algs;
    expect(labels(ja, never)).toBe('Full PLL Ja');
    // An own algorithm for one half counts as well.
    expect(labels(ja, { ...never, algsOf: (item) => (item.id === 'pll2-headlights' ? [ja] : item.algs) })).toBe('PLL Headlights');
  });

  it('handles steps that were done by luck', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, F_SUNE], HOLDS[0]);
    const { steps } = breakDown(recording)!;
    // Sune from this side leaves a permutation or not, but the steps always add up.
    expect(steps[3].end).toBe(readRecording(recording).at(-1)!.time);
    expect(steps[3].skipped).toBe(true);

    const { recording: pllOnly } = solveWith([T_PERM], HOLDS[0]);
    const only = breakDown(pllOnly)!;
    expect(only.steps.map((step) => step.skipped)).toEqual([true, true, true, false]);
  });

  it('copes with solves that follow no method at all', () => {
    for (let i = 0; i < 5; i++) {
      const { turns, target } = randomScramble();
      const solution = quarters(invert(turns));
      const recording = createRecording(target, solution, solution.map((_, n) => n * 150));
      const { steps } = breakDown(recording)!;
      expect(steps.reduce((sum, step) => sum + step.end - step.start, 0)).toBe((solution.length - 1) * 150);
      expect(steps.every((step) => step.end >= step.start)).toBe(true);
    }
  });

  it('is fast enough for thousands of solves', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, LINE, F_SUNE, HEADLIGHTS, UA], HOLDS[0]);
    const start = performance.now();
    for (let i = 0; i < 200; i++) breakDown(recording);
    const perSolve = (performance.now() - start) / 200;
    expect(perSolve).toBeLessThan(5);
    if (process.env.SHOW_TIMING) process.stderr.write(`${perSolve.toFixed(2)} ms per breakdown\n`);
  });

  it('gives no breakdown if a turn got lost', () => {
    const { recording } = solveWith([CROSS, ...PAIRS, F_SUNE], HOLDS[0]);
    const gap = { ...recording, turns: recording.turns.slice(1), gaps: recording.gaps.slice(1) };
    expect(breakDown(gap)).toBeNull();
  });

  it('recognises damaged recordings', () => {
    const { recording } = solveWith([F_SUNE], HOLDS[0]);
    expect(cleanRecording(recording)).toEqual(recording);
    expect(cleanRecording(JSON.parse(JSON.stringify(recording)))).toEqual(recording);
    for (const bad of [null, {}, { ...recording, gaps: [1] }, { ...recording, turns: 'RX' }, { ...recording, start: 'U' }]) {
      expect(cleanRecording(bad)).toBeNull();
    }
  });
});
