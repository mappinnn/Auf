/**
 * Decides when a case comes back, like Anki's classic scheduler (SM-2): every correct answer multiplies
 * the interval, a miss sends the card back to the start.
 */

import { noticeable } from '../timer/pauses';

export type Grade = 'again' | 'hard' | 'good' | 'easy';

export interface Card {
  caseId: string;
  /** Learning cards come back within minutes, review cards after days. */
  state: 'learning' | 'review';
  /** Milliseconds since 1970. */
  due: number;
  /** Days between reviews. Kept while a missed card is learned again. */
  interval: number;
  /** Factor by which the interval grows. */
  ease: number;
  /** Position in the learning steps. */
  step: number;
  reviews: number;
  lapses: number;
  /** Day of the first review, as `dayOf` counts. */
  firstDay: number;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LEARNING_STEPS = [1, 10];
const START_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_INTERVAL = 365;
/** Days start at 4 in the morning, so late sessions still count for the evening. */
const DAY_STARTS_AT = 4;

/** Number of the day a moment belongs to, in local time. */
export function dayOf(time: number): number {
  const date = new Date(time);
  date.setHours(date.getHours() - DAY_STARTS_AT);
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
}

/** When a day begins. */
export function startOfDay(day: number): number {
  const date = new Date(day * DAY);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), DAY_STARTS_AT).getTime();
}

/** Days between reviews when a card starts again. It was known once, so not from the very beginning. */
const afterMiss = (interval: number): number => Math.max(1, Math.round(interval * 0.25));

/** Schedules a card after an answer. `card` is null the first time. `random` spreads cards over days. */
export function schedule(card: Card | null, caseId: string, grade: Grade, now: number, random = Math.random): Card {
  const base: Card = card ?? {
    caseId,
    state: 'learning',
    due: now,
    interval: 0,
    ease: START_EASE,
    step: 0,
    reviews: 0,
    lapses: 0,
    firstDay: dayOf(now),
  };
  const next = { ...base, reviews: base.reviews + 1 };

  const wait = (step: number, minutes = LEARNING_STEPS[step]): Card => ({
    ...next,
    state: 'learning',
    step,
    due: now + minutes * MINUTE,
  });
  const comeBackIn = (days: number): Card => {
    const interval = Math.min(MAX_INTERVAL, Math.max(1, Math.round(days)));
    return { ...next, state: 'review', step: 0, interval, due: startOfDay(dayOf(now) + interval) };
  };

  if (base.state === 'learning') {
    // Known at first sight: no need to learn it.
    const isFirst = card === null;
    switch (grade) {
      case 'again':
        return wait(0);
      case 'hard':
        return wait(base.step, base.step === 0 ? 5 : LEARNING_STEPS[base.step]);
      case 'good':
        if (!isFirst && base.step + 1 < LEARNING_STEPS.length) return wait(base.step + 1);
        return comeBackIn(Math.max(1, base.interval));
      case 'easy':
        return comeBackIn(Math.max(4, base.interval * 1.3));
    }
  }

  const late = Math.max(0, dayOf(now) - dayOf(base.due));
  const spread = (days: number) => (days < 3 ? days : days * (0.95 + random() * 0.1));
  const hard = Math.max(base.interval + 1, base.interval * 1.2);
  const good = Math.max(hard + 1, (base.interval + late / 2) * base.ease);
  switch (grade) {
    case 'again':
      next.lapses++;
      next.ease = Math.max(MIN_EASE, base.ease - 0.2);
      next.interval = afterMiss(base.interval);
      return wait(LEARNING_STEPS.length - 1);
    case 'hard':
      next.ease = Math.max(MIN_EASE, base.ease - 0.15);
      return comeBackIn(spread(hard));
    case 'good':
      return comeBackIn(spread(good));
    case 'easy':
      next.ease = base.ease + 0.15;
      return comeBackIn(spread(Math.max(good + 1, (base.interval + late) * base.ease * 1.3)));
  }
}

/** So many times as long as a stop that counts, on top of the time in training, and somebody had to think or went wrong. */
const SLOWER = 5;

/**
 * Whether a case took somebody much longer in a real solve than usual in training: five seconds in a slow solve, and
 * less in a faster one. Unknown without a time from training.
 *
 * @param solve time of the whole solve
 */
export const isSlow = (time: number, usual: number | null, solve: number): boolean => usual !== null && time >= usual + SLOWER * noticeable(solve);

/**
 * A card after its case was slow in a solve: it comes back on the next day, and the breaks after that are short again,
 * like after a miss. Cards that come up by then anyway stay as they are.
 */
export function bringBack(card: Card, now: number): Card {
  const due = startOfDay(dayOf(now) + 1);
  if (card.state === 'learning' || card.due <= due) return card;
  return { ...card, due, interval: afterMiss(card.interval) };
}

export interface Queue {
  /** Missed or new cards that come back within minutes. */
  learning: Card[];
  /** Cards whose day has come. */
  due: Card[];
  /** Cases never reviewed that may be started today. */
  fresh: string[];
}

/** Takes one case of each set in turn, so that new ones come from all sets from the first day on. */
export function mix(sets: string[][]): string[] {
  const longest = Math.max(0, ...sets.map((ids) => ids.length));
  return Array.from({ length: longest }, (_, i) => sets.flatMap((ids) => ids.slice(i, i + 1))).flat();
}

/** `caseIds` are the cases of the deck, in the order in which new ones come up. */
export function buildQueue(caseIds: string[], cards: ReadonlyMap<string, Card>, newPerDay: number, now: number): Queue {
  const today = dayOf(now);
  const known = caseIds.flatMap((id) => cards.get(id) ?? []);
  // Those that have left the deck since then count as well.
  const startedToday = [...cards.values()].filter((card) => card.firstDay === today).length;
  return {
    learning: known.filter((card) => card.state === 'learning').sort((a, b) => a.due - b.due),
    due: known.filter((card) => card.state === 'review' && dayOf(card.due) <= today).sort((a, b) => a.due - b.due),
    fresh: caseIds.filter((id) => !cards.has(id)).slice(0, Math.max(0, newPerDay - startedToday)),
  };
}

/** Learning cards may come early if there is nothing else to do. */
const LEARN_AHEAD = 20 * MINUTE;

/**
 * Picks the next case: learning cards whose time has come, then due and new ones mixed. Avoids asking
 * the same case twice in a row. Null if everything is done for now.
 */
export function pickNext(queue: Queue, last: string | null, now: number, random = Math.random): string | null {
  const ready = queue.learning.find((card) => card.due <= now && card.caseId !== last);
  if (ready) return ready.caseId;

  const due = queue.due.filter((card) => card.caseId !== last);
  const fresh = queue.fresh.filter((id) => id !== last);
  if (due.length || fresh.length) {
    const takeFresh = random() * (due.length + fresh.length) < fresh.length;
    if (takeFresh) return fresh[0];
    return due[Math.floor(random() * due.length)].caseId;
  }

  const ahead = queue.learning.filter((card) => card.due <= now + LEARN_AHEAD);
  return (ahead.find((card) => card.caseId !== last) ?? ahead[0])?.caseId ?? null;
}

/** "in 10 minutes", "tomorrow", "in 12 days". */
export function describeDue(card: Card, now: number): string {
  if (card.state === 'learning') {
    const minutes = Math.round((card.due - now) / MINUTE);
    return minutes <= 0 ? 'now' : minutes === 1 ? 'in 1 minute' : `in ${minutes} minutes`;
  }
  const days = dayOf(card.due) - dayOf(now);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return days < 60 ? `in ${days} days` : `in ${Math.round(days / 30)} months`;
}
