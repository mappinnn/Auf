import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { applyTurns, FACES, invert, parseTurns, SOLVED, type Turn } from '../src/cube/model';
import { solveDuration, turnTimes } from '../src/timer/duration';
import { recounted } from '../src/timer/recording';
import { SolveSession, type SolveResult } from '../src/timer/session';
import { average, bestAverage, bestSingle, bestSolve, formatSolve, formatTime, mean, type Penalty, type Solve } from '../src/timer/stats';
import type { Recording } from './fakeBluetooth';

const solve = (seconds: number, penalty: Penalty = 'none'): Solve => ({
  id: String(seconds), date: '', time: seconds * 1000, penalty, scramble: '', turns: 50,
});

function setUp() {
  let time = 1000;
  const results: SolveResult[] = [];
  const onLost = vi.fn();
  const session = new SolveSession({ onSolved: (result) => results.push(result), onLost }, () => time);
  const wait = (ms: number) => (time += ms);
  const turn = (alg: string, ms = 100) => {
    for (const t of parseTurns(alg)) {
      wait(ms);
      session.turn(t, time, time);
    }
  };
  return { session, results, onLost, wait, turn };
}

describe('solve session', () => {
  it('goes from scramble to result', () => {
    const { session, results, wait, turn } = setUp();
    const scramble = parseTurns("R U2 F'");
    session.setScramble(scramble, scramble);
    turn("R U U F'");
    expect(session.phase).toBe('ready');
    wait(3000);
    turn('F');
    expect(session.phase).toBe('solving');
    wait(400);
    expect(session.elapsed).toBe(400);
    turn("U U R'", 200);
    expect(results).toMatchObject([{ time: 1000, penalty: 'none', scramble: "R U2 F'", turns: 3 }]);
    expect(results[0].recording).toEqual({
      start: applyTurns(SOLVED, scramble),
      turns: 'FUUr',
      gaps: [0, 600, 200, 200],
    });
    expect(session.phase).toBe('idle');
  });

  it('times a whole scramble, but not the rest of one or a cube mixed by hand', () => {
    const { session, results, wait, turn } = setUp();
    const scramble = "R U F' L D2 B R' U2 F L' D B' R2 U' F D";
    const back = parseTurns(scramble).reverse().map((t): Turn => ({ ...t, amount: (4 - t.amount) as Turn['amount'] }));
    session.setScramble(parseTurns(scramble), parseTurns(scramble));
    wait(5000); // Nobody has to begin right away.
    turn(scramble.replaceAll(/(\w)2/g, '$1 $1'), 250);
    // 19 quarter turns have 18 gaps between them.
    expect(session.scrambleTime).toBe(4500);
    turn(back.map(({ face, amount }) => (amount === 2 ? `${face} ${face}` : amount === 3 ? `${face}'` : face)).join(' '));
    expect(results[0].scrambled).toBe(4500);
    expect(session.scrambleTime).toBeNull();

    session.setScramble(parseTurns('R U'), parseTurns('R U'));
    turn("R U U' R'");
    expect(results[1]).not.toHaveProperty('scrambled');
    session.setScramble(parseTurns(scramble), parseTurns(scramble));
    turn('R');
    session.useCurrentPosition();
    turn("R'");
    // One turn back to the start may be a slip, so it needs a few more to be a solve.
    expect(session.scrambleTime).toBeNull();
  });

  it('gives inspection penalties only with inspection on', () => {
    for (const [inspection, waited, penalty] of [
      [true, 14_800, 'none'], [true, 15_100, '+2'], [true, 17_100, 'dnf'], [false, 60_000, 'none'],
    ] as const) {
      const { session, results, wait, turn } = setUp();
      session.inspection = inspection;
      session.setScramble(parseTurns('R'), parseTurns('R'));
      turn('R');
      wait(waited);
      turn("R'");
      expect(results[0].penalty).toBe(penalty);
    }
  });

  it('can give the whole inspection again', () => {
    const { session, results, wait, turn } = setUp();
    session.setScramble(parseTurns('R'), parseTurns('R'));
    turn('R');
    wait(20_000);
    session.inspectAgain();
    expect(session.inspectionLeft).toBe(15_000);
    turn("R'", 400);
    expect(results).toMatchObject([{ penalty: 'none' }]);
  });

  it('takes back the start if the last scramble turn went too far', () => {
    const { session, results, wait, turn } = setUp();
    session.setScramble(parseTurns('R F'), parseTurns('R F'));
    turn('R F F');
    expect(session.phase).toBe('solving');
    turn("F'");
    expect(session.phase).toBe('ready');
    wait(9000);
    expect(session.inspectionLeft).toBe(15_000 - 9200); // since the scramble was reached
    turn("F' R'", 400);
    expect(results).toMatchObject([{ time: 400, turns: 2, penalty: 'none' }]);
    expect(results[0].recording.turns).toBe('fr');
  });

  it('counts a wrong first turn that comes later', () => {
    const { session, results, wait, turn } = setUp();
    session.setScramble(parseTurns('R F'), parseTurns('R F'));
    turn('R F');
    wait(3000);
    turn("U U'", 400);
    expect(session.phase).toBe('solving');
    turn("F' R'", 400);
    expect(results).toMatchObject([{ time: 1200, turns: 4 }]);
  });

  it('counts a real try, even if it leads back to the start', () => {
    const { session, results, turn } = setUp();
    session.setScramble(parseTurns('R F'), parseTurns('R F'));
    turn("R F U L D D' L' U'");
    expect(session.phase).toBe('solving');
    turn("F' R'");
    expect(results).toMatchObject([{ time: 700 }]);
  });

  it('asks for a new route after many wrong turns', () => {
    const { session, onLost, turn } = setUp();
    session.setScramble(parseTurns('R'), parseTurns('R'));
    turn('U F D B L F');
    expect(onLost).not.toHaveBeenCalled();
    turn('U');
    expect(onLost).toHaveBeenCalledOnce();
  });

  it('can start from the current position, but not from a solved cube', () => {
    const { session, results, turn } = setUp();
    session.useCurrentPosition();
    expect(session.phase).toBe('idle');
    turn('R U');
    session.useCurrentPosition();
    turn("U' R'");
    expect(results).toMatchObject([{ time: 100, penalty: 'none', scramble: '', turns: 2 }]);
  });

  it('counts turns that were taken back, also in older solves', () => {
    const { session, results, turn } = setUp();
    session.setScramble(parseTurns("R U F'"), parseTurns("R U F'"));
    turn("R U F'");
    turn("L D B B' D' L'");
    turn("F U' R'");
    expect(results[0].turns).toBe(9);
    expect(recounted({ ...results[0], turns: 3 }).turns).toBe(9);
    expect(recounted({ turns: 3 }).turns).toBe(3);
  });

  it('times a real algorithm from the recorded GAN i4', () => {
    const recording: Recording = JSON.parse(
      readFileSync(new URL('./fixtures/gan-i4-gen4.json', import.meta.url), 'utf8'),
    );
    const moves = recording.events.map(({ event }) => event).filter((event) => event.type === 'MOVE');
    const turns = moves.map((m): Turn => ({ face: FACES[m.face], amount: m.direction ? 3 : 1 }));
    const { session, results } = setUp();
    // Start where the recorded turns lead to a solved cube. That is the solved cube, so skip the first turn.
    expect(applyTurns(SOLVED, turns)).toBe(SOLVED);
    session.inspection = false;
    session.setFacelets(applyTurns(SOLVED, invert(turns.slice(16))));
    session.useCurrentPosition();
    moves.slice(16).forEach((m, i) => session.turn(turns[i + 16], m.cubeTimestamp, m.localTimestamp));
    expect(results).toHaveLength(1);
    const raw = moves.at(-1).cubeTimestamp - moves[16].cubeTimestamp;
    expect(Math.abs(results[0].time / raw - 1)).toBeLessThan(0.05);
  });
});

