import { caseById } from '../algs/library';
import type { StageId } from './breakdown';
import { adviceFor, type Advice, type Knowledge, type SolveFacts } from './coach';
import { noticeable } from './pauses';
import { meanValue } from './progress';

/** How far it is to the time somebody wants to reach, and what gets them there. All times in milliseconds. */

/** The way to the goal is a cube with so many visible stickers. */
export const STICKERS = 27;
/** So many solves tell how fast somebody usually is. */
export const RECENT = 5;

export interface Standing {
  /** The fastest solve. The goal is a single solve, so only this one counts for it. */
  best: number;
  /** Mean of the latest solves. */
  usual: number;
  /** Mean of the first solves. Null while they are the latest as well. */
  first: number | null;
  /** The slowest time on the way, where no sticker has its colour yet. */
  from: number;
  /** Stickers that have their colour already. */
  stickers: number;
  /** The time that brings the next sticker. Null if all are there. */
  next: number | null;
  isReached: boolean;
}

/** @param times of all finished solves, oldest first */
export function standingOf(times: number[], goal: number): Standing | null {
  if (times.length === 0) return null;
  const best = Math.min(...times);
  const first = times.length >= 2 * RECENT ? meanValue(times.slice(0, RECENT)) : null;
  // Twice the goal is far away for anybody. Who started even slower gets a longer way.
  const from = Math.max(2 * goal, first ?? 0);
  const step = (from - goal) / STICKERS;
  const isReached = best <= goal;
  const stickers = isReached ? STICKERS : Math.max(0, Math.min(STICKERS - 1, Math.floor((from - best) / step)));
  return {
    best,
    usual: meanValue(times.slice(-RECENT)),
    first,
    from,
    stickers,
    next: isReached ? null : Math.max(goal, from - (stickers + 1) * step),
    isReached,
  };
}

/** Round times on the way to the goal, slowest first and with the goal at the end. */
export function milestones(goal: number, from: number): number[] {
  const step = goal >= 40_000 ? 10_000 : goal >= 20_000 ? 5000 : goal >= 10_000 ? 2000 : 1000;
  const list: number[] = [];
  for (let time = goal; time < from; time += step) list.unshift(time);
  return list;
}

/** The milestone that the last solve was the first to beat, or null. */
export function newMilestone(times: number[], goal: number): number | null {
  const last = times.at(-1);
  if (last === undefined || times.length < 2) return null;
  const before = Math.min(...times.slice(0, -1));
  return milestones(goal, Math.max(2 * goal, before)).findLast((time) => last < time && before >= time) ?? null;
}

/** How a good solve splits its time, as a rule of thumb: about 60% for cross and first two layers, 40% for the last. */
export const TARGET_SHARES: Record<StageId, number> = { cross: 0.13, layers: 0.47, last: 0.4 };

export interface PlanItem {
  advice: Advice;
  /** About so many milliseconds per solve are in it. */
  saves: number;
  /** Index of the solve that the advice was taken from. */
  from: number;
}

/** What brings the most over several solves, not only in the last one. */
export function planFor(solves: SolveFacts[], knowledge: Knowledge): PlanItem[] {
  const items = new Map<string, PlanItem>();
  solves.forEach((facts, from) => {
    for (const advice of adviceFor(facts, knowledge)) {
      // Every case has seconds of its own, and only in the solves in which it came up.
      const key = advice.exercise.kind === 'cases' ? advice.exercise.ids.join() : advice.topic;
      const saves = (items.get(key)?.saves ?? 0) + advice.saves / solves.length;
      items.set(key, { advice, saves, from });
    }
  });
  const all = [...items.values()].sort((a, b) => b.saves - a.saves);
  const worth = solves.length ? noticeable(meanValue(solves.map(({ time }) => time))) : 0;
  const cases = all.filter(({ advice }) => advice.topic === 'case');
  return [...all.filter((item) => !cases.includes(item)), ...together(cases)].filter(({ saves }) => saves >= worth).sort((a, b) => b.saves - a.saves);
}

/** More cases at once are too many for one training. */
const MOST_CASES = 6;

/** One exercise for all slow cases, because each of them comes up only now and then. Its seconds are those of the cases in it. */
function together(cases: PlanItem[]): PlanItem[] {
  if (cases.length < 2) return cases;
  const chosen = cases.slice(0, MOST_CASES);
  const ids = chosen.flatMap(({ advice: { exercise } }) => (exercise.kind === 'cases' ? exercise.ids : []));
  const names = new Intl.ListFormat('en-GB').format(ids.map((id) => caseById(id)!.label));
  return [
    {
      advice: {
        topic: 'case',
        title: 'Practise your slowest cases',
        text: `${names} took you longer than they have to. Each of them comes up only now and then, so train them together.`,
        saves: chosen[0].advice.saves,
        exercise: { kind: 'cases', ids },
      },
      saves: chosen.reduce((sum, { saves }) => sum + saves, 0),
      from: chosen[0].from,
    },
  ];
}

/** Fewer solves say nothing about how somebody learns. */
const FORECAST_FROM = 20;
/** Nobody can look further ahead than this many times what is behind. */
const FURTHEST = 10;
/** One in ten solves is faster than usual by more than so many standard deviations. */
const GOOD_SOLVE = 1.28;

/**
 * About how many more solves it takes until a good one reaches the goal, if things go on like this. Practice makes
 * everybody faster by the same share with every doubling, which is a straight line between the logarithms. Null if
 * there is no such line yet.
 */
export function solvesToGo(times: number[], goal: number): number | null {
  const count = times.length;
  if (count < FORECAST_FROM) return null;
  const xs = times.map((_, i) => Math.log(i + 1));
  const ys = times.map((time) => Math.log(time));
  const [mx, my] = [meanValue(xs), meanValue(ys)];
  const slope = xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i] - my), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0);
  if (slope > -0.03) return null;
  const spread = Math.sqrt(meanValue(xs.map((x, i) => (ys[i] - my - slope * (x - mx)) ** 2)));
  const more = Math.exp(mx + (Math.log(goal) + GOOD_SOLVE * spread - my) / slope) - count;
  if (more <= 0 || more > FURTHEST * count) return null;
  const digits = 10 ** Math.max(0, Math.floor(Math.log10(more)));
  return Math.max(5, Math.round((more / digits) * 2) * (digits / 2));
}
