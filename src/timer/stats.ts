import type { Recording } from './recording';

export type Penalty = 'none' | '+2' | 'dnf';

export interface Solve {
  id: string;
  /** ISO date. */
  date: string;
  /** Milliseconds without penalty. */
  time: number;
  penalty: Penalty;
  /** Empty if the cube was scrambled by hand. */
  scramble: string;
  /** Milliseconds from the first to the last turn of the scramble. Missing if it was done by hand, or only in part. */
  scrambled?: number;
  /** Number of turns; a half turn counts once. */
  turns: number;
  /** Missing in solves from before the app recorded turns. */
  recording?: Recording;
}

/** Counted time in milliseconds. A DNF is slower than everything else. */
export function finalTime({ time, penalty }: Solve): number {
  if (penalty === 'dnf') return Infinity;
  return Math.floor(time / 10) * 10 + (penalty === '+2' ? 2000 : 0);
}

/** The least time that a scramble took, or null. */
export function fastestScramble(solves: Solve[]): number | null {
  const times = solves.flatMap(({ scrambled }) => scrambled ?? []);
  return times.length ? times.reduce((a, b) => Math.min(a, b)) : null;
}

/** Averages are rounded to hundredths, single times are cut off. */
export const roundMean = (time: number): number => Math.round(time / 10) * 10;
const meanOf = (times: number[]) => roundMean(times.reduce((a, b) => a + b, 0) / times.length);

/**
 * Mean without the best and the worst 5% of the times, as all cubing timers count it. That is one time at
 * each end of an average of 5 or 12, and five at each end of an average of 100.
 */
export function average(solves: Solve[], size: number): number | null {
  return solves.length < size ? null : trimmedMean(solves.slice(-size).map(finalTime).sort((a, b) => a - b));
}

/** @param sorted fastest first */
export function trimmedMean(sorted: number[]): number {
  const dropped = Math.ceil(sorted.length * 0.05);
  return meanOf(sorted.slice(dropped, -dropped));
}

/** Where a time belongs in a sorted list: before all others that are as long or longer. */
export function placeOf(sorted: number[], time: number): number {
  let [from, to] = [0, sorted.length];
  while (from < to) {
    const middle = (from + to) >> 1;
    if (sorted[middle] < time) from = middle + 1;
    else to = middle;
  }
  return from;
}

export function bestAverage(solves: Solve[], size: number): number | null {
  if (solves.length < size) return null;
  const times = solves.map(finalTime);
  // Sorted once. From one average to the next, only one time leaves and one comes, which matters with a thousand of them.
  const sorted = times.slice(0, size).sort((a, b) => a - b);
  let best = trimmedMean(sorted);
  for (let end = size; end < times.length; end++) {
    sorted.splice(placeOf(sorted, times[end - size]), 1);
    sorted.splice(placeOf(sorted, times[end]), 0, times[end]);
    best = Math.min(best, trimmedMean(sorted));
  }
  return best;
}

export function bestSingle(solves: Solve[]): number | null {
  return solves.length ? Math.min(...solves.map(finalTime)) : null;
}

/** The first one with the best time. Null if none of them counts. */
export function bestSolve(solves: Solve[]): Solve | null {
  if (!solves.length) return null;
  const best = solves.reduce((a, b) => (finalTime(b) < finalTime(a) ? b : a));
  return Number.isFinite(finalTime(best)) ? best : null;
}

/** Mean of all finished solves. */
export function mean(solves: Solve[]): number | null {
  const times = solves.map(finalTime).filter(Number.isFinite);
  return times.length ? meanOf(times) : null;
}

/** "12.34s", or "1:05.23" from a minute on. */
export function formatTime(ms: number | null): string {
  if (ms === null) return '-';
  if (!Number.isFinite(ms)) return 'DNF';
  const hundredths = Math.floor(ms / 10 + 1e-6);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = ((hundredths % 6000) / 100).toFixed(2);
  return minutes ? `${minutes}:${seconds.padStart(5, '0')}` : `${seconds}s`;
}

export function formatSolve(solve: Solve): string {
  return formatTime(finalTime(solve)) + (solve.penalty === '+2' ? '+' : '');
}