describe('duration', () => {
  it('corrects a cube clock that runs 1% fast, also in a long solve without a scramble before', () => {
    const turns = Array.from({ length: 150 }, (_, i) => ({ cubeTime: 7000 + i * 202, hostTime: i * 200 }));
    expect(solveDuration(turns)).toBeCloseTo(29_800, -1);
  });

  it('copes with recovered turns that have no timestamps', () => {
    const turns = [100, null, 300, 400].map((time) => ({ cubeTime: time, hostTime: time }));
    expect(solveDuration(turns)).toBe(300);
  });

  it('ignores a late packet at the end', () => {
    const turns = Array.from({ length: 50 }, (_, i) => ({ cubeTime: 7000 + i * 200, hostTime: i * 200 + (i === 49 ? 1500 : 0) }));
    expect(solveDuration(turns)).toBe(9800);
  });

  it('never makes a solve faster because its last turn got lost', () => {
    const turns = [
      { cubeTime: 1000, hostTime: 5000, noticed: 5000 },
      { cubeTime: 1800, hostTime: 5800, noticed: 5800 },
      { cubeTime: null, hostTime: null, noticed: 9300 },
    ];
    expect(turnTimes(turns)).toEqual([0, 800, 4300]);
  });

  it('starts no later than when the app noticed a lost first turn', () => {
    const turns = [
      { cubeTime: null, hostTime: null, noticed: 600 },
      { cubeTime: 6000, hostTime: 5600, noticed: 5600 },
      { cubeTime: 7000, hostTime: 6600, noticed: 6600 },
    ];
    expect(turnTimes(turns)).toEqual([0, 5000, 6000]);
    expect(turnTimes([...turns, { cubeTime: null, hostTime: null, noticed: 7600 }])).toEqual([0, 5000, 6000, 7000]);
    // Noticed only with the next turn, nobody knows any better.
    expect(turnTimes([{ ...turns[0], noticed: 5601 }, ...turns.slice(1)])).toEqual([0, 50, 1050]);
  });

  it('starts with the first known turn if the ones at both ends got lost', () => {
    const turns = [
      { cubeTime: null, hostTime: null, noticed: 5100 },
      { cubeTime: 1000, hostTime: 5000, noticed: 5000 },
      { cubeTime: 1800, hostTime: 5800, noticed: 5800 },
      { cubeTime: null, hostTime: null, noticed: 9300 },
    ];
    expect(turnTimes(turns)).toEqual([0, 50, 850, 4350]);
  });

  it('ignores a cube clock that starts over or jumps ahead, whenever it does that', () => {
    for (let at = 1; at < 60; at++) {
      const hosts = Array.from({ length: 60 }, (_, i) => i * 200);
      expect(solveDuration(hosts.map((hostTime, i) => ({ cubeTime: i < at ? 90_000 + hostTime : (i - at) * 200, hostTime }))), `over at ${at}`).toBe(11_800);
      expect(solveDuration(hosts.map((hostTime, i) => ({ cubeTime: (i < at ? 5000 : 14_000) + hostTime, hostTime }))), `ahead at ${at}`).toBe(11_800);
    }
  });

  it('believes the cube clock if the first packets or some in the middle come together, seconds too late', () => {
    const at = Array.from({ length: 50 }, (_, i) => i * 200 + (i > 30 ? 4000 : 0));
    for (const [from, to] of [[0, 4600], [2000, 6600], [5000, 10_400]]) {
      const turns = at.map((time) => ({ cubeTime: 7000 + time, hostTime: (time >= from && time < to ? to : time) + 20 }));
      expect(turnTimes(turns), `from ${from}`).toEqual(at);
    }
  });

  it('believes the cube clock if the last packets come seconds too late', () => {
    const turns = Array.from({ length: 50 }, (_, i) => ({ cubeTime: 7000 + i * 200, hostTime: i * 200 + (i > 46 ? 5000 - i : 20) }));
    expect(solveDuration(turns)).toBe(9800);
  });

  it('falls back to the computer clock', () => {
    expect(solveDuration([500, 900].map((hostTime) => ({ cubeTime: null, hostTime })))).toBe(400);
  });
});

