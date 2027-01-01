import { computed } from '@preact/signals';
import { settings, solves } from '../data/store';
import type { SolveFacts } from '../timer/coach';
import { planFor, standingOf } from '../timer/goal';
import { finalTime, type Solve } from '../timer/stats';
import { factsOf, knowledge } from './facts';
import { axisTime } from './text';

/** How far the goal is, and what brings the user closer. */

/** "1:31" or "45s". Nobody thinks about their goal in hundredths. */
export const roundTime = (ms: number): string => axisTime(Math.round(ms / 1000) * 1000, 1000);
/** From this goal on, every tenth counts. */
const FAST_GOAL = 20_000;
export const countsTenths = (goal = settings.value.goal): boolean => goal <= FAST_GOAL;
/** What a piece of advice could save, in seconds. Little savings need a digit more. */
export const inSaves = (ms: number): string => (ms < 1000 || countsTenths() ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)));
/** A time that was measured, as exact as it matters for the goal: "45s", or "8.7s" for a fast one. */
export const measured = (ms: number): string => (countsTenths() ? axisTime(Math.round(ms / 100) * 100, 100) : roundTime(ms));
/** Seconds that are still missing. */
export const secondsLeft = (time: number, goal: number): number =>
  countsTenths(goal) ? Math.max(1, Math.round((time - goal) / 100)) / 10 : Math.max(1, Math.round(time / 1000) - goal / 1000);

export const finishedSolves = computed(() => solves.value.filter((solve) => Number.isFinite(finalTime(solve))));
export const finishedTimes = computed(() => finishedSolves.value.map(finalTime));
export const standing = computed(() => standingOf(finishedTimes.value, settings.value.goal));

/** So many solves with a recording tell where the time goes. */
const ANALYSED = 12;
/** Only the latest solves are searched for them. */
const SEARCHED = 60;
export const analysed = computed(() =>
  solves.value
    .slice(-SEARCHED)
    .flatMap((solve): { solve: Solve; facts: SolveFacts }[] => {
      const facts = factsOf(solve);
      return facts ? [{ solve, facts }] : [];
    })
    .slice(-ANALYSED),
);

/** What to do next, the most useful first. */
export const plan = computed(() => planFor(analysed.value.map(({ facts }) => facts), knowledge.value));
