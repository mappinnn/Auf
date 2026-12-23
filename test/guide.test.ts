import { describe, expect, it } from 'vitest';
import { caseById, crossOf, setById } from '../src/algs/library';
import { ALL_TURNS, bestCross } from '../src/cross/table';
import { FACES, HOLDS, OPPOSITE, type Face } from '../src/cube/geometry';
import { applyTurns, SOLVED, type Facelets } from '../src/cube/model';
import { inverseOf, parseAlg, resolve } from '../src/cube/notation';
import { CROSS_VIEWS, isCrossSolved } from '../src/cube/pieces';
import { easyAlg, isJoined, nextPair, pairCase, whereIs, type AlgOf } from '../src/guide/pairs';
import { stepsDone, stepsFor } from '../src/guide/steps';
import type { Plan } from '../src/guide/course';
import { hintFor } from '../src/guide/words';
import { turnTopFirst } from '../src/train/guide';
import { trainingHold } from '../src/train/hold';

const algOf: AlgOf = (item) => easyAlg(item, item.algs[0], false);

/** A cube with only the cross done. */
function afterCross(cross: Face): Facelets {
  const target = applyTurns(SOLVED, Array.from({ length: 30 }, () => ALL_TURNS[Math.floor(Math.random() * ALL_TURNS.length)]));
  return applyTurns(target, bestCross(target, cross, (turn) => turn));
}

describe('finding pairs', () => {
  it('knows every case of a pair, from all sides', () => {
    const { cases } = setById('f2l');
    expect(new Set(cases.map(({ id }) => id)).size).toBe(41);
    const places = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const cross = FACES[i % 6];
      const position = afterCross(cross);
      for (const slot of CROSS_VIEWS[cross].slots) {
        const item = pairCase(position, slot, cross);
        if (item) places.add(item.id);
      }
    }
    expect(places.size).toBeGreaterThan(38);
  });

  it('fills all four slots of any cube, whatever is stuck, in few turns', () => {
    const lengths: number[] = [];
    let mostSteps = 0;
    for (let i = 0; i < 240; i++) {
      const cross = FACES[i % 6];
      let position = afterCross(cross);
      let hold = trainingHold(cross);
      let turns = 0;
      let steps = 0;
      while (stepsDone(position, cross, 'two') < 5) {
        const plan = nextPair(position, hold, algOf)!;
        const before = stepsDone(position, cross, 'two');
        position = applyTurns(position, plan.turns);
        hold = plan.hold;
        turns += plan.turns.length;
        expect(isCrossSolved(position, CROSS_VIEWS[cross])).toBe(true);
        const after = stepsDone(position, cross, 'two');
        expect(after).toBeGreaterThanOrEqual(plan.kind === 'insert' ? before + 1 : before);
        expect(plan.hold.up).toBe(OPPOSITE[cross]);
        if (++steps > 9) throw new Error('goes round in circles');
      }
      mostSteps = Math.max(mostSteps, steps);
      lengths.push(turns);
    }
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    expect(mean).toBeLessThan(36);
    expect(mostSteps).toBeLessThanOrEqual(7);
  });

  it('never shows slices or wide turns when there is an easier way', () => {
    for (const item of setById('f2l').cases) {
      const alg = easyAlg(item, item.algs[0], false);
      if (item.algs.some((other) => !/[MSErlfudb]/.test(other))) expect(alg).not.toMatch(/[MSErlfudb]/);
      expect(easyAlg(item, item.algs.at(-1)!, true)).toBe(item.algs.at(-1));
    }
  });

  it('tells how a pair goes in, and is right about whether it is together by then', () => {
    let split = 0;
    let all = 0;
    for (let i = 0; i < 200; i++) {
      const position = afterCross('U');
      const plan = nextPair(position, trainingHold('U'), algOf)!;
      if (plan.kind !== 'insert') continue;
      all++;
      if (plan.parts) {
        const { at, isJoined: isTogether } = plan.parts;
        const moves = turnTopFirst(parseAlg(plan.alg), plan.topTurns);
        const rest = moves.slice(at).filter(({ name }) => name !== 'U' && name !== 'y');
        const start = moves.length - 3;
        expect(rest.length).toBeGreaterThanOrEqual(2);
        if (rest.length === 2) expect(isJoined(applyTurns(position, resolve(moves.slice(0, start), plan.hold).turns), plan.slot)).toBe(isTogether);
        if (at) split++;
      }
      expect(parseAlg(plan.alg)[0].name).not.toBe('y');
    }
    expect(split).toBeGreaterThan(all / 2);
  });
});

describe('the hint for a pair', () => {
  it('says that the pieces are together already only if both are on top', () => {
    const hold = trainingHold('U');
    let joined = 0;
    for (const { id, algs } of setById('f2l').cases) {
      const start = applyTurns(SOLVED, inverseOf(parseAlg(algs[0]), hold));
      for (const top of ['', 'U', 'U2', "U'"]) {
        const position = applyTurns(start, resolve(parseAlg(top), hold).turns);
        const pair = nextPair(position, hold, algOf);
        if (pair?.kind !== 'insert') continue;
        const { slot } = pair;
        const isOnTop = whereIs(position, slot.corner, slot, 'U') === 'top' && whereIs(position, slot.edge, slot, 'U') === 'top';
        const says = hintFor({ kind: 'pair', pair } as Plan, position, 'U').idea.startsWith('They are together already');
        expect([id, top, says]).toEqual([id, top, isOnTop && isJoined(position, slot)]);
        if (says) joined++;
      }
    }
    expect(joined).toBeGreaterThan(0);
  });
});

describe('steps of a guided solve', () => {
  it('are nine with 2-look OLL and PLL and seven without', () => {
    expect(stepsFor('two')).toHaveLength(9);
    expect(stepsFor('full')).toHaveLength(7);
    expect(stepsDone(SOLVED, 'U', 'two')).toBe(9);
    expect(stepsDone(applyTurns(SOLVED, [{ face: 'D', amount: 1 }]), 'U', 'full')).toBe(7);
    for (const hold of HOLDS) expect(stepsDone(SOLVED, crossOf(hold), 'two')).toBe(9);
    expect(caseById('f2l-1')).toBeDefined();
  });
});
