import { OPPOSITE } from '../cube/geometry';
import type { Breakdown, StepId } from './breakdown';
import type { RecordedTurn } from './recording';

/** From here on, the hands stand still because the head is looking for something. */
export const PAUSE = 1000;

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
export function pausesOf(turns: RecordedTurn[], { steps, cross }: Pick<Breakdown, 'steps' | 'cross'>, atLeast = PAUSE): Pause[] {
  const pauses: Pause[] = [];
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
