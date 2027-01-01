import { describe, expect, it } from 'vitest';
import { caseById, type AlgCase } from '../src/algs/library';
import { RUSH_SETS, type Attempt, type GameRound } from '../src/data/records';
import { casesOf, knownCases, rushPool, slowCases } from '../src/game/cases';
import { bestScore, rushRounds, slowTurns, tunnelRounds } from '../src/game/pace';
import { BONUS, LENGTH, OVERTIME, ROW, Rush } from '../src/game/rush';

const cases = casesOf('two');
const even = (list: AlgCase[]) => list.map((item) => ({ item, weight: 1 }));
/** How a case was solved, if that doesn't matter. */
const SOLUTION = { turns: 8, execution: 400 };
const started = (list = cases, random = Math.random) => {
  const rush = new Rush(even(list), random);
  rush.start(1000);
  return rush;
};

describe('a round of Case Rush', () => {
  it('counts solved cases, and full rows win time', () => {
    const rush = new Rush(even(cases));
    expect(rush.left(500)).toBe(LENGTH);
    rush.start(1000);
    expect(rush).toMatchObject({ phase: 'play', number: 1, score: 0 });
    for (let i = 1; i <= ROW * 2; i++) expect(rush.solve(1000 + i * 1000, false, SOLUTION)).toBe(i % ROW ? 'right' : 'row');
    expect(rush).toMatchObject({ score: ROW * 2, streak: ROW * 2, rows: 2, number: ROW * 2 + 1 });
    expect(rush.length).toBe(LENGTH + 2 * BONUS);
    expect(rush.left(7000)).toBe(LENGTH + 2 * BONUS - 6000);
    const sums = Object.values(rush.times);
    expect(sums.reduce((sum, [count]) => sum + count, 0)).toBe(ROW * 2);
    expect(sums.reduce((sum, [, time]) => sum + time, 0)).toBe(6000);
  });

  it('ends a row with a mistake, help or a skipped case', () => {
    const rush = started();
    rush.solve(2000, false, SOLUTION);
    rush.miss();
    expect(rush).toMatchObject({ streak: 0, longest: 1, mistakes: 1, score: 1 });
    rush.solve(3000, false, SOLUTION);
    const { id } = rush.current!;
    expect(rush.solve(4000, true, SOLUTION)).toBe('helped');
    expect(rush).toMatchObject({ streak: 0, score: 2, missed: [id] });
    const other = rush.current!.id;
    rush.skip(5000);
    expect(rush.missed).toEqual([id, other]);
    expect(rush.current!.id).not.toBe(other);
  });

  it('lets a case be finished when the time is up, but not for ever', () => {
    const end = 1000 + LENGTH;
    const idle = started();
    expect(idle.check(end - 1)).toBe(false);
    expect(idle.check(end)).toBe(true);

    const busy = started();
    expect(busy.check(end, true)).toBe(false);
    expect(busy.isOvertime(end)).toBe(true);
    expect(busy.left(end + 100)).toBe(0);
    busy.solve(end + 1000, false, SOLUTION);
    expect(busy).toMatchObject({ phase: 'over', score: 1, number: 1 });

    const slow = started();
    expect(slow.check(end + OVERTIME - 1, true)).toBe(false);
    expect(slow.check(end + OVERTIME, true)).toBe(true);
  });

  it('goes on after the end if the last case fills a row', () => {
    const rush = started();
    const end = 1000 + LENGTH;
    for (let i = 1; i < ROW; i++) rush.solve(end - 500 + i, false, SOLUTION);
    expect(rush.solve(end + 1000, false, SOLUTION)).toBe('row');
    expect(rush.phase).toBe('play');
    expect(rush.left(end + 1000)).toBe(BONUS - 1000);
  });

  it('never shows one of the latest cases again', () => {
    for (const set of RUSH_SETS) {
      const list = casesOf(set);
      const rush = started(list);
      const seen = [rush.current!];
      for (let i = 0; i < 300; i++) {
        rush.solve(2000, i % 7 === 0, SOLUTION);
        expect(seen.slice(-Math.min(3, Math.ceil(list.length / 3)))).not.toContain(rush.current);
        seen.push(rush.current!);
      }
      if (list.length < 25) expect(new Set(seen).size).toBe(list.length);
    }
    const single = started(cases.slice(0, 1));
    single.solve(2000, false, SOLUTION);
    expect(single.current).toBe(cases[0]);
  });
});

