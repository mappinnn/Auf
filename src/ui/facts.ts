import { computed } from '@preact/signals';
import { setById } from '../algs/library';
import { crossLength } from '../cross/table';
import { algsOf, attemptsByCase, breakdownOf, solvedWhole } from '../data/cases';
import { solves } from '../data/store';
import { analyse, type Analysis } from '../timer/analysis';
import type { Breakdown } from '../timer/breakdown';
import { adviceFor, pickAdvice, praiseFor, remarkOn, type Advice, type Knowledge, type SolveFacts, type Topic } from '../timer/coach';
import { pausesOf } from '../timer/pauses';
import { readRecording, type Recording } from '../timer/recording';
import type { Solve } from '../timer/stats';
import { isFromMemory, recentTime } from '../train/insights';

/** Whoever has solved a few times can read the turns, and knows how the timer starts. */
const LEARNED = 5;
/** Somebody with their first solves. Everything is said in words, and looking at the cube for long costs nothing. */
export const isNew = computed(() => solves.value.length < LEARNED);
/** Whether the letters of an algorithm need words, after so many tries with one. */
export const needsLetters = (tries: number): boolean => isNew.value || tries < LEARNED;

/** What the coach knows about your solves and your training. */

const known = new WeakMap<Recording, SolveFacts>();

/** Everything worth knowing about how a solve went. Null for solves without a complete recording. */
export function factsOf(solve: Solve): SolveFacts | null {
  const { recording } = solve;
  const breakdown = breakdownOf(solve);
  if (!recording || !breakdown) return null;
  let facts = known.get(recording);
  if (facts?.breakdown !== breakdown) {
    facts = {
      time: solve.time,
      turns: solve.turns,
      breakdown,
      pauses: pausesOf(readRecording(recording), breakdown),
      bestCross: crossLength(recording.start, breakdown.cross),
    };
    known.set(recording, facts);
  }
  return facts;
}

const analysed = new WeakMap<Breakdown, Analysis>();

/** What was longer than it had to be. Takes the computer a moment, so only for a solve that somebody looks at. */
export function analysisOf(solve: Solve): Analysis | null {
  const facts = factsOf(solve);
  if (!facts) return null;
  let analysis = analysed.get(facts.breakdown);
  if (!analysis) analysed.set(facts.breakdown, (analysis = analyse(solve.recording!, facts.breakdown, facts.pauses, algsOf)));
  return analysis;
}

/** Whether the last try of a case was from memory. Without any, a case of the full sets may be known from solves. */
export const isKnown = (caseId: string): boolean => {
  const last = attemptsByCase.value.get(caseId)?.at(-1);
  return last ? isFromMemory(last) : solvedWhole.value.has(caseId);
};

/** How many cases of a set are known. */
export const knownIn = (set: 'oll2' | 'pll2' | 'oll' | 'pll') => setById(set).cases.filter(({ id }) => isKnown(id)).length;

export const knowledge = computed<Knowledge>(() => {
  const byCase = attemptsByCase.value;
  return {
    timeOf: (item) => recentTime(byCase.get(item.id)),
    known: { oll2: knownIn('oll2'), pll2: knownIn('pll2') },
    all: { oll2: setById('oll2').cases.length, pll2: setById('pll2').cases.length },
  };
});

/** So many solves before one decide which words were heard already, and what counts as a new best. */
const LOOK_BACK = 60;
const HEARD = 6;

/** What to say after a solve: something that went well, and the one thing to change. The remark is for solves with neither. */
export function coachFor(solve: Solve): { advice: Advice | null; praise: string | null; remark: string } | null {
  const facts = factsOf(solve);
  if (!facts) return null;
  const all = solves.value;
  const at = all.findIndex(({ id }) => id === solve.id);
  const earlier = all.slice(Math.max(0, at - LOOK_BACK), Math.max(0, at)).flatMap((other) => factsOf(other) ?? []);
  const heard = earlier.slice(-HEARD).map((other): Topic | null => adviceFor(other, knowledge.value)[0]?.topic ?? null);
  return {
    advice: pickAdvice(adviceFor(facts, knowledge.value), heard),
    praise: praiseFor(facts, earlier, at > LOOK_BACK ? LOOK_BACK : null),
    remark: remarkOn(facts, earlier),
  };
}
