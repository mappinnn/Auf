import type { Attempt } from '../data/records';

/** What attempts say about a single case. Only attempts from memory count for times. */

/** Whether an attempt tells if the case is known. Practice with the algorithm on screen doesn't. */
export const isTest = ({ outcome }: Attempt) => outcome !== 'guided';
export const isFromMemory = ({ outcome }: Attempt) => outcome === 'solved';
export const isMissed = (attempt: Attempt) => isTest(attempt) && !isFromMemory(attempt);

/** The time of an attempt in milliseconds, from its first to its last turn. */
export const attemptTime = ({ execution }: Attempt) => execution;

/**
 * How long the clock ran for attempts. In a whole last layer, it also runs between the cases and until
 * the top is lined up.
 */
export function clockTime(list: Attempt[]): number {
  const layers = new Set<string>();
  return list.reduce((sum, { recognition, execution, layer, finish = 0 }) => {
    const isRunning = layer !== undefined && layers.has(layer);
    if (layer !== undefined) layers.add(layer);
    return sum + (isRunning ? recognition : 0) + execution + finish;
  }, 0);
}

/** So many attempts make up the current level. */
export const RECENT = 12;

export function meanOf(list: Attempt[]): number | null {
  return list.length ? list.reduce((sum, attempt) => sum + attemptTime(attempt), 0) / list.length : null;
}

/** Turns per second over all given attempts. */
export function turnSpeed(list: Attempt[]): number | null {
  const time = list.reduce((sum, { execution }) => sum + execution, 0);
  return time ? list.reduce((sum, { turns }) => sum + turns, 0) / (time / 1000) : null;
}

/** The fastest attempt from memory. */
export function bestOf(list: Attempt[]): Attempt | null {
  let best: Attempt | null = null;
  for (const attempt of list) {
    if (isFromMemory(attempt) && (!best || attemptTime(attempt) < attemptTime(best))) best = attempt;
  }
  return best;
}

/** Positions of attempts that beat all earlier ones. The first one from memory counts too. */
export function bestsIn(list: Attempt[]): number[] {
  let best = Infinity;
  return list.flatMap((attempt, i) => {
    if (!isFromMemory(attempt) || attemptTime(attempt) >= best) return [];
    best = attemptTime(attempt);
    return [i];
  });
}

/** Mean time of the latest attempts from memory. Null if there are none. */
export const recentTime = (list: Attempt[] | undefined): number | null =>
  meanOf((list ?? []).filter(isFromMemory).slice(-RECENT));

/** Fewer attempts than this say nothing about a trend. */
const TREND_FROM = 6;

/** How much slower the newer half of the latest attempts was than the older half, in milliseconds. */
export function trendOf(list: Attempt[]): number | null {
  const latest = list.filter(isFromMemory).slice(-2 * RECENT);
  if (latest.length < TREND_FROM) return null;
  const half = Math.floor(latest.length / 2);
  return meanOf(latest.slice(-half))! - meanOf(latest.slice(0, half))!;
}

export function byCase(attempts: Attempt[]): Map<string, Attempt[]> {
  const result = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    const list = result.get(attempt.caseId);
    if (list) list.push(attempt);
    else result.set(attempt.caseId, [attempt]);
  }
  return result;
}
