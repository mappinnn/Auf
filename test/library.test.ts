import { describe, expect, it } from 'vitest';
import { caseById, identify, PICTURE_HOLD, pictureOf, SETS, setById, solves, topTurnsBefore } from '../src/algs/library';
import { HOLDS, OPPOSITE } from '../src/cube/geometry';
import { applyTurn, applyTurns, SOLVED } from '../src/cube/model';
import { inverseOf, parseAlg } from '../src/cube/notation';
import { isReached, variants } from '../src/cube/stages';

const startOf = (alg: string, hold = PICTURE_HOLD) => applyTurns(SOLVED, inverseOf(parseAlg(alg), hold));

describe('algorithm library', () => {
  it('has all cases of every set, each one different', () => {
    expect(SETS.map((set) => [set.id, set.cases.length])).toEqual([
      ['f2l', 41], ['oll2', 10], ['pll2', 6], ['oll', 57], ['pll', 21],
    ]);
    for (const set of SETS) {
      const prints = set.cases.map((item) => item.stage + variants(startOf(item.algs[0]), item.stage, 'D').sort()[0]);
      expect(new Set(prints).size).toBe(set.cases.length);
    }
    const all = SETS.flatMap((set) => set.cases);
    expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
    expect(new Set(all.map((item) => item.label)).size).toBe(all.length);
  });

  it('solves every case with every algorithm listed for it', () => {
    for (const item of SETS.flatMap((set) => set.cases)) {
      const start = startOf(item.algs[0]);
      expect(isReached(start, item.stage, 'D'), item.label).toBe(false);
      for (const alg of item.algs) {
        expect(topTurnsBefore(start, parseAlg(alg), PICTURE_HOLD, item.stage), `${item.label}: ${alg}`).not.toBeNull();
      }
    }
  });

  it('fits every F2L algorithm without turning the top first, and draws the same picture for all', () => {
    for (const item of setById('f2l').cases) {
      for (const alg of item.algs) {
        expect(topTurnsBefore(startOf(item.algs[0]), parseAlg(alg), PICTURE_HOLD, 'f2l')).toBe(0);
        expect(pictureOf(item, alg)).toBe(pictureOf(item));
      }
    }
  });

  it('recognises every case on any cross colour, from any side and with the top turned', () => {
    for (const set of SETS) {
      set.cases.forEach((item, i) => {
        const hold = HOLDS[i % HOLDS.length];
        const start = applyTurn(startOf(item.algs.at(-1)!, hold), { face: hold.up, amount: 1 });
        expect(identify(start, set.id, OPPOSITE[hold.up])?.label).toBe(item.label);
      });
    }
  });

  it('finds no case on a solved cube', () => {
    expect(identify(SOLVED, 'oll', 'D')).toBeNull();
    expect(identify(SOLVED, 'pll', 'D')).toBeNull();
  });

  it('checks own algorithms', () => {
    const sune = caseById('oll2-sune')!;
    expect(solves("L U L' U L U2 L'", sune)).toBe(true); // another angle
    expect(solves("R U2 R' U' R U' R'", sune)).toBe(false); // that is the Antisune
    expect(solves("R U R'", sune)).toBe(false);
  });
});
