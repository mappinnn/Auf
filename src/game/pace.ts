import { HOP_RULES, type GameRound, type RushSet } from '../data/records';

/** Rounds of the scramble game, those of Turn Tide, and those of Case Rush with the same cases. */
export const tunnelRounds = (rounds: GameRound[]): GameRound[] => rounds.filter(({ rush, hop }) => !rush && !hop);
export const hopRounds = (rounds: GameRound[]): GameRound[] => rounds.filter(({ hop }) => hop?.rules === HOP_RULES);
/** Runs of Turn Tide from the time when there were no points. */
export const timedRounds = (rounds: GameRound[]): GameRound[] => rounds.filter(({ hop }) => hop && hop.rules !== HOP_RULES);
/** The time of the longest run in milliseconds, also of those without points. At first, it was easier to stay in. */
export const longestRun = (rounds: GameRound[]): number => Math.max(0, ...rounds.filter(({ hop }) => hop?.rules).map(({ time }) => time));
/** With all cases or only those that the user knew. Together if that doesn't matter, but then their scores can't be compared. */
export const rushRounds = (rounds: GameRound[], set: RushSet, isKnown?: boolean): GameRound[] =>
  rounds.filter(({ rush }) => rush?.set === set && (isKnown === undefined || !!rush.known === isKnown));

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

/** With fewer tiles of a kind, nobody can tell whether it is a hard one. */
const ENOUGH_TILES = 8;
/** Nobody hits every single one. */
const OFTEN = 0.12;

export interface Trouble {
  /** Such as "B'". */
  turn: string;
  /** Part of them that went wrong lately, from 0 to 1. */
  part: number;
}

/** The turns that went wrong most often in the latest runs over the islands. */
export function hardTurns(rounds: GameRound[]): Trouble[] {
  const sums = new Map<string, [number, number]>();
  for (const { hop } of rounds.slice(-RECENT)) {
    for (const [turn, [count, wrong]] of Object.entries(hop!.slips)) {
      const [others, before] = sums.get(turn) ?? [0, 0];
      sums.set(turn, [others + count, before + wrong]);
    }
  }
  return [...sums]
    .filter(([, [count, wrong]]) => count >= ENOUGH_TILES && wrong / count >= OFTEN)
    .map(([turn, [count, wrong]]) => ({ turn, part: wrong / count }))
    .sort((a, b) => b.part - a.part)
    .slice(0, SLOWEST);
}
