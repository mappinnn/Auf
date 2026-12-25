import { describe, expect, it } from 'vitest';
import type { GameRound, RushTry } from '../src/data/records';
import { casesOf } from '../src/game/cases';
import { averagesOf, hardest, isRow, partsOf, sharesOf, streaksOf, timeOf, timePerCase, usualTimes } from '../src/game/report';
import { LENGTH, OVERTIME, Rush } from '../src/game/rush';

const cases = casesOf('two');
const rushOf = () => {
  const rush = new Rush(cases.map((item) => ({ item, weight: 1 })));
  rush.start(1000);
  return rush;
};
const solution = { turns: 9, execution: 1500 };

describe('what a round notes about its cases', () => {
  it('tells finding a case and turning it apart', () => {
    const rush = rushOf();
    const { id } = rush.current!;
    rush.begin(2900);
    rush.begin(3500);
    rush.solve(4500, false, solution);
    expect(rush.tries).toEqual([{ caseId: id, outcome: 'solved', recognition: 2000, execution: 1500, lost: 0, turns: 9, mistakes: 0 }]);
  });

  it('counts wrong tries on their own', () => {
    const rush = rushOf();
    rush.begin(3000);
    rush.miss();
    rush.begin(6000);
    rush.miss();
    rush.solve(9000, false, solution);
    expect(rush.tries[0]).toMatchObject({ outcome: 'solved', recognition: 2000, execution: 1500, lost: 4500, mistakes: 2 });
    // The next case starts from the beginning.
    rush.begin(9700);
    rush.solve(11_000, false, { turns: 6, execution: 1000 });
    expect(rush.tries[1]).toMatchObject({ recognition: 1000, execution: 1000, lost: 0, mistakes: 0 });
  });

  it('keeps cases that were skipped, solved with help or not finished', () => {
    const rush = rushOf();
    rush.skip(3000);
    rush.begin(4000);
    rush.skip(4400);
    rush.solve(8000, true, solution);
    rush.begin(9000);
    expect(rush.check(1000 + LENGTH, true)).toBe(false);
    expect(rush.check(1000 + LENGTH + OVERTIME, true)).toBe(true);
    expect(rush.check(1000 + LENGTH + OVERTIME + 500)).toBe(true);
    expect(rush.tries.map(({ outcome, recognition, execution, lost }) => [outcome, recognition, execution, lost])).toEqual([
      ['skipped', 2000, 0, 0],
      ['skipped', 1000, 0, 400],
      ['helped', 2100, 1500, 0],
      ['open', 1000, 0, LENGTH + OVERTIME - 8000],
    ]);
  });

  it('leaves out nothing of the time', () => {
    for (let n = 0; n < 200; n++) {
      const rush = rushOf();
      let now = 1000;
      while (rush.phase === 'play') {
        now += Math.random() * 3000;
        if (Math.random() < 0.8) rush.begin(now);
        now += Math.random() * 3000;
        const dice = Math.random();
        if (dice < 0.2) rush.miss();
        else if (dice < 0.3) rush.skip(now);
        else rush.solve(now, dice < 0.4, { turns: 8, execution: Math.random() * 4000 });
        // The cube's clock and the one of the page don't fully agree, so the turns can seem to take longer than the case.
      }
      expect(rush.current).toBeNull();
      expect(rush.tries).toHaveLength(rush.number);
      expect(Math.abs(rush.tries.reduce((sum, item) => sum + timeOf(item), 0) - (now - 1000))).toBeLessThan(rush.number * 2);
      for (const { recognition, execution, lost } of rush.tries) expect(Math.min(recognition, execution, lost)).toBeGreaterThanOrEqual(0);
      const solved = rush.tries.filter(({ outcome }) => outcome === 'solved');
      expect(solved).toHaveLength(rush.score);
      expect(Math.max(0, ...streaksOf(rush.tries))).toBe(rush.longest);
      expect(streaksOf(rush.tries).filter(isRow)).toHaveLength(rush.rows);
      expect(rush.tries.reduce((sum, { mistakes }) => sum + mistakes, 0)).toBe(rush.mistakes);
    }
  });
});

const item = (changes: Partial<RushTry> = {}): RushTry => ({ caseId: 'pll-t', outcome: 'solved', recognition: 2000, execution: 3000, lost: 0, turns: 12, mistakes: 0, ...changes });
const round = (sums: Record<string, [number, number]>, score = 1): GameRound => ({
  id: crypto.randomUUID(), date: '2026-01-02T10:00:00.000Z', score, streak: 1, mistakes: 0, time: 60_000, turns: {}, rush: { set: 'two', cases: sums, missed: [] },
});

describe('the details of a round', () => {
  it('say where the time went', () => {
    const tries = [
      item(),
      item({ recognition: 1000, execution: 2000, lost: 4000, mistakes: 1 }),
      item({ outcome: 'helped', recognition: 5000, execution: 3000 }),
      item({ outcome: 'skipped', recognition: 1500, execution: 0, lost: 500 }),
      item({ outcome: 'open', recognition: 900, execution: 0 }),
    ];
    expect(sharesOf(tries)).toEqual([['recognition', 3000], ['execution', 5000], ['mistakes', 4000], ['missed', 10_000], ['open', 900]]);
    expect(sharesOf([item()])).toEqual([['recognition', 2000], ['execution', 3000]]);
    for (const one of tries) expect(partsOf(one).reduce((sum, [, time]) => sum + time, 0)).toBe(timeOf(one));
    expect(averagesOf(tries)).toEqual({ time: 6000, recognition: 1500, execution: 2500, turnsPerSecond: 4.8 });
    expect(averagesOf(tries.slice(2))).toBeNull();
    expect(streaksOf([item(), item(), ...tries])).toEqual([1, 2, 3, 1, 0, 0, 0]);
  });

  it('compare a case with other rounds only if it came up often enough', () => {
    const rounds = [round({ 'pll-t': [2, 8000], 'pll-h': [2, 4000] }), round({ 'pll-t': [1, 7000] })];
    expect([...usualTimes(rounds)]).toEqual([['pll-t', 5000]]);
    expect(timePerCase(round({ 'pll-t': [2, 8000], 'pll-h': [2, 4000] }, 4))).toBe(3000);
  });

  it('name the cases that cost the most time', () => {
    const tries = [
      item({ caseId: 'pll-h', recognition: 500 }),
      item({ caseId: 'pll-t', lost: 5000 }),
      item({ caseId: 'pll-t', lost: 4000 }),
      item({ caseId: 'pll-z', outcome: 'skipped', execution: 0, recognition: 6000 }),
      item({ caseId: 'pll-ua', outcome: 'open', recognition: 20_000 }),
    ];
    expect(hardest(tries, 2)).toEqual(['pll-t', 'pll-z']);
    expect(hardest(tries, 5)).toEqual(['pll-t', 'pll-z', 'pll-h']);
  });
});
