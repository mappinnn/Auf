import type { Band, Bar, Spot } from '../band';
import { SIXTEENTHS } from '../notation';
import type { LineNote } from '../sounds/basics';

/** Sixteenths that a turn may sound. Quick turns stay apart from each other, so that each one can be heard. */
export const roomFor = ({ free }: Spot, { hop }: Bar): number => (free <= hop / 2 ? free * 0.62 : Math.min(free * 0.88, hop * 1.5, 8));

/** How loud a turn is. The quiet part is really quiet. */
export const calmIn = ({ part }: Bar, volume = 0.72): number => (part === 'quiet' ? volume : 1);

/** Plays a pattern of 16 letters: x is loud, o is soft. */
export const steps = (pattern: string, play: (step: number, volume: number) => void): void => [...pattern].forEach((letter, step) => letter !== '.' && play(step, letter === 'x' ? 1 : 0.55));

/** Where a bar belongs in eight bars of chords. Every loud part begins with the first of them. */
export const rowOf = (bar: number): number => (bar < 20 ? bar - 4 : bar) % 8;

/** The snare belongs on the second and the fourth beat. In a slow solve, a turn falls on the third one, and a snare there would halve the speed. */
export const isBackbeat = (step: number): boolean => Math.abs((step % 8) - 4) < 0.6;
/** One note of a line. */
export const one = (key: number, long: number): LineNote[] => [{ at: 0, long, key, volume: 1, isTied: false }];
/** The tones of a trigger: up the chord, and the last one on top. */
export const climb = (keys: number[], trigger: number, isLast: boolean): number => [keys[0], keys[1], keys[2], keys[0] + 12][isLast ? 3 : trigger] + 12;

/** Chords and the bass sound until the next turn, or until the chord changes. Quick turns stay apart. */
export const ringOf = ({ free, step }: Spot, { hop }: Bar, chords = 1): number => {
  const until = SIXTEENTHS / chords;
  return free <= hop / 2 ? free * 0.82 : Math.min(free * 0.98, until - (step % until));
};
/** After so many sixteenths, the tune in the back is there again. */
const HANDOVER = 2.1;
/** Sixteenths that a turn plays the tune itself: only the beginning of its note, because the tune in the back takes over then. Between quick turns, it stays silent. */
export function restOf({ sheet, song }: Band, bar: number, { step, free }: Spot, most = free > 2.9 ? HANDOVER : 12): number {
  const now = bar * SIXTEENTHS + step;
  let [far, rest] = [Infinity, most];
  for (const note of sheet.sung) {
    if (!song.channels[note.channel].isTune) continue;
    const start = note.bar * SIXTEENTHS + note.step;
    const end = start + note.long;
    const own = start > now + 0.01 ? (start - now <= 1.01 ? start - now : Infinity) : now - start <= 1.01 ? now - start : end > now + 0.5 ? 2 + now - start : Infinity;
    if (own < far) [far, rest] = [own, end - now];
  }
  return Math.max(1.4, Math.min(rest, free * 0.95, most));
}
/** Whether a new note of the tune comes with a turn. Otherwise, it only holds one. */
export const isSung = ({ sheet, song }: Band, bar: number, step: number): boolean => sheet.sung.some((note) => song.channels[note.channel].isTune && note.bar === bar && Math.abs(note.step - step) <= 1.01);
