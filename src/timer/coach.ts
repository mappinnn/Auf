import type { AlgCase } from '../algs/library';
import { STAGE_NAMES, STAGE_OF, STAGES, stageTimes, wayOf, type Breakdown, type StageId, type Step, type StepId } from './breakdown';
import { noticeable, totalOf, type Pause } from './pauses';
import { meanValue } from './progress';
import { formatTime } from './stats';

/** Looks at a single solve like somebody who sits next to you: what went well, and the one thing to change. */

export type Topic = 'steps' | 'cross' | 'flow' | 'last-layer' | 'case' | 'detour';

export type Exercise =
  | { kind: 'cross' }
  | { kind: 'cases'; ids: string[] }
  | { kind: 'set'; set: 'f2l' | 'oll2' | 'pll2' | 'oll' | 'pll' }
  | { kind: 'layers' }
  /** A whole solve step by step. Whoever has just begun sees every turn. */
  | { kind: 'guided'; isNew: boolean }
  /** Look at this moment of the solve again. */
  | { kind: 'replay'; index: number };

export interface Advice {
  topic: Topic;
  title: string;
  text: string;
  /** About so many milliseconds are in it. */
  saves: number;
  exercise: Exercise;
  /** What to train for it, if the exercise only looks back. */
  training?: Exercise;
}

/** Everything about a solve that the coach looks at. */
export interface SolveFacts {
  time: number;
  turns: number;
  breakdown: Breakdown;
  pauses: Pause[];
  /** Turns of the shortest way to the cross. */
  bestCross: number;
}

/** What the coach knows from training. */
export interface Knowledge {
  /** Usual time for a case in training, or null if it was never solved from memory. */
  timeOf(item: AlgCase): number | null;
  /** How many cases of the 2-look sets are solved from memory. */
  known: { oll2: number; pll2: number };
  /** How many there are. */
  all: { oll2: number; pll2: number };
}

/** "12.5s", or "3:05" from a minute on. */
const seconds = (ms: number) => (ms < 59_950 ? `${(ms / 1000).toFixed(1)}s` : formatTime(Math.round(ms / 1000) * 1000).slice(0, -3));
const plural = (number: number, noun: string) => `${number} ${number === 1 ? noun : `${noun}s`}`;

/** Finding the case and turning it, for somebody who has just learned the algorithms. Fast solvers need a part of it. */
const LOOK = 1500;
const FIRST_TIME = 5000;
/** Nobody has to turn a case faster than this without having trained it. */
const FAST_ENOUGH = 1500;
/** A last layer has so many cases on average with 2-look OLL and PLL. The others are solved by luck. */
const LOOKS = 3.6;
/** One or two turns more than the shortest way are fine. */
const SPARE_TURNS = 2;
/** Whoever needs longer has just begun. Every step shown on their own cube helps them more than algorithms with names. */
const FIRST_SOLVES = 120_000;
/** Whoever looks ahead still stands still now and then, but about half as long. */
const LESS_STANDING = 0.5;
/** A pair rarely takes more turns, even with a detour. */
const LONG_PAIR = 14;

const ahead: Partial<Record<StepId, string>> = {
  f2l: 'Turn more slowly, but without pausing: while one pair goes in, your eyes look for the next.',
  corners: 'Turn more slowly, but without pausing: while one corner goes in, your eyes look for the next.',
  middle: 'Turn more slowly, but without pausing: while one edge goes in, your eyes look for the next.',
  oll: 'Look at the top while the last pair goes in, and you will know your OLL sooner.',
  pll: 'Watch the sides while you turn the OLL, and you will know your PLL sooner.',
  last: 'The steps always come in the same order. Say the next one to yourself while you finish the one before.',
};

const NAMES: Partial<Record<StepId, string>> = {
  f2l: 'your pairs',
  corners: 'the corners of the first layer',
  middle: 'the middle layer',
  oll: 'the OLL',
  pll: 'the PLL',
  last: 'the last layer',
};

