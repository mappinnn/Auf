import { FACES, type Face } from '../cube/geometry';
import { asMade, type Facelets, type Turn } from '../cube/model';
import { turnTimes, type TimedTurn } from './duration';
import { isMotion, type Motion } from './motion';

/** Every quarter turn of a solve or a trained case, compact enough to keep thousands of them. */
export interface Recording {
  start: Facelets;
  /** One letter per quarter turn: upper case for clockwise, lower case for counterclockwise. */
  turns: string;
  /** Milliseconds between each turn and the one before it. */
  gaps: number[];
  /** Only in solves, and only from cubes with a sensor. */
  motion?: Motion;
}

export interface RecordedTurn {
  turn: Turn;
  /** Milliseconds since the first turn. */
  time: number;
}

/** `times` counts from the first turn. */
export function createRecording(start: Facelets, turns: Turn[], times: number[]): Recording {
  let letters = '';
  const gaps: number[] = [];
  let last = 0;
  turns.forEach(({ face, amount }, i) => {
    const letter = amount === 3 ? face.toLowerCase() : face;
    const now = Math.round(times[i]);
    // Cubes report quarter turns only. Splitting half turns keeps the format complete anyway.
    letters += amount === 2 ? letter + letter : letter;
    gaps.push(now - last);
    if (amount === 2) gaps.push(0);
    last = now;
  });
  return { start, turns: letters, gaps };
}

/** The same with the times as they were measured. */
export const recordTurns = (start: Facelets, turns: Turn[], timed: TimedTurn[]): Recording => createRecording(start, turns, turnTimes(timed));

export function readRecording({ turns, gaps }: Recording): RecordedTurn[] {
  let time = 0;
  return [...turns].map((letter, i) => {
    time += gaps[i] ?? 0;
    const face = letter.toUpperCase() as Face;
    return { turn: { face, amount: letter === face ? 1 : 3 }, time };
  });
}

function isRecording(value: unknown): value is Recording {
  const { start, turns, gaps } = (value ?? {}) as Recording;
  return (
    typeof start === 'string' &&
    start.length === 54 &&
    [...start].every((letter) => FACES.includes(letter as Face)) &&
    typeof turns === 'string' &&
    /^[URFDLBurfdlb]+$/.test(turns) &&
    Array.isArray(gaps) &&
    gaps.length === turns.length &&
    gaps.every((gap) => Number.isFinite(gap) && gap >= 0)
  );
}

/** Returns a clean copy of data from a backup file, or null if it can't be used. */
export function cleanRecording(value: unknown): Recording | null {
  if (!isRecording(value)) return null;
  const { start, turns, gaps, motion } = value;
  return { start, turns, gaps, ...(isMotion(motion) ? { motion: { gaps: motion.gaps, rotations: motion.rotations } } : {}) };
}

/** Older versions of the app left out turns that were taken back. The recording knows all of them. */
export function recounted<T extends { turns: number; recording?: Recording }>(record: T): T {
  if (!isRecording(record.recording)) return record;
  return { ...record, turns: asMade(readRecording(record.recording).map(({ turn }) => turn)).length };
}
