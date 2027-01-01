import { describe, expect, it } from 'vitest';
import { bringBack, buildQueue, dayOf, describeDue, isSlow, mix, pickNext, schedule, startOfDay, type Card, type Grade } from '../src/train/review';

const MINUTE = 60_000;
const NOON = new Date(2026, 2, 10, 12).getTime();
const middle = () => 0.5; // no spreading

/** Answers a card whenever it is due and returns the intervals in days. */
function answer(grades: Grade[], start: Card | null = null) {
  let card = start;
  let now = NOON;
  const waits: string[] = [];
  for (const grade of grades) {
    card = schedule(card, 'x', grade, now, middle);
    waits.push(describeDue(card, now));
    now = Math.max(now, card.due);
  }
  return { card: card!, waits };
}

describe('scheduler', () => {
  it('makes the interval longer with every correct answer', () => {
    const days: number[] = [];
    let card: Card | null = null;
    let now = NOON;
    for (let i = 0; i < 8; i++) {
      card = schedule(card, 'x', 'good', now, middle);
      days.push(card.interval);
      now = card.due;
    }
    expect(days[0]).toBe(1);
    for (let i = 1; i < days.length; i++) expect(days[i]).toBeGreaterThan(days[i - 1]);
    expect(days).toEqual([1, 3, 8, 20, 50, 125, 313, 365]);
  });

  it('teaches a missed new card in short steps first', () => {
    expect(answer(['again', 'good', 'good', 'good']).waits).toEqual(['in 1 minute', 'in 10 minutes', 'tomorrow', 'in 3 days']);
  });

  it('brings a forgotten card back soon and shortens its interval', () => {
    const { card } = answer(['good', 'good', 'good', 'good']);
    expect(card.interval).toBe(20);
    const missed = schedule(card, 'x', 'again', card.due, middle);
    expect(missed).toMatchObject({ state: 'learning', lapses: 1, interval: 5, due: card.due + 10 * MINUTE });
    expect(missed.ease).toBeLessThan(card.ease);
    const back = schedule(missed, 'x', 'good', missed.due, middle);
    expect(back).toMatchObject({ state: 'review', interval: 5 });
  });

  it('orders the four answers', () => {
    const { card } = answer(['good', 'good', 'good']);
    const days = (['hard', 'good', 'easy'] as const).map((grade) => schedule(card, 'x', grade, card.due, middle).interval);
    expect(days[0]).toBeGreaterThan(card.interval);
    expect(days[1]).toBeGreaterThan(days[0]);
    expect(days[2]).toBeGreaterThan(days[1]);
  });

  it('never makes learning harder than it can recover from', () => {
    let card = answer(['good']).card;
    for (let i = 0; i < 30; i++) {
      card = schedule(card, 'x', 'again', card.due, middle);
      card = schedule(card, 'x', 'good', card.due, middle);
    }
    expect(card.ease).toBe(1.3);
    expect(schedule(card, 'x', 'good', card.due, middle).interval).toBeGreaterThan(card.interval);
  });

  it('counts days from 4 in the morning, also when the clocks change', () => {
    const lateNight = new Date(2026, 2, 11, 2, 30).getTime();
    expect(dayOf(lateNight)).toBe(dayOf(NOON));
    expect(dayOf(new Date(2026, 2, 11, 4, 1).getTime())).toBe(dayOf(NOON) + 1);
    for (let day = dayOf(NOON); day < dayOf(NOON) + 400; day++) {
      expect(dayOf(startOfDay(day))).toBe(day);
      expect(dayOf(startOfDay(day) - 1)).toBe(day - 1);
    }
  });
});

