import { OPPOSITE } from '../cube/geometry';
import type { Breakdown, StepId } from './breakdown';
import type { RecordedTurn } from './recording';

/** From here on, the hands stand still because the head is looking for something. In faster solves, less is enough. */
const PAUSE = 1000;
/** Turning a few sides takes the fastest hands about as long. */
const SHORTEST_PAUSE = 300;
/** Solves of this time or more count as slow. */
const SLOW = 30_000;

/**
 * So many milliseconds of a solve are worth a word: a second in a slow solve, and the same share of a faster one. In
 * whole tenths, because people read it.
 *
 * @param time of the whole solve
 */
export const noticeable = (time: number): number => Math.max(SHORTEST_PAUSE, Math.min(PAUSE, Math.round((time / SLOW) * 10) * (PAUSE / 10)));

export interface Pause {
  /** Milliseconds since the first turn. */
  start: number;
  time: number;
  /** Number of quarter turns before it. */
  index: number;
  step: StepId;
  /** The part of the step that was about to come or under way. */
  part: string | null;
  /** The part had not really begun yet, apart from turns of the top: this was the time to look for it. */
  isBefore: boolean;
}

/** Every time the hands stood still, in order. The clock starts with the first turn, so nothing before it counts. */
export function pausesOf(turns: RecordedTurn[], { steps, cross }: Pick<Breakdown, 'steps' | 'cross'>): Pause[] {
  const pauses: Pause[] = [];
  const atLeast = noticeable(turns.at(-1)?.time ?? 0);
  for (let index = 1; index < turns.length; index++) {
    const start = turns[index - 1].time;
    const time = turns[index].time - start;
    if (time < atLeast) continue;
    const step = steps.find(({ to }) => index < to)!;
    const part = step.parts.find(({ to }) => index < to) ?? null;
    const isBefore = step.id !== 'cross' && turns.slice((part ?? step).from, index).every(({ turn }) => turn.face === OPPOSITE[cross]);
    pauses.push({ start, time, index, step: step.id, part: part?.label ?? null, isBefore });
  }
  return pauses;
}

export const totalOf = (pauses: Pause[]): number => pauses.reduce((sum, { time }) => sum + time, 0);

/** How long the hands stood still within a step or a part of it. */
export const stillIn = (pauses: Pause[], { from, to }: { from: number; to: number }): number =>
  totalOf(pauses.filter(({ index }) => index >= from && index < to));
