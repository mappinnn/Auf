import { SIXTEENTHS } from '../notation';
import type { Part } from '../score';
import type { TideSong } from '../song';

/** The form of the long songs. A solve has two choruses, a short one and then a long one, so the second half of the chorus belongs to the long one alone. */
export const FORM: TideSong['parts'] = {
  intro: [0, 4],
  /** Eight bars of verse, and four that lead up. The last one is always played. */
  groove: [4, 16],
  /** The chorus, and the chorus again with more of everything. */
  drop: [16, 32],
  /** Only a slow solve hears the first four of them. */
  quiet: [32, 40],
  last: [40, 48],
  end: [48, 51],
};
export const isHigh = (part: Part): boolean => part === 'drop' || part === 'last';
/** The verse is over, and the chorus isn't there yet. */
export const isRising = (bar: number): boolean => bar > 11 && bar < 16;
/** The chorus has all of its players. */
export const isGrown = (bar: number): boolean => (bar > 23 && bar < 32) || (bar > 39 && bar < 48);
/** The last bar before a chorus. */
export const isBrink = (bar: number): boolean => bar === 15 || bar === 39;
/** The fourth bar of the chorus is a hole: most players stop, so that the next bar hits harder. Every solve comes here. */
export const isHole = (bar: number): boolean => bar === 19 || bar === 27 || bar === 43;
/** The chorus stops for a moment, and then it comes again with everybody. */
export const isDip = (bar: number): boolean => bar === 23;
/** How far a part has come, from 0 to 1. */
export const grownIn = (bar: number, part: Part): number => (bar - FORM[part][0]) / (FORM[part][1] - FORM[part][0] - 1);
/** A roll into the last chorus: a bar of eighths, a bar of sixteenths, and a breath. */
export function rollUp(bar: number, hit: (step: number, volume: number) => void): void {
  if (bar === 38) for (let step = 0; step < 16; step += 2) hit(step, 0.1 + step / 110);
  if (bar === 39) for (let step = 0; step < 12; step++) hit(step, 0.24 + step / 46);
}

/** The tone of the bass, and the keys above it. */
export type Chord = [low: number, keys: number[]];
export const moved = ([low, keys]: Chord, up: number): Chord => [low + up, keys.map((key) => key + up)];
/** The chord of a step, if a bar has several. */
export const chordIn = (bar: Chord[], step: number): Chord => bar[Math.min(bar.length - 1, Math.floor((step / SIXTEENTHS) * bar.length + 0.001))];
/** A second voice: the next tone of the chord that lies at least a small third below. */
export function belowOf(key: number, chord: number[]): number {
  let tone = key - 3;
  while (!chord.some((one) => (one - tone) % 12 === 0)) tone--;
  return tone;
}

/** All chords of a song, by its parts. */
export type Chords = Record<'groove' | 'drop' | 'quiet' | 'last', Chord[][]>;
const partIn = (part: Part): keyof Chords => (part === 'intro' || part === 'end' ? 'groove' : part);
export const barIn = (chords: Chords, bar: number, part: Part): Chord[] => {
  const own = chords[partIn(part)];
  return own[(bar - FORM[part][0] + own.length) % own.length];
};
/** The bass knows where it has to be next, and comes from half a tone away. */
export const towards = (chords: Chords, bar: number, part: Part): number => {
  const [now, next] = [barIn(chords, bar, part).at(-1)![0], barIn(chords, bar + 1, part)[0][0]];
  if (now === next) return now + 7;
  return next > now ? next - 1 : next + 1;
};