/** Everything that could have been faster, the most promising first. */
export function adviceFor({ time: total, breakdown, pauses, bestCross }: SolveFacts, { timeOf, known, all }: Knowledge): Advice[] {
  const list: Advice[] = [];
  const { steps, cases, hasLooks } = breakdown;
  /** Less isn't worth a word. */
  const worth = noticeable(total);
  const pace = worth / 1000;
  const step = (id: StepId) => steps.find((item) => item.id === id);
  const time = ({ start, end }: Pick<Step, 'start' | 'end'>) => end - start;
  const standing = (id: StepId) => totalOf(pauses.filter((pause) => pause.step === id));

  const last = step('last');
  if (last && !hasLooks && total > FIRST_SOLVES) {
    return [
      {
        topic: 'steps',
        title: 'Solve it step by step',
        text: 'Guided solve shows you every step on your own cube, without a clock.',
        saves: total / 3,
        exercise: { kind: 'guided', isNew: true },
      },
    ];
  }

  const pairs = step('f2l')?.parts ?? [];
  // The first pair needed no turns of its own, so it came with the cross. Then the cross was meant to be longer.
  const hasMore = pairs[0]?.turns === 0;
  const cross = steps[0];
  const standsInCross = standing('cross');
  const isLong = cross.turns > bestCross + SPARE_TURNS && !hasMore;
  if (isLong || standsInCross > 2 * worth) {
    const detour = isLong ? time(cross) * (1 - (bestCross + 1) / cross.turns) : 0;
    list.push({
      topic: 'cross',
      title: isLong ? 'Find a shorter cross' : 'Plan your cross before the first turn',
      text: isLong
        ? `Your cross took ${plural(cross.turns, 'turn')} in ${seconds(time(cross))}, and ${bestCross} would have been enough. Find all four edges before you start.`
        : `You paused for ${seconds(standsInCross)} during the cross. Find all four edges before you start, then turn without pausing.`,
      saves: Math.max(detour, standsInCross * 0.7),
      exercise: { kind: 'cross' },
    });
  }

  if (last && !hasLooks) {
    const training = ['oll2', 'pll2'] as const;
    const next = training.find((set) => known[set] < all[set]);
    const expected = LOOKS * (LOOK + FIRST_TIME);
    list.push({
      topic: 'last-layer',
      title: 'Finish with OLL and PLL',
      text:
        `Your last layer took ${seconds(time(last))} and ${plural(last.turns, 'turn')}. With 2-look OLL and PLL it is four short algorithms at most. ` +
        (next === undefined
          ? 'You know all of them, so use them in your next solve.'
          : next === 'pll2'
            ? `You know all ${all.oll2} OLL cases already. ${all.pll2 - known.pll2 === 1 ? 'Next is the one PLL case' : `Next are the ${all.pll2 - known.pll2} PLL cases`} you don't know yet.`
            : known.oll2 === 0
              ? 'Start with the OLL cases.'
              : `You know ${known.oll2} of ${all.oll2} OLL cases already.`),
      saves: time(last) - expected,
      exercise: next ? { kind: 'set', set: next } : { kind: 'layers' },
    });
  }

  // Where the hands stood still the longest. Of the cross, the advice above has told already.
  const restless = steps
    .filter(({ id }) => id !== 'cross')
    .map((item) => ({ item, stood: standing(item.id) }))
    .reduce((a, b) => (b.stood > a.stood ? b : a));
  if (restless.stood > 0) {
    const { item, stood } = restless;
    const longest = pauses.filter((pause) => pause.step === item.id).reduce((a, b) => (b.time > a.time ? b : a));
    list.push({
      topic: 'flow',
      title: item.id === 'last' || item.id === 'oll' || item.id === 'pll' ? 'Know what comes next' : 'Look for the next one while you turn',
      text: `During ${NAMES[item.id]}, you paused for ${seconds(stood)} of ${seconds(time(item))}. ${ahead[item.id]}`,
      saves: stood * LESS_STANDING,
      exercise: { kind: 'replay', index: longest.index },
      // Before the last layer, it names what comes next and has no clock. After that, the stop is between two algorithms.
      training: STAGE_OF[item.id] === 'last' && hasLooks ? { kind: 'layers' } : { kind: 'guided', isNew: false },
    });
  }

  if (hasLooks) {
    const slowest = cases
      .map((look) => ({ look, late: time(look) - LOOK * pace - Math.max(FAST_ENOUGH, FIRST_TIME * 0.7 * pace) }))
      .reduce<{ look: (typeof cases)[0]; late: number } | null>((a, b) => (!a || b.late > a.late ? b : a), null);
    if (slowest && slowest.late > 0) {
      const { algCase } = slowest.look;
      const usual = timeOf(algCase);
      list.push({
        topic: 'case',
        title: `Train ${algCase.label}`,
        text:
          `It took you ${seconds(time(slowest.look))}` +
          (usual === null ? ', and you have never solved it from memory in training.' : `. In training you turn it in ${seconds(usual)}.`),
        saves: slowest.late,
        exercise: { kind: 'cases', ids: [algCase.id] },
      });
    }
  }

  // Two pairs that are finished by the same turn share the turns.
  const shares: { pair: (typeof pairs)[0]; count: number }[] = [];
  for (const pair of pairs) {
    if (pair.turns > 0) shares.push({ pair, count: 1 });
    else if (shares.length) shares.at(-1)!.count++;
  }
  const alone = shares.filter(({ count }) => count === 1).map(({ pair }) => pair);
  const long = alone.reduce<(typeof pairs)[0] | null>((a, b) => (!a || b.turns > a.turns ? b : a), null);
  if (long && long.turns > LONG_PAIR) {
    list.push({
      topic: 'detour',
      title: 'Keep your pairs short',
      text: `${long.label} took ${plural(long.turns, 'turn')}. Most pairs need 7 to 9. Watch it again and look for the moment when the two pieces came apart.`,
      saves: time(long) * (1 - 9 / long.turns),
      exercise: { kind: 'replay', index: long.from },
      training: { kind: 'set', set: 'f2l' },
    });
  }
  return list.filter(({ saves }) => saves >= worth).sort((a, b) => b.saves - a.saves);
}

