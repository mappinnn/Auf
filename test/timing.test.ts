import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOP_RULES, TIMED_RULES, type GameRound } from '../src/data/records';
import { hardTurns, hopRounds, longestRun, rushRounds, timedRounds, tunnelRounds } from '../src/game/pace';
import { BeatDelay, CubeClock, MOST_DELAY, USUAL_DELAY } from '../src/game/timing';
import { seeded } from './hopPlayers';

describe('when a turn really was', () => {
  it('evens out messages that come unevenly', () => {
    const clock = new CubeClock();
    const random = seeded(3);
    const offs: number[] = [];
    for (let i = 0; i < 60; i++) {
      const real = i * 500;
      // The clock of the cube started somewhere else, and messages take 40 to 100 ms.
      offs.push(clock.at(real - 88_000, real + 40 + random() * 60) - real);
    }
    const late = offs.slice(24);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(25);
  });

  it('evens out what a real cube sent', () => {
    const { events } = JSON.parse(readFileSync(new URL('./fixtures/gan-i4-gen4.json', import.meta.url), 'utf8'));
    const turns = (events as { event: { type: string; localTimestamp: number; cubeTimestamp: number } }[]).map(({ event }) => event).filter(({ type }) => type === 'MOVE');
    const spread = (list: number[]) => Math.max(...list) - Math.min(...list);
    const clock = new CubeClock();
    const found = turns.map(({ cubeTimestamp, localTimestamp }) => clock.at(cubeTimestamp, localTimestamp) - cubeTimestamp);
    const uneven = spread(turns.map(({ cubeTimestamp, localTimestamp }) => localTimestamp - cubeTimestamp).slice(6));
    expect(spread(found.slice(6))).toBeLessThan(uneven / 2);
  });

  it('copes with a clock that runs a little faster', () => {
    const clock = new CubeClock();
    const random = seeded(8);
    const offs = Array.from({ length: 300 }, (_, i) => clock.at(i * 450 * 1.01, i * 450 + 40 + random() * 60) - i * 450).slice(12);
    expect(Math.max(...offs) - Math.min(...offs)).toBeLessThan(50);
    expect(Math.min(...offs)).toBeGreaterThan(0);
  });

  it('starts over when the clock of the cube jumps, and gets along without one', () => {
    const clock = new CubeClock();
    for (let i = 0; i < 10; i++) clock.at(i * 100, i * 100 + 50);
    expect(clock.at(500_000, 2000)).toBe(2000);
    expect(clock.at(500_100, 2130)).toBeGreaterThanOrEqual(2100);
    expect(clock.at(null, 2222)).toBe(2222);
  });
});

describe('how late everything is', () => {
  /** Somebody who is always this late, with small mistakes to both sides. */
  const listen = (late: number, turns: number, start = 75) => {
    const delay = new BeatDelay(start);
    const random = seeded(9);
    let far = 0;
    for (let i = 0; i < turns; i++) {
      const off = (late - delay.value) / 1000 + (random() - 0.5) * 0.06;
      if (Math.abs(off) > 0.15) far++;
      delay.hear(off);
    }
    return { value: delay.value, far };
  };

  it('is found out within a few turns', () => {
    for (const late of [0, 40, 110, 160]) expect(Math.abs(listen(late, 40).value - late)).toBeLessThan(15);
    expect(listen(240, 40).far).toBeLessThanOrEqual(3);
    expect(Math.abs(listen(240, 40).value - 240)).toBeLessThan(15);
    expect(listen(320, 80).value).toBe(MOST_DELAY);
    // Somebody who turns at quite another time says nothing about the cube.
    expect(listen(900, 80).value).toBe(USUAL_DELAY);
  });
});

describe('rounds of three games in one list', () => {
  const round = (more: object): GameRound => ({ id: 'a', date: '2026-12-01T10:00:00.000Z', score: 50, streak: 9, mistakes: 2, time: 60_000, turns: {}, ...more });
  const hop = (slips: Record<string, [number, number]>) => round({ hop: { hits: 40, solves: 0, bpm: 110, slips, rules: HOP_RULES } });
  const all = [round({ turns: { R: [4, 900] } }), round({ rush: { set: 'two', cases: {}, missed: [] } }), hop({ R: [10, 0], "B'": [5, 2] }), hop({ "B'": [6, 3], F2: [4, 4], L: [20, 1] })];

  it('are told apart', () => {
    expect([tunnelRounds(all), rushRounds(all, 'two'), hopRounds(all)]).toEqual([[all[0]], [all[1]], [all[2], all[3]]]);
  });

  it("don't compare runs of Turn Tide with those from the time when there were no points", () => {
    const run = { hits: 90, solves: 1, bpm: 120, slips: {} };
    const easy = round({ score: 200, time: 200_000, hop: run });
    const timed = round({ score: 90, time: 90_000, hop: { ...run, rules: TIMED_RULES } });
    const rounds = [...all, easy, timed];
    expect(hopRounds(rounds)).toEqual([all[2], all[3]]);
    expect(timedRounds(rounds)).toEqual([easy, timed]);
    expect(tunnelRounds(rounds)).toEqual([all[0]]);
    // Staying in was just as hard before there were points, but not at the very beginning.
    expect(longestRun(rounds)).toBe(90_000);
    expect(longestRun([easy])).toBe(0);
  });

  it('show the turns that go wrong most, if there were enough of them', () => {
    expect(hardTurns(hopRounds(all))).toEqual([{ turn: "B'", part: 5 / 11 }]);
    expect(hardTurns([])).toEqual([]);
  });
});
