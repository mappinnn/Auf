import type { GameRound, RushSet } from '../data/records';

/** Rounds of the scramble game, and those of Case Rush with the same cases. */
export const tunnelRounds = (rounds: GameRound[]): GameRound[] => rounds.filter(({ rush }) => !rush);
export const rushRounds = (rounds: GameRound[], set: RushSet): GameRound[] => rounds.filter(({ rush }) => rush?.set === set);

/** Older rounds say little about how fast somebody is now. */
export const RECENT = 5;
/** With fewer, a single hesitation would decide. */
const ENOUGH = 3;
/** Nobody notices less, in milliseconds. */
const LITTLE = 50;
const SLOWEST = 3;

export interface Pace {
  /** Such as "B'". */
  turn: string;
  /** Milliseconds that it takes on average, */
  time: number;
  /** and how many more than other turns. Half turns are only compared with half turns. */
  extra: number;
}

const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
const isHalf = (turn: string) => turn.endsWith('2');

/** How long each turn took in the latest rounds, those that take more than others first. */
export function paces(rounds: GameRound[]): Pace[] {
  const sums = new Map<string, [number, number]>();
  for (const { turns } of rounds.slice(-RECENT)) {
    for (const [turn, [count, total]] of Object.entries(turns)) {
      const [others, time] = sums.get(turn) ?? [0, 0];
      sums.set(turn, [others + count, time + total]);
    }
  }
  const times = [...sums].filter(([, [count]]) => count >= ENOUGH).map(([turn, [count, total]]) => ({ turn, time: total / count }));
  const usual = (half: boolean) => mean(times.filter(({ turn }) => isHalf(turn) === half).map(({ time }) => time));
  const [quarter, half] = [usual(false), usual(true)];
  return times.map(({ turn, time }) => ({ turn, time, extra: time - (isHalf(turn) ? half : quarter) })).sort((a, b) => b.extra - a.extra);
}

/** The few turns that hold the user up the most, the slowest first. Empty until enough is known. */
export const slowTurns = (rounds: GameRound[]): Pace[] =>
  paces(rounds)
    .filter(({ extra }) => extra >= LITTLE)
    .slice(0, SLOWEST)
    .sort((a, b) => b.time - a.time);

/** Null before the first round. */
export const bestScore = (rounds: GameRound[]): number | null => (rounds.length ? Math.max(...rounds.map(({ score }) => score)) : null);