/** Something else is still worth hearing if it brings at least this share of the first. */
const ALMOST = 0.35;

/**
 * The one thing to tell after a solve. The same words after every solve would soon go unheard, so the second advice
 * takes turns with the first as long as the first stays the same.
 *
 * @param earlier the first advice of the solves before, latest last
 */
export function pickAdvice(list: Advice[], earlier: (Topic | null)[]): Advice | null {
  const [first, second] = list;
  if (!first) return null;
  let repeated = 0;
  while (repeated < earlier.length && earlier[earlier.length - 1 - repeated] === first.topic) repeated++;
  return repeated % 2 === 1 && second && second.saves >= first.saves * ALMOST ? second : first;
}

/** Fewer solves than this make every step the best one so far. */
const COMPARE_FROM = 3;

/**
 * What went well, compared with the solves before. Null if nothing stands out.
 *
 * @param last how many solves the earlier ones were taken from, or null if these are all there are
 */
export function praiseFor(now: SolveFacts, earlier: SolveFacts[], last: number | null = null): string | null {
  const same = earlier.filter(({ breakdown }) => wayOf(breakdown) === wayOf(now.breakdown));
  if (same.length < COMPARE_FROM) return null;
  const range = last === null ? 'so far' : `of the last ${last} solves`;
  const found: { gain: number; text: string }[] = [];
  now.breakdown.steps.forEach((step, i) => {
    if (step.skipped) return;
    const before = same.map(({ breakdown }) => breakdown.steps[i]).filter(({ skipped }) => !skipped).map(({ start, end }) => end - start);
    const time = step.end - step.start;
    const best = Math.min(...before);
    if (before.length && time < best) found.push({ gain: (best - time) / best, text: `Your fastest ${WORDS[step.id]} ${range}: ${seconds(time)}.` });
  });
  // In a faster solve, shorter stops count as well. Two solves can only be compared by the stops that count in both.
  const share = ({ pauses, time }: SolveFacts, atLeast = 0) => totalOf(pauses.filter((pause) => pause.time >= atLeast)) / time;
  const calmer = Math.min(
    ...earlier.map((other) => {
      const atLeast = noticeable(Math.max(now.time, other.time));
      return share(other, atLeast) - share(now, atLeast);
    }),
  );
  if (calmer > 0) found.push({ gain: calmer, text: `${last === null ? 'You have never paused so little' : `You paused less than in the last ${last} solves`}: ${Math.round(share(now) * 100)}% of the time.` });
  const fewest = Math.min(...earlier.map(({ turns }) => turns));
  if (now.turns < fewest) found.push({ gain: (fewest - now.turns) / fewest, text: `Your fewest turns ${range}: ${now.turns}.` });
  return found.length ? found.reduce((a, b) => (b.gain > a.gain ? b : a)).text : null;
}

const LATEST = 12;
/** So many times as long as usual, and nobody would call a solve smooth. */
const MUCH_SLOWER = 1.15;

/** What to say if there is no advice and nothing to praise. */
export function remarkOn(now: SolveFacts, earlier: SolveFacts[]): string {
  const latest = earlier.slice(-LATEST);
  if (latest.length < COMPARE_FROM || now.time < meanValue(latest.map(({ time }) => time)) * MUCH_SLOWER) return 'Nothing stands out in this solve.';
  const times = stageTimes(now.breakdown);
  const usual = (stage: StageId) => meanValue(latest.map(({ breakdown }) => stageTimes(breakdown)[stage]));
  const lost = STAGES.reduce((a, b) => (times[b] - usual(b) > times[a] - usual(a) ? b : a));
  return `Slower than usual, most of it in the ${STAGE_NAMES[lost].toLowerCase()}: ${seconds(times[lost])} instead of ${seconds(usual(lost))}.`;
}

const WORDS: Record<StepId, string> = {
  cross: 'cross',
  f2l: 'F2L',
  corners: 'first layer corners',
  middle: 'middle layer',
  oll: 'OLL',
  pll: 'PLL',
  last: 'last layer',
};

/** The time without all the long pauses: how fast the hands are already. */
export const turningTime = ({ time, pauses }: Pick<SolveFacts, 'time' | 'pauses'>): number => time - totalOf(pauses);