describe('stats', () => {
  it('averages without best and worst', () => {
    expect(average([10, 11, 12, 13, 30].map((s) => solve(s)), 5)).toBe(12_000);
    expect(average([10, 11].map((s) => solve(s)), 5)).toBeNull();
    expect(average([1, 10, 10, 10.02, 30].map((s) => solve(s)), 5)).toBe(10_010);
  });

  it('drops five times at each end of an average of 100', () => {
    const times = (dnfs: number) => Array.from({ length: 100 }, (_, i) => solve(i < 50 ? 10 : 20, i < dnfs ? 'dnf' : 'none'));
    expect(average(times(0), 100)).toBe(15_000);
    expect(Number.isFinite(average(times(5), 100)!)).toBe(true);
    expect(formatTime(average(times(6), 100))).toBe('DNF');
  });

  it('handles one DNF but not two', () => {
    const solves = [solve(10), solve(11), solve(12), solve(13), solve(9, 'dnf')];
    expect(average(solves, 5)).toBe(12_000);
    expect(formatTime(average([...solves.slice(1), solve(8, 'dnf')], 5))).toBe('DNF');
    expect(mean(solves)).toBe(11_500);
    expect(bestSingle(solves)).toBe(10_000);
  });

  it('finds the first of the best solves, but none that does not count', () => {
    const solves = [solve(9, 'dnf'), solve(12), solve(11, '+2'), solve(12), solve(13)];
    expect(bestSolve(solves)).toBe(solves[1]);
    expect(bestSolve([solve(9, 'dnf')])).toBeNull();
    expect(bestSolve([])).toBeNull();
  });

  it('finds the best average', () => {
    expect(bestAverage([20, 10, 10, 10, 10, 10, 25, 30].map((s) => solve(s)), 5)).toBe(10_000);
    expect(bestAverage([10, 11].map((s) => solve(s)), 5)).toBeNull();
  });

  it('finds the same best average as one look at every single one, also with a DNF or with equal times', () => {
    const solves = Array.from({ length: 160 }, (_, i) => solve(Number((8 + ((i * 7919) % 53) / 10).toFixed(1)), i % 23 === 5 ? 'dnf' : i % 31 === 0 ? '+2' : 'none'));
    for (const size of [5, 12, 50, 100, 160]) {
      const each = Array.from({ length: solves.length - size + 1 }, (_, i) => average(solves.slice(i, i + size), size)!);
      expect(bestAverage(solves, size)).toBe(Math.min(...each));
    }
    expect(bestAverage(Array.from({ length: 5 }, () => solve(9, 'dnf')), 5)).toBe(Infinity);
  });

  it('works out averages of 1000 quickly', () => {
    const solves = Array.from({ length: 5000 }, (_, i) => solve(8 + ((i * 7919) % 401) / 100));
    const start = performance.now();
    expect(bestAverage(solves, 1000)).toBeGreaterThan(9000);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('formats times', () => {
    expect(formatTime(9876)).toBe('9.87s');
    expect(formatTime(59_999)).toBe('59.99s');
    expect(formatTime(62_340)).toBe('1:02.34');
    expect(formatTime(null)).toBe('-');
    expect(formatSolve(solve(12.34, '+2'))).toBe('14.34s+');
    expect(formatSolve(solve(12.34, 'dnf'))).toBe('DNF');
  });
});