describe('queue', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('limits new cards per day', () => {
    const cards = new Map<string, Card>();
    expect(buildQueue(ids, cards, 2, NOON).fresh).toEqual(['a', 'b']);
    cards.set('a', schedule(null, 'a', 'good', NOON, middle));
    expect(buildQueue(ids, cards, 2, NOON).fresh).toEqual(['b']);
    cards.set('b', schedule(null, 'b', 'again', NOON, middle));
    expect(buildQueue(ids, cards, 2, NOON).fresh).toEqual([]);
    expect(buildQueue(ids, cards, 2, startOfDay(dayOf(NOON) + 1)).fresh).toEqual(['c', 'd']);
  });

  it('counts cases that have left the deck since then towards the limit', () => {
    const cards = new Map([['gone', schedule(null, 'gone', 'good', NOON, middle)]]);
    expect(buildQueue(ids, cards, 2, NOON).fresh).toEqual(['a']);
  });

  it('takes new cases from all sets in turn', () => {
    expect(mix([['a', 'b', 'c'], ['x'], [], ['1', '2']])).toEqual(['a', 'x', '1', 'b', '2', 'c']);
    expect(mix([])).toEqual([]);
  });

  it('only contains cards of the deck', () => {
    const cards = new Map([['gone', schedule(null, 'gone', 'good', NOON, middle)]]);
    const later = startOfDay(dayOf(NOON) + 5);
    expect(buildQueue(ids, cards, 0, later)).toEqual({ learning: [], due: [], fresh: [] });
  });

  it('asks everything that is due and then stops', () => {
    const cards = new Map<string, Card>();
    let now = NOON;
    let last: string | null = null;
    const asked: string[] = [];
    for (let guard = 0; guard < 50; guard++) {
      const next = pickNext(buildQueue(ids, cards, 5, now), last, now);
      if (!next) break;
      expect(next).not.toBe(last);
      asked.push(next);
      // "a" is missed once, everything else is known.
      const grade = next === 'a' && asked.filter((id) => id === 'a').length === 1 ? 'again' : 'good';
      cards.set(next, schedule(cards.get(next) ?? null, next, grade, now, middle));
      last = next;
      now += 30_000;
    }
    expect(new Set(asked).size).toBe(5);
    // Missed, then the two learning steps.
    expect(asked.filter((id) => id === 'a').length).toBeGreaterThanOrEqual(2);
    expect([...cards.values()].filter((card) => card.state === 'review').length).toBeGreaterThanOrEqual(4);
  });

  it('catches up with everything that is due before it brings anything new', () => {
    const old = answer(['good', 'good']).card;
    const cards = new Map(['a', 'b', 'c'].map((id) => [id, { ...old, caseId: id, due: startOfDay(dayOf(NOON) - 3) }]));
    const queue = buildQueue(ids, cards, 5, NOON);
    expect(queue.fresh.length).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) expect(['b', 'c']).toContain(pickNext(queue, 'a', NOON));
    expect(pickNext({ ...queue, due: [] }, 'a', NOON)).toBe(queue.fresh[0]);
    // Better something new than the same case twice in a row.
    expect(pickNext({ ...queue, due: queue.due.slice(0, 1) }, queue.due[0].caseId, NOON)).toBe(queue.fresh[0]);
  });

  it('prefers a learning card whose time has come, and never repeats a card if there are others', () => {
    const cards = new Map([['a', schedule(null, 'a', 'again', NOON, middle)]]);
    const queue = buildQueue(ids, cards, 5, NOON);
    expect(pickNext(queue, 'a', NOON + 2 * MINUTE)).not.toBe('a');
    expect(pickNext(queue, 'b', NOON + 2 * MINUTE)).toBe('a');
    expect(pickNext(queue, 'x', NOON)).not.toBe('a'); // not yet
  });
});

describe('a case that was slow in a solve', () => {
  const known: Card = { ...answer(['good', 'good', 'good', 'good']).card, due: startOfDay(dayOf(NOON) + 20) };

  it('comes back on the next day, and soon after that', () => {
    const back = bringBack(known, NOON);
    expect(describeDue(back, NOON)).toBe('tomorrow');
    expect(back).toEqual({ ...known, due: startOfDay(dayOf(NOON) + 1), interval: 5 });
    // It wasn't a review, so it isn't counted as one.
    expect(back.reviews).toBe(known.reviews);
    const next = schedule(back, 'x', 'good', back.due, middle);
    expect(next.interval).toBeLessThan(schedule(known, 'x', 'good', known.due, middle).interval);
  });

  it('stays as it is if it comes up by then anyway', () => {
    for (const days of [-3, 0, 1]) {
      const card = { ...known, due: startOfDay(dayOf(NOON) + days) };
      expect(bringBack(card, NOON)).toBe(card);
    }
    const missed = schedule(known, 'x', 'again', NOON, middle);
    expect(bringBack(missed, NOON)).toBe(missed);
  });

  it('needs a time from training to compare with', () => {
    expect(isSlow(60_000, null, 90_000)).toBe(false);
    expect(isSlow(6950, 2000, 60_000)).toBe(false);
    expect(isSlow(7000, 2000, 60_000)).toBe(true);
    // In a solve of nine seconds, one and a half are a lot.
    expect(isSlow(2650, 1200, 9000)).toBe(false);
    expect(isSlow(2700, 1200, 9000)).toBe(true);
  });
});
