import { caseById, setById, type AlgCase, type SetId } from '../algs/library';
import type { Attempt, GameRound, RushSet } from '../data/records';
import { meanValue } from '../timer/progress';
import { isFromMemory, isTest } from '../train/insights';
import { RECENT } from './pace';
import type { RushCase } from './rush';

const SETS: Record<RushSet, SetId[]> = {
  two: ['oll2', 'pll2'],
  'two-oll': ['oll2'],
  'two-pll': ['pll2'],
  full: ['oll', 'pll'],
  'full-oll': ['oll'],
  'full-pll': ['pll'],
  f2l: ['f2l'],
};

export const casesOf = (set: RushSet): AlgCase[] => SETS[set].flatMap((id) => setById(id).cases);

type Attempts = ReadonlyMap<string, Attempt[]>;

/** The cases that somebody has solved without help, in training, in reviews or in the game. */
export const knownCases = (cases: AlgCase[], rounds: GameRound[], attempts: Attempts): AlgCase[] =>
  cases.filter(({ id }) => attempts.get(id)?.some(isFromMemory) || rounds.some(({ rush }) => rush?.cases[id]));

/** With fewer cases, there is nothing left to recognize. */
export const FEWEST = 4;

/** A case that was missed counts like one that took this many milliseconds. */
const MISSED = 15_000;
/** Attempts in training that say something about a case that didn't come up in the game lately. */
const TRIES = 8;


/** How long each case took in the latest rounds, from the first look at it to the last turn. */
function sumUp(rounds: GameRound[]): Map<string, { count: number; total: number; missed: number }> {
  const sums = new Map<string, { count: number; total: number; missed: number }>();
  const of = (id: string) => sums.get(id) ?? sums.set(id, { count: 0, total: 0, missed: 0 }).get(id)!;
  for (const { rush } of rounds.filter((round) => round.rush).slice(-RECENT)) {
    for (const [id, [count, total]] of Object.entries(rush!.cases)) {
      const sum = of(id);
      sum.count += count;
      sum.total += total;
    }
    for (const id of rush!.missed) of(id).missed++;
  }
  return sums;
}

const costOf = ({ count, total, missed }: { count: number; total: number; missed: number }) => (total + missed * MISSED) / (count + missed);

/** The same from training, for cases that haven't come up in the game. */
function costInTraining(attempts: Attempt[] = []): number | null {
  const tries = attempts.filter(isTest).slice(-TRIES);
  return tries.length ? meanValue(tries.map((attempt) => (isFromMemory(attempt) ? Math.min(MISSED, attempt.recognition + attempt.execution) : MISSED))) : null;
}

/** Nothing is known about a case yet, so it comes up a little more often. */
const UNKNOWN = 1.3;
const [LEAST, MOST] = [0.5, 3];

/** The cases for a round. Those that take long come up more often. */
export function rushPool(cases: AlgCase[], rounds: GameRound[], attempts: Attempts): RushCase[] {
  const sums = sumUp(rounds);
  const costs = cases.map(({ id }) => (sums.has(id) ? costOf(sums.get(id)!) : costInTraining(attempts.get(id))));
  const known = costs.filter((cost) => cost !== null);
  const usual = known.length ? meanValue(known) : 1;
  return cases.map((item, i) => {
    const cost = costs[i];
    return { item, weight: cost === null ? UNKNOWN : Math.min(MOST, Math.max(LEAST, (cost / usual) ** 1.5)) };
  });
}

export interface SlowCase {
  item: AlgCase;
  /** Milliseconds that it takes on average. Null if it was never solved without help. */
  time: number | null;
  missed: number;
}

/** Until so many cases have come up, none of them stands out. */
const ENOUGH = 4;
const SLOWEST = 3;
/** Compared with the others. Less can be chance. */
const MUCH = 1.2;

/** The few of these cases that cost the most time in the latest rounds, the worst first. */
export function slowCases(rounds: GameRound[], cases: AlgCase[]): SlowCase[] {
  const all = [...sumUp(rounds)].map(([id, sum]) => ({ item: caseById(id)!, ...sum, cost: costOf(sum) }));
  if (all.length < ENOUGH) return [];
  const usual = meanValue(all.map(({ cost }) => cost));
  return all
    .filter(({ item, cost }) => cost >= usual * MUCH && cases.includes(item))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, SLOWEST)
    .map(({ item, count, total, missed }) => ({ item, time: count ? total / count : null, missed }));
}
