import type { GameRound, RushTry } from '../data/records';
import { ROW } from './rush';

/** What the time of a round was spent on. */
export const SHARES = ['recognition', 'execution', 'mistakes', 'missed', 'open'] as const;
export type Share = (typeof SHARES)[number];

export const timeOf = ({ recognition, execution, lost }: RushTry): number => recognition + execution + lost;

/** The parts of the time for one case. Only one that was solved without help has more than one. */
export function partsOf(item: RushTry): [Share, number][] {
  const { outcome, recognition, execution, lost } = item;
  if (outcome === 'open') return [['open', timeOf(item)]];
  if (outcome !== 'solved') return [['missed', timeOf(item)]];
  return [
    ['recognition', recognition],
    ['execution', execution],
    ['mistakes', lost],
  ];
}

/** Milliseconds of the whole round for each of them. */
export function sharesOf(tries: RushTry[]): [Share, number][] {
  const parts = tries.flatMap(partsOf);
  return SHARES.map((share): [Share, number] => [share, parts.reduce((sum, [name, time]) => (name === share ? sum + time : sum), 0)]).filter(([, time]) => time > 0);
}

/** How many cases in a row were solved after each of them. */
export function streaksOf(tries: RushTry[]): number[] {
  let streak = 0;
  return tries.map(({ outcome, mistakes }) => (streak = outcome === 'solved' ? (mistakes ? 1 : streak + 1) : 0));
}

/** Every full row won some time. */
export const isRow = (streak: number): boolean => streak > 0 && streak % ROW === 0;

const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;

export interface Averages {
  /** Milliseconds for one case, */
  time: number;
  /** to find it, */
  recognition: number;
  /** and to turn it. */
  execution: number;
  turnsPerSecond: number;
}

/** What a case takes that was solved without help. Null if there is none. */
export function averagesOf(tries: RushTry[]): Averages | null {
  const solved = tries.filter(({ outcome }) => outcome === 'solved');
  if (!solved.length) return null;
  const execution = mean(solved.map((item) => item.execution));
  return {
    time: mean(solved.map(timeOf)),
    recognition: mean(solved.map(({ recognition }) => recognition)),
    execution,
    turnsPerSecond: execution ? mean(solved.map(({ turns }) => turns)) / (execution / 1000) : 0,
  };
}

/** The time of a case in one round, with everything else that belongs to it. Rounds without the single cases have it, too. */
export const timePerCase = ({ score, rush }: GameRound): number => Object.values(rush!.cases).reduce((sum, [, time]) => sum + time, 0) / score;

/** With fewer, chance decides. */
const ENOUGH = 3;

/** What every case takes on average in the given rounds, if it was solved often enough. */
export function usualTimes(rounds: GameRound[]): Map<string, number> {
  const sums = new Map<string, [count: number, total: number]>();
  for (const { rush } of rounds) {
    for (const [id, [count, total]] of Object.entries(rush?.cases ?? {})) {
      const [others, time] = sums.get(id) ?? [0, 0];
      sums.set(id, [others + count, time + total]);
    }
  }
  return new Map([...sums].filter(([, [count]]) => count >= ENOUGH).map(([id, [count, total]]) => [id, total / count]));
}

/** The few cases of a round that cost the most time, each of them once. */
export const hardest = (tries: RushTry[], many: number): string[] =>
  [...new Set(tries.filter(({ outcome }) => outcome !== 'open').sort((a, b) => timeOf(b) - timeOf(a)).map(({ caseId }) => caseId))].slice(0, many);
