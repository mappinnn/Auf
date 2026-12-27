import { computed } from '@preact/signals';
import { caseById, type AlgCase } from '../algs/library';
import { breakDown, type Breakdown, type Learned } from '../timer/breakdown';
import type { Recording } from '../timer/recording';
import type { Solve } from '../timer/stats';
import { byCase, recentTime } from '../train/insights';
import { bringBack, isSlow, type Card } from '../train/review';
import type { Attempt } from './records';
import { attempts, cards, choices, solves } from './store';

/** What training and solves together tell about every case. */

export const algsOf = (item: AlgCase): string[] => [...item.algs, ...(choices.value.get(item.id)?.own ?? [])];
/** The algorithm the user wants to learn for a case. */
export const chosenAlg = (item: AlgCase): string => choices.value.get(item.id)?.alg ?? item.algs[0];

export const attemptsByCase = computed(() => byCase(attempts.value));

/** Changes only when cases may get another name: with the first training of a full case and with own algorithms. */
const learnedNames = computed(() =>
  [
    ...[...attemptsByCase.value.keys()].filter((id) => ['oll', 'pll'].includes(caseById(id)?.set ?? '')),
    ...[...choices.value.values()].flatMap(({ caseId, own = [] }) => own.map((alg) => `${caseId}: ${alg}`)),
  ].join('\n'),
);
const learned: Learned = { algsOf, hasTrained: ({ id }) => attemptsByCase.value.has(id) };

const known = new WeakMap<Recording, { names: string; breakdown: Breakdown | null }>();

/** Null for solves without a complete recording. */
export function breakdownOf({ recording }: Solve): Breakdown | null {
  if (!recording) return null;
  const names = learnedNames.value;
  let entry = known.get(recording);
  if (entry?.names !== names) known.set(recording, (entry = { names, breakdown: breakDown(recording, learned) }));
  return entry.breakdown;
}

export interface SeenCase {
  /** When the solve was finished, as an ISO date. */
  date: string;
  /** Milliseconds before the first turn of the case. */
  looking: number;
  /** Only the turning, like in training. */
  time: number;
  /** Of the whole solve. */
  solve: number;
}

/** Older solves say little about how fast somebody is now, and there may be thousands of them. */
const LATEST = 300;

/** Last layer cases in the latest solves, oldest first. */
export const casesInSolves = computed(() => {
  const found = new Map<string, SeenCase[]>();
  for (const solve of solves.value.slice(-LATEST)) {
    for (const { algCase, recognition, start, end } of breakdownOf(solve)?.cases ?? []) {
      const seen = { date: solve.date, looking: recognition, time: end - start - recognition, solve: solve.time };
      const list = found.get(algCase.id);
      if (list) list.push(seen);
      else found.set(algCase.id, [seen]);
    }
  }
  return found;
});

/** Fewer steps than this say nothing about whether somebody knows the full sets. */
const ENOUGH = 10;
/** With 2-look, a step takes one look in about one of ten solves, by luck. */
const MOSTLY = 0.8;

/** Cases of full OLL and PLL in the latest solves of somebody who usually solves the whole step in one look. */
export const solvedWhole = computed((): ReadonlySet<string> => {
  const breakdowns = solves.value.slice(-LATEST).flatMap((solve) => breakdownOf(solve) ?? []);
  return new Set(
    (['oll', 'pll'] as const).flatMap((id) => {
      const steps = breakdowns.flatMap(({ steps: all }) => all.filter((step) => step.id === id && !step.skipped && step.algCase));
      const whole = steps.filter(({ parts }) => parts.length === 0);
      return steps.length >= ENOUGH && whole.length >= steps.length * MOSTLY ? whole.map(({ algCase }) => algCase!.id) : [];
    }),
  );
});

/** Usual time in training up to a moment. Later training doesn't make an earlier solve slow. */
export const usualTime = (caseId: string, until: string): number | null =>
  recentTime(attemptsByCase.value.get(caseId)?.filter(({ date }) => date < until));

/** Later than any date */
const EVER = '~';

/** The first solve since the last review before some moment in which a case was slow. */
function slowSolveOf(caseId: string, until = EVER): SeenCase | undefined {
  const list = casesInSolves.value.get(caseId);
  if (!list) return undefined;
  const reviewed = attemptsByCase.value.get(caseId)?.findLast(({ grade, date }) => grade && date < until)?.date ?? '';
  return list.find(({ date, looking, time, solve }) => date > reviewed && date < until && isSlow(looking + time, usualTime(caseId, date), solve));
}

/** The card as it came up in a review. What is stored with the answer doesn't know about slow solves. */
export function cardBefore({ caseId, date, before }: Attempt): Card | null {
  const seen = before && slowSolveOf(caseId, date);
  return seen ? bringBack(before, Date.parse(seen.date)) : (before ?? null);
}

/** Cards that come back sooner because their case was slow in a solve, with that solve. */
export const broughtBack = computed(() => {
  const list = new Map<string, { card: Card; seen: SeenCase }>();
  for (const [id, stored] of cards.value) {
    const seen = slowSolveOf(id);
    const card = seen && bringBack(stored, Date.parse(seen.date));
    if (card && card !== stored) list.set(id, { card, seen });
  }
  return list;
});

/**
 * The review cards as they come up. The stored ones only know about reviews. What the solves add is worked out anew
 * each time, so a deleted solve doesn't leave anything behind.
 */
export const reviewCards = computed(
  (): ReadonlyMap<string, Card> => new Map([...cards.value].map(([id, card]) => [id, broughtBack.value.get(id)?.card ?? card])),
);
