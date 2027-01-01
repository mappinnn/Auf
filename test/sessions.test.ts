import { describe, expect, it } from 'vitest';
import type { Attempt } from '../src/data/records';
import { bestOf, bestsIn, recentTime, trendOf, turnSpeed } from '../src/train/insights';
import { groupsOf, layersOf, newBestLayers } from '../src/train/layer';
import { nextToTrain, reportOn, sessionsOf } from '../src/train/sessions';

let ids = 0;
const START = Date.parse('2026-12-22T09:00:00Z');
/** An attempt so many minutes after nine, with half a second before the first turn. */
const attempt = (minutes: number, time: number, more: Partial<Attempt> = {}): Attempt => ({
  id: String(++ids),
  date: new Date(START + minutes * 60_000).toISOString(),
  caseId: 'oll2-sune',
  mode: 'train',
  outcome: 'solved',
  recognition: 500,
  execution: time,
  turns: 7,
  ...more,
});

describe('insights', () => {
  it('only count times from memory as best times', () => {
    const list = [attempt(0, 3000), attempt(1, 1000, { outcome: 'helped' }), attempt(2, 2000), attempt(3, 500, { outcome: 'guided' }), attempt(4, 2500), attempt(5, 1800)];
    expect(bestOf(list)).toBe(list[5]);
    expect(bestsIn(list)).toEqual([0, 2, 5]);
    expect(bestOf([list[1]])).toBeNull();
    expect(recentTime(list)).toBe((3000 + 2000 + 2500 + 1800) / 4);
    expect(recentTime(undefined)).toBeNull();
  });

  it('compare newer with older attempts', () => {
    const times = [4000, 4000, 4000, 3000, 3000, 3000];
    expect(trendOf(times.map((time, i) => attempt(i, time)))).toBe(-1000);
    expect(trendOf(times.slice(1).map((time, i) => attempt(i, time)))).toBeNull();
  });

  it('measure how fast the turns are', () => {
    expect(turnSpeed([attempt(0, 2000), attempt(1, 6000)])).toBe(14 / 8);
    expect(turnSpeed([])).toBeNull();
  });
});

describe('sessions', () => {
  it('group attempts by their note, and older ones by breaks', () => {
    const list = [
      attempt(0, 1000),
      attempt(20, 1000),
      attempt(25, 1000, { mode: 'review' }),
      attempt(45, 1000),
      attempt(80, 1000),
      attempt(81, 1000, { session: 'a' }),
      attempt(300, 1000, { session: 'a' }),
      attempt(301, 1000, { session: 'b' }),
    ];
    expect(sessionsOf(list).map(({ attempts }) => attempts.length)).toEqual([3, 1, 1, 2, 1]);
    expect(sessionsOf(list).map(({ mode }) => mode)).toEqual(['train', 'review', 'train', 'train', 'train']);
  });

  it('compare every case with what was usual before', () => {
    const before = [attempt(0, 4000), attempt(1, 5000), attempt(2, 2000, { caseId: 'oll2-pi' })];
    const now = [
      attempt(100, 3500, { session: 's' }),
      attempt(101, 3000, { session: 's' }),
      attempt(102, 9000, { session: 's', caseId: 'oll2-pi', outcome: 'helped' }),
      attempt(103, 2600, { session: 's', caseId: 'oll2-pi' }),
      attempt(104, 1500, { session: 's', caseId: 'oll2-h' }),
    ];
    const report = reportOn({ id: 's', mode: 'train', attempts: now }, [...before, ...now, attempt(200, 100)]);
    const [sune, pi, h] = report.cases;
    expect(sune).toMatchObject({ caseId: 'oll2-sune', missed: 0, time: 3250, usual: 4500, isNewBest: true });
    expect(pi).toMatchObject({ caseId: 'oll2-pi', missed: 1, time: 2600, usual: 2000, isNewBest: false });
    // The first time ever is no improvement.
    expect(h).toMatchObject({ usual: null, bestBefore: null, isNewBest: false });
    expect(report.change).toBe((-1000 - 1500 + 600) / 3);
    expect(report.practice).toBe(3500 + 3000 + 9000 + 2600 + 1500);
    expect(report.time).toBe((3500 + 3000 + 2600 + 1500) / 4);
    expect(nextToTrain(report)).toEqual({ missed: ['oll2-pi'], slower: ['oll2-pi'], slowest: ['oll2-sune'] });
  });

  it('do not compare practice with the algorithm on screen with times from memory', () => {
    const before = [attempt(0, 2000), attempt(1, 2200)];
    const session = { id: 's', mode: 'train' as const, attempts: [attempt(60, 5000, { outcome: 'guided' })] };
    expect(reportOn(session, [...before, ...session.attempts])).toMatchObject({ change: null, cases: [{ usual: null, time: 5000 }] });
  });

  it('use all times if the algorithms were on screen', () => {
    const list = [attempt(0, 1000, { outcome: 'guided' }), attempt(1, 3000, { outcome: 'guided' })];
    expect(reportOn({ id: 's', mode: 'train', attempts: list }, list)).toMatchObject({ time: 2000, change: null, tests: [], solved: [] });
  });
});

describe('last layers', () => {
  it('take from the first turn to the solved cube, and unfinished ones are left out', () => {
    const list = [
      attempt(0, 1000, { layer: 'a' }),
      attempt(1, 2000, { layer: 'a', caseId: 'pll2-ua', finish: 300 }),
      attempt(2, 1000, { layer: 'b' }),
      attempt(3, 1500),
      attempt(4, 1000, { layer: 'c', outcome: 'helped', finish: 0 }),
    ];
    expect(layersOf(list).map(({ id, time, isClean }) => [id, time, isClean])).toEqual([['a', 1000 + 500 + 2000 + 300, true], ['c', 1000, false]]);
    expect(groupsOf(list).map(({ id, attempts, layer }) => [id, attempts.length, layer?.time ?? null])).toEqual([['a', 2, 3800], ['b', 1, null], ['c', 1, 1000]]);
  });

  it('are a new best only from memory and within their kind', () => {
    const layer = (id: string, minutes: number, time: number, more: Partial<Attempt> = {}) => attempt(minutes, time, { layer: id, finish: 0, ...more });
    const list = [
      layer('first', 0, 5000),
      layer('full, first', 1, 3000, { caseId: 'oll-27' }),
      layer('better', 2, 4000),
      layer('helped', 3, 1000, { outcome: 'helped' }),
      layer('slower', 4, 4500),
      layer('best', 5, 3900),
    ];
    expect([...newBestLayers(layersOf(list))]).toEqual(['better', 'best']);
  });
});
