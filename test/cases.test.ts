import { beforeEach, describe, expect, it } from 'vitest';
import { HOLDS } from '../src/cube/geometry';
import { broughtBack, cardBefore, casesInSolves, reviewCards, solvedWhole, usualTime } from '../src/data/cases';
import type { Attempt } from '../src/data/records';
import { attempts, cards, solves } from '../src/data/store';
import { createRecording, readRecording } from '../src/timer/recording';
import type { Solve } from '../src/timer/stats';
import { dayOf, startOfDay, type Card } from '../src/train/review';
import { CROSS, F_SUNE, HEADLIGHTS, LINE, PAIRS, solveWith, T_PERM, UA } from './solveWith';

const DAY = 86_400_000;
const NOON = new Date(2026, 2, 10, 12).getTime();
const SUNE = 'oll2-sune';

/** A solve with the Sune in its last layer. */
function solveOn(time: number, thinking: number): Solve {
  const { recording, ends } = solveWith([CROSS, ...PAIRS, LINE, F_SUNE, HEADLIGHTS, UA], HOLDS[0]);
  const turns = readRecording(recording);
  const times = turns.map((turn, i) => turn.time + (i >= ends[5] ? thinking : 0));
  const slower = createRecording(recording.start, turns.map(({ turn }) => turn), times);
  return { id: String(time), date: new Date(time).toISOString(), time: times.at(-1)!, turns: 60, penalty: 'none', scramble: '', recording: slower };
}

const attemptOn = (time: number, more: Partial<Attempt> = {}): Attempt => ({
  id: String(time), date: new Date(time).toISOString(), caseId: SUNE, mode: 'train', outcome: 'solved', recognition: 500, execution: 2000, turns: 7, ...more,
});

const card = (days: number): Card => ({
  caseId: SUNE, state: 'review', due: startOfDay(dayOf(NOON) + days), interval: 20, ease: 2.5, step: 0, reviews: 4, lapses: 0, firstDay: dayOf(NOON) - 30,
});

beforeEach(() => {
  attempts.value = [1, 2, 3].map((days) => attemptOn(NOON - days * DAY));
  cards.value = new Map([[SUNE, card(10)]]);
  solves.value = [];
});

describe('reviews that learn from solves', () => {
  it('bring a case back on the next day if it was slow', () => {
    solves.value = [solveOn(NOON, 8000)];
    expect(casesInSolves.value.get(SUNE)).toMatchObject([{ looking: 9000, time: 700 }]);
    expect(reviewCards.value.get(SUNE)).toMatchObject({ due: startOfDay(dayOf(NOON) + 1), interval: 5, reviews: 4 });
    expect(broughtBack.value.get(SUNE)!.seen.date).toBe(solves.value[0].date);
    // Nothing is written down, so deleting the solve takes it back.
    expect(cards.value.get(SUNE)).toEqual(card(10));
    solves.value = [];
    expect(reviewCards.value.get(SUNE)).toEqual(card(10));
  });

  it('bring it back after less in a fast solve', () => {
    // At a third of the time, the solve takes about four seconds, and one and a half more are a lot.
    const quick = (thinking: number): Solve => {
      const { recording, time, ...rest } = solveOn(NOON, thinking);
      const turns = readRecording(recording!);
      const times = turns.map((turn) => turn.time / 3);
      return { ...rest, time: time / 3, recording: createRecording(recording!.start, turns.map(({ turn }) => turn), times) };
    };
    attempts.value = [1, 2, 3].map((days) => attemptOn(NOON - days * DAY, { execution: 600 }));
    solves.value = [quick(3000)];
    expect(broughtBack.value.size).toBe(0);
    solves.value = [quick(6000)];
    expect(broughtBack.value.has(SUNE)).toBe(true);
  });

  it('leave a case alone that was fine', () => {
    solves.value = [solveOn(NOON, 1000)];
    expect(broughtBack.value.size).toBe(0);
    expect(reviewCards.value.get(SUNE)).toBe(cards.value.get(SUNE));
  });

  it('forget about the solve after the next review', () => {
    solves.value = [solveOn(NOON, 8000)];
    attempts.value = [...attempts.value, attemptOn(NOON + DAY, { mode: 'review', grade: 'good' })];
    expect(broughtBack.value.size).toBe(0);
    // Training alone doesn't count as a review.
    attempts.value = [...attempts.value.slice(0, -1), attemptOn(NOON + DAY)];
    expect(broughtBack.value.size).toBe(1);
  });

  it('know what the card was like before an answer, without storing it', () => {
    solves.value = [solveOn(NOON, 8000)];
    const came = reviewCards.value.get(SUNE)!;
    const answer = attemptOn(NOON + DAY, { mode: 'review', grade: 'good', before: card(10) });
    attempts.value = [...attempts.value, answer];
    expect(cardBefore(answer)).toEqual(came);
    // Answers that were stored with it already mean the same.
    expect(cardBefore({ ...answer, before: came })).toEqual(came);
    expect(cardBefore({ ...answer, before: null })).toBeNull();
    solves.value = [solveOn(NOON + 2 * DAY, 8000)];
    expect(cardBefore(answer)).toEqual(card(10));
  });

  it('count from the first slow solve, not from the latest', () => {
    solves.value = [solveOn(NOON - 2 * DAY, 8000), solveOn(NOON, 8000)];
    expect(reviewCards.value.get(SUNE)!.due).toBe(startOfDay(dayOf(NOON) - 1));
  });

  it('compare with the training before the solve only', () => {
    const solve = solveOn(NOON - 10 * DAY, 8000);
    solves.value = [solve];
    expect(usualTime(SUNE, solve.date)).toBeNull();
    expect(broughtBack.value.size).toBe(0);
  });

  it('leave out cases that are not reviewed', () => {
    cards.value = new Map();
    solves.value = [solveOn(NOON, 8000)];
    expect(reviewCards.value.size).toBe(0);
  });
});

describe('cases known from solves', () => {
  const solveOf = (parts: string[], i: number): Solve => {
    const { recording } = solveWith([CROSS, ...PAIRS, ...parts], HOLDS[0]);
    return { id: `s${i}`, date: new Date(NOON + i).toISOString(), time: 20_000, turns: 60, penalty: 'none', scramble: '', recording };
  };

  it('are those of somebody who solves OLL and PLL in one look each', () => {
    solves.value = Array.from({ length: 9 }, (_, i) => solveOf([F_SUNE, T_PERM], i));
    expect(solvedWhole.value.size).toBe(0);
    solves.value = Array.from({ length: 10 }, (_, i) => solveOf([F_SUNE, T_PERM], i));
    expect([...solvedWhole.value].sort()).toEqual(['oll-27', 'pll-t']);
  });

  it('are not those that came up by luck with 2-look', () => {
    solves.value = Array.from({ length: 20 }, (_, i) => solveOf(i % 4 ? [LINE, F_SUNE, HEADLIGHTS, UA] : [F_SUNE, T_PERM], i));
    expect(solvedWhole.value.size).toBe(0);
  });
});
