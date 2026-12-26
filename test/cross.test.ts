import { describe, expect, it } from 'vitest';
import { crossLength, crossSetup, LONGEST_CROSS, shortestCrosses } from '../src/cross/table';
import { FACES } from '../src/cube/geometry';
import { applyTurns, invert, parseTurns, SOLVED } from '../src/cube/model';
import { CROSS_VIEWS, isCrossSolved } from '../src/cube/pieces';
import { randomScramble } from '../src/scramble/solver';

describe('the cross table', () => {
  it('knows the way for every colour', () => {
    for (const cross of FACES) {
      expect(crossLength(SOLVED, cross)).toBe(0);
      for (let i = 0; i < 15; i++) {
        const { target } = randomScramble();
        const ways = shortestCrosses(target, cross);
        expect(ways.length).toBeGreaterThan(0);
        for (const way of ways.slice(0, 20)) {
          expect(way).toHaveLength(crossLength(target, cross));
          expect(way.length).toBeLessThanOrEqual(LONGEST_CROSS);
          expect(isCrossSolved(applyTurns(target, way), CROSS_VIEWS[cross])).toBe(true);
        }
        expect(new Set(ways.map((way) => JSON.stringify(way))).size).toBe(ways.length);
      }
    }
  });

  it('counts what is known by hand', () => {
    const after = (text: string) => applyTurns(SOLVED, invert(parseTurns(text)));
    expect(crossLength(after('R'), 'D')).toBe(1);
    expect(crossLength(after('U2 U'), 'D')).toBe(0);
    expect(crossLength(after('R2 L2'), 'D')).toBe(2);
    // The four edges of the bottom go to the top one by one, and back in the same number of turns.
    expect(crossLength(after('R2 L2 F2 B2'), 'D')).toBe(4);
    // Opposite layers in another order are the same way.
    expect(shortestCrosses(after('R L'), 'D')).toEqual([parseTurns('R L')]);
  });

  it('is computed in a moment', () => {
    const { target } = randomScramble(); // the solver takes longer to get ready
    const start = performance.now();
    crossLength(target, 'B');
    expect(performance.now() - start).toBeLessThan(1500);
    const all = performance.now();
    let most = 0;
    for (let i = 0; i < 50; i++) most = Math.max(most, shortestCrosses(randomScramble().target, 'B').length);
    if (process.env.SHOW_TIMING) process.stderr.write(`${((performance.now() - all) / 50).toFixed(1)} ms per cross, at most ${most} ways\n`);
  });

  it('leads to crosses of every length without showing the way back', () => {
    for (const cross of ['U', 'F'] as const) {
      let from = randomScramble().target;
      for (let length = 1; length <= LONGEST_CROSS; length++) {
        for (let i = 0; i < 12; i++) {
          const turns = crossSetup(from, cross, length);
          const start = applyTurns(from, turns);
          expect(crossLength(start, cross)).toBe(length);
          expect(turns.length).toBeLessThan(14);
          // Undoing the last few turns doesn't solve it.
          for (let back = 1; back <= length + 1; back++) {
            expect(crossLength(applyTurns(start, invert(turns).slice(0, back)), cross)).toBeGreaterThan(0);
          }
          from = applyTurns(start, shortestCrosses(start, cross)[0]);
        }
      }
    }
  });
});
