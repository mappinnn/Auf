import { describe, expect, it } from 'vitest';
import { FACES, OPPOSITE } from '../src/cube/geometry';
import { applyTurn, applyTurns, formatTurn, formatTurns, parseTurns, SOLVED, type Turn } from '../src/cube/model';
import type { GameRound } from '../src/data/records';
import { bestScore, slowTurns } from '../src/game/pace';
import { ALL_SIDES, BONUS, FACE, HALF_TURNS, LENGTH, Round } from '../src/game/round';

/** Quarter turns, as a real cube tells them. */
const quarters = ({ face, amount }: Turn): Turn[] => (amount === 2 ? [{ face, amount: 1 }, { face, amount: 1 }] : [{ face, amount }]);
const turnOf = (text: string) => parseTurns(text)[0];

/** A round with these turns first, and a clock that is set by hand. */
function setUp(start = '') {
  const round = new Round();
  const turns = parseTurns(start);
  round.queue.splice(0, turns.length, ...turns);
  let now = 1000;
  const play = (text: string, ms = 100) => parseTurns(text).flatMap(quarters).map((turn) => round.turn(turn, (now += ms)));
  const goOn = (count: number, ms = 100) => {
    for (let i = 0; i < count; i++) for (const turn of quarters(round.queue[0])) round.turn(turn, (now += ms));
  };
  return { round, play, goOn, now: () => now, wait: (ms: number) => (now += ms) };
}