const round = (changes: Partial<GameRound['rush'] & object> = {}, score = 5): GameRound => ({
  id: crypto.randomUUID(), date: '2026-01-02T10:00:00.000Z', score, streak: 2, mistakes: 0, time: 60_000, turns: {},
  rush: { set: 'two', cases: {}, missed: [], ...changes },
});
const attempt = (caseId: string, recognition: number, execution: number, outcome: Attempt['outcome'] = 'solved'): Attempt => ({
  id: crypto.randomUUID(), date: '2026-01-02T10:00:00.000Z', caseId, mode: 'train', outcome, recognition, execution, turns: 8,
});
const byCase = (...list: Attempt[]) => new Map([...new Set(list.map(({ caseId }) => caseId))].map((id) => [id, list.filter(({ caseId }) => caseId === id)]));

describe('the cases of a round', () => {
  it('come from the chosen sets', () => {
    expect(casesOf('two').length).toBe(casesOf('two-oll').length + casesOf('two-pll').length);
    expect(casesOf('full').length).toBe(casesOf('full-oll').length + casesOf('full-pll').length);
    expect(casesOf('full-pll')).toHaveLength(21);
    expect(casesOf('f2l')).toHaveLength(41);
  });

  it('are known once they were solved from memory, in training or in the game', () => {
    const [a, b, c, d] = cases;
    const attempts = byCase(attempt(a.id, 1000, 2000), attempt(b.id, 1000, 2000, 'helped'));
    expect(knownCases(cases, [round({ cases: { [c.id]: [1, 4000] }, missed: [d.id] })], attempts)).toEqual([a, c]);
  });

  it('that the user knows have a best round of their own', () => {
    const [all, known, older] = [round({}, 8), round({ known: true }, 20), round({ set: 'f2l', known: true }, 30)];
    const games = [all, known, older];
    expect(rushRounds(games, 'two', false)).toEqual([all]);
    expect(rushRounds(games, 'two', true)).toEqual([known]);
    expect(rushRounds(games, 'two')).toEqual([all, known]);
    expect([false, true].map((isKnown) => bestScore(rushRounds(games, 'two', isKnown)))).toEqual([8, 20]);
  });

  it('come up more often if they take long or were missed', () => {
    const [quick, slow, missed, trained, fresh] = cases;
    const pool = rushPool(
      cases,
      [round({ cases: { [quick.id]: [4, 8000], [slow.id]: [2, 16_000], [missed.id]: [1, 2000] }, missed: [missed.id] })],
      byCase(attempt(trained.id, 500, 1500), attempt(quick.id, 9000, 9000)),
    );
    const weight = (item: AlgCase) => pool.find((entry) => entry.item === item)!.weight;
    expect(weight(slow)).toBeGreaterThan(2 * weight(quick));
    expect(weight(missed)).toBeGreaterThan(2 * weight(quick));
    // What happened in the game counts more than training, and training is better than nothing.
    expect(weight(trained)).toBe(weight(quick));
    expect(weight(fresh)).toBeGreaterThan(weight(quick));
    for (const entry of pool) expect(entry.weight).toBeGreaterThan(0);
    expect(new Set(rushPool(cases, [], new Map()).map((entry) => entry.weight)).size).toBe(1);
  });

  it('are named only if they stand out', () => {
    const [a, b, c, d, e] = cases;
    const usual = { [a.id]: [2, 6000], [b.id]: [2, 6000], [c.id]: [1, 3000] } as Record<string, [number, number]>;
    expect(slowCases([round({ cases: usual })], cases)).toEqual([]);
    expect(slowCases([round({ cases: { ...usual, [d.id]: [1, 3100] } })], cases)).toEqual([]);
    const list = slowCases([round({ cases: { ...usual, [d.id]: [1, 9000] }, missed: [e.id] })], cases);
    expect(list).toEqual([
      { item: e, time: null, missed: 1 },
      { item: d, time: 9000, missed: 0 },
    ]);
    // A case that can't come up isn't worth a promise.
    expect(slowCases([round({ cases: { ...usual, [d.id]: [1, 9000] }, missed: [e.id] })], [a, b, c, d]).map(({ item }) => item)).toEqual([d]);
  });

  it('are kept apart from the turns of the other game', () => {
    const turns: GameRound = { ...round(), score: 40, turns: { R: [5, 9000] }, rush: undefined };
    const all = [round(), turns, round({ set: 'full-pll' })];
    expect(tunnelRounds(all)).toEqual([turns]);
    expect(rushRounds(all, 'two')).toEqual([all[0]]);
    expect(slowTurns(tunnelRounds(all))).toEqual(slowTurns([turns]));
    expect(caseById(casesOf('full-pll')[0].id)!.set).toBe('pll');
  });
});
