/**
 * Music as text: bars between |, and for each note its name, its length in sixteenths and what is special about it.
 * "A4/4 C5/2' r/2 D5+F5/8!" are a quarter note, a short note, a rest and two loud notes at once.
 */

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const SIXTEENTHS = 16;

export interface Written {
  /** The sixteenth of its bar on which it begins, and how many it lasts. */
  step: number;
  long: number;
  keys: number[];
  /** From 0 to 1. */
  volume: number;
  /** ' */
  isShort: boolean;
  /** ~ slides from the note before. */
  isTied: boolean;
}

/** "C4" is 60, the C in the middle of a piano. */
export function keyOf(name: string): number {
  const [, letter, signs, octave] = /^([A-G])([#b]*)(-?\d)$/.exec(name) ?? [];
  if (!letter) throw new Error(`There is no note ${name}`);
  const moved = [...signs].reduce((sum, sign) => sum + (sign === '#' ? 1 : -1), 0);
  return NAMES[letter] + moved + 12 * (Number(octave) + 1);
}

function readBar(text: string): Written[] {
  const notes: Written[] = [];
  let step = 0;
  for (const word of text.trim().split(/\s+/)) {
    const [, names, length, marks] = /^([^/]+)\/([\d.]+)(['!~-]*)$/.exec(word) ?? [];
    if (!names) throw new Error(`Nobody can read ${word}`);
    const long = Number(length);
    if (names !== 'r') {
      const volume = marks.includes('!') ? 1 : marks.includes('-') ? 0.5 : 0.78;
      notes.push({ step, long, keys: names.split('+').map(keyOf), volume, isShort: marks.includes("'"), isTied: marks.includes('~') });
    }
    step += long;
  }
  if (Math.abs(step - SIXTEENTHS) > 0.01) throw new Error(`A bar with ${step} sixteenths: ${text}`);
  return notes;
}

export const read = (text: string): Written[][] => text.split('|').map(readBar);
export const repeat = (text: string, times: number) => Array<string>(times).fill(text).join(' | ');
/** Some bars of a longer text. */
export const barsOf = (text: string, from: number, to?: number) => text.split('|').slice(from, to).join('|');
export const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