describe('a round of the scramble game', () => {
  it('starts with its first turn, and nothing else', () => {
    const { round, play, now } = setUp("R U' F");
    expect(play("U U B' R'")).toEqual([null, null, null, null]);
    expect(round).toMatchObject({ phase: 'ready', score: 0, mistakes: 0 });
    expect(round.left(now() + 5000)).toBe(LENGTH);
    expect(play('R')).toEqual(['right']);
    expect(round).toMatchObject({ phase: 'play', score: 1, streak: 1 });
    expect(round.left(now() + 5000)).toBe(LENGTH - 5000);
  });

  it('counts a half turn once, in either direction, and can go back halfway', () => {
    const { round, play } = setUp('R F2 U2 R2');
    play('R');
    expect(play('F')).toEqual(['step']);
    expect(round.isHalfway).toBe(true);
    expect(play("F'")).toEqual(['step']);
    expect(round.isHalfway).toBe(false);
    expect(play("F' F'")).toEqual(['step', 'right']);
    expect(play('U2')).toEqual(['step', 'right']);
    expect(round).toMatchObject({ score: 3, mistakes: 0 });
  });

  it('wants wrong turns back, the last one first', () => {
    const { round, play } = setUp("R U F' U");
    play('R');
    expect(play('B')).toEqual(['wrong']);
    expect(round).toMatchObject({ streak: 0, mistakes: 1, isOff: true });
    expect(formatTurns(round.wayBack)).toBe("B'");
    expect(play('U')).toEqual(['step']);
    expect(formatTurns(round.wayBack)).toBe("U' B'");
    expect(play("U' B'")).toEqual(['step', 'step']);
    expect(round).toMatchObject({ score: 1, mistakes: 1, isOff: false });
    expect(play('U')).toEqual(['right']);
  });

  it('takes a quarter turn in the wrong direction back with a half turn', () => {
    const { round, play } = setUp('R U F');
    expect(play("R U' U U")).toEqual(['right', 'wrong', 'step', 'right']);
    expect(round).toMatchObject({ score: 2, streak: 1, mistakes: 1 });
  });

  it('takes two opposite layers in either order', () => {
    const { round, play } = setUp("R U D' F L2 R");
    play('R');
    expect(play("D' U")).toEqual(['step', 'right']);
    expect(round).toMatchObject({ score: 3, streak: 3, mistakes: 0 });
    expect(play("F L R L")).toEqual(['right', 'step', 'step', 'right']);
    expect(round).toMatchObject({ score: 6, mistakes: 0 });
  });

  it('has new turns for somebody who got lost', () => {
    const { round, play, goOn } = setUp('R U F U');
    play('R');
    expect(play('B L D')).toEqual(['wrong', 'step', 'lost']);
    expect(round).toMatchObject({ isOff: false, mistakes: 1, last: null, score: 1 });
    goOn(3);
    expect(round.score).toBe(4);
  });

  it('gives time for a full face, also if two turns complete it at once', () => {
    const { round, goOn, now } = setUp();
    goOn(FACE - 1);
    const before = round.left(now());
    goOn(1, 0);
    expect(round.left(now())).toBe(before + BONUS);
    expect(round).toMatchObject({ faces: 1, length: LENGTH + BONUS });

    const both = setUp();
    both.goOn(FACE - 1);
    both.round.queue.splice(0, 3, turnOf('U'), turnOf('D'), turnOf('R'));
    expect(both.play('D U')).toEqual(['step', 'full']);
    expect(both.round).toMatchObject({ streak: FACE + 1, faces: 1 });
  });

  it('ends when its time is up, and later turns mean nothing', () => {
    const { round, goOn, wait, now } = setUp();
    goOn(5);
    wait(LENGTH);
    expect(round.left(now())).toBe(0);
    expect(round.turn(round.queue[0], now())).toBeNull();
    expect(round).toMatchObject({ phase: 'over', score: 5 });
  });

  it('goes on after the app has lost track of the cube', () => {
    const { round, play } = setUp('R U F');
    play('R B');
    round.forgive();
    expect(round.isOff).toBe(false);
    expect(play('U')).toEqual(['right']);
  });

  it('starts easy and never asks for the same layer twice in a row', () => {
    for (let i = 0; i < 60; i++) {
      const { round, goOn } = setUp();
      const all: Turn[] = [];
      for (let n = 0; n < 80; n++) {
        all.push(round.queue[0]);
        goOn(1, 1);
      }
      expect(round.score).toBe(80);
      expect(all[0].face).not.toBe('U');
      expect(all.slice(0, ALL_SIDES).every(({ face }) => 'RUF'.includes(face))).toBe(true);
      expect(all.slice(0, HALF_TURNS).every(({ amount }) => amount !== 2)).toBe(true);
      all.slice(1).forEach(({ face }, at) => {
        expect(face).not.toBe(all[at].face);
        if (at && all[at].face === OPPOSITE[face]) expect(face).not.toBe(all[at - 1].face);
      });
      expect(new Set(all.map(({ face }) => face)).size).toBe(6);
    }
  });

  it('asks more often for slow turns', () => {
    const slow = new Set(["B'", 'L2']);
    const counts = new Map<string, number>();
    for (let i = 0; i < 40; i++) {
      const round = new Round(slow);
      for (let n = 0; n < 120; n++) {
        const [turn] = round.queue;
        if (n >= HALF_TURNS) counts.set(formatTurn(turn), (counts.get(formatTurn(turn)) ?? 0) + 1);
        for (const quarter of quarters(turn)) round.turn(quarter, n);
      }
    }
    expect(counts.get("B'")!).toBeGreaterThan(1.7 * counts.get('B')!);
    expect(counts.get('L2')!).toBeGreaterThan(1.7 * counts.get('R2')!);
  });

  it('knows the way back and the score, whatever somebody turns', () => {
    for (let i = 0; i < 300; i++) {
      const round = new Round();
      // The position in which the list goes on. Opposite layers may be a turn ahead of it.
      let should = SOLVED;
      let is = SOLVED;
      let now = 0;
      for (let n = 0; n < 150; n++) {
        const isRight = Math.random() < 0.8;
        const wanted = round.wayBack[0] ?? round.queue[0];
        const turn: Turn = isRight || round.phase === 'ready' ? { face: wanted.face, amount: wanted.amount === 3 ? 3 : 1 } : { face: FACES[Math.floor(Math.random() * 6)], amount: Math.random() < 0.5 ? 1 : 3 };
        const { queue, score } = round;
        const before = [...queue];
        const answer = round.turn(turn, (now += 20));
        is = applyTurn(is, turn);
        should = applyTurns(should, before.slice(0, round.score - score));
        if (answer === 'lost') should = is;
        if (round.isOff) {
          const back = applyTurns(is, round.wayBack);
          expect(back).toBe(should);
        }
      }
      expect(round.score).toBeGreaterThan(20);
      expect(round.longest).toBeLessThanOrEqual(round.score);
      const known = Object.values(round.times).reduce((sum, [count]) => sum + count, 0);
      expect(known).toBe(round.score - 1);
    }
  });
});

describe('slow turns', () => {
  const roundOf = (turns: GameRound['turns'], score = 50): GameRound => ({ id: 'g', date: '2026-01-01T10:00:00.000Z', score, streak: 9, mistakes: 1, time: 61_000, turns });

  it('are those that take longer than others of their kind', () => {
    const round = roundOf({ R: [10, 5000], U: [10, 5000], "B'": [4, 4800], D: [4, 3200], F: [2, 9000], R2: [5, 5000], L2: [5, 7000] });
    // Half turns take longer anyway, and two tries of F are too few to tell.
    expect(slowTurns([round]).map(({ turn, time }) => [turn, time])).toEqual([['L2', 1400], ["B'", 1200], ['D', 800]]);
    expect(slowTurns([])).toEqual([]);
    expect(slowTurns([roundOf({ R: [10, 5000], U: [10, 5000] })])).toEqual([]);
  });

  it('come from the latest rounds only', () => {
    const old = roundOf({ R: [10, 30_000], U: [10, 5000] });
    const now = roundOf({ R: [10, 5000], U: [10, 5000] }, 70);
    expect(slowTurns([old]).map(({ turn }) => turn)).toEqual(['R']);
    expect(slowTurns([old, now, now, now, now, now])).toEqual([]);
    expect(bestScore([old, now, old])).toBe(70);
    expect(bestScore([])).toBeNull();
  });
});
