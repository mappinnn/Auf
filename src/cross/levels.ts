import type { CrossTry } from '../data/records';

/** The levels of the cross trainer. */
export interface Level {
  name: string;
  /** How many turns its crosses need, with the share of each. */
  lengths: [turns: number, share: number][];
  /** So many turns more than the shortest way are still good. */
  spare: number;
}

export const LEVELS: Level[] = [
  { name: '2 to 3 turns', lengths: [[2, 0.4], [3, 0.6]], spare: 1 },
  { name: '4 turns', lengths: [[4, 1]], spare: 1 },
  { name: '5 turns', lengths: [[5, 1]], spare: 2 },
  { name: '6 turns', lengths: [[6, 1]], spare: 2 },
  { name: '7 to 8 turns', lengths: [[7, 0.9], [8, 0.1]], spare: 3 },
];

export function randomLength({ lengths }: Level, random = Math.random): number {
  let left = random();
  return (lengths.find(([, share]) => (left -= share) < 0) ?? lengths.at(-1)!)[0];
}

/** So many of the latest tries have to be good for the next level. */
export const WINDOW = 5;
export const NEEDED = 4;

/**
 * Found alone, and not much longer than the shortest way. With closed eyes, the length doesn't matter: whoever gets
 * there has planned all of it.
 */
export const isGood = ({ outcome, turns, best, level, isBlind }: Pick<CrossTry, 'outcome' | 'turns' | 'best' | 'level' | 'isBlind'>): boolean =>
  outcome === 'solved' && (!!isBlind || turns <= best + LEVELS[level].spare);

/** Somebody who has seen the solution of a cross and does it again doesn't show anything new. */
export const counted = (list: CrossTry[]): CrossTry[] => list.filter(({ isRepeat }) => !isRepeat);

const isPassedBy = (window: CrossTry[]) => window.filter(isGood).length >= NEEDED;

/** Crosses with open and with closed eyes have their own levels. */
export const triesOf = (all: CrossTry[], isBlind: boolean): CrossTry[] => all.filter((item) => !!item.isBlind === isBlind);

/** The latest tries of a level since the user started with it, oldest first. */
export const recentTries = (all: CrossTry[], level: number, since: string, isBlind = false): CrossTry[] =>
  counted(triesOf(all, isBlind)).filter((item) => item.level === level && item.date > since).slice(-WINDOW);

export const isPassed = (recent: CrossTry[]): boolean => isPassedBy(recent);

/** How many levels were ever passed: the highest one counts, whoever can do it can do those below. */
export function passedLevels(all: CrossTry[], isBlind = false): number {
  let passed = 0;
  const byLevel = LEVELS.map((): CrossTry[] => []);
  for (const item of counted(triesOf(all, isBlind))) {
    const list = byLevel[item.level];
    list.push(item);
    if (isPassedBy(list.slice(-WINDOW))) passed = Math.max(passed, item.level + 1);
  }
  return passed;
}

/** Turns beyond the shortest way, on average over tries without help. Null without any. */
export function extraTurns(list: CrossTry[]): number | null {
  const own = counted(list).filter(({ outcome }) => outcome === 'solved');
  return own.length ? own.reduce((sum, { turns, best }) => sum + turns - best, 0) / own.length : null;
}
