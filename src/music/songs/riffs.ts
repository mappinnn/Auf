import { range } from '../notation';
import type { Sheet, Take } from '../sheet';
import { tick } from '../sounds/drums';
import { growl, sub } from '../sounds/synths';

/** What a talking bass says: on which sixteenth, for how long, how high above the root, which vowels, and how often. */
export type Riff = [step: number, long: number, up: number, word: string, times?: number][];

/** A bass that talks, with a clean low tone below it. */
export function talk(sheet: Sheet, bar: number, root: number, riff: Riff, { drive = 5, volume = 1 } = {}): void {
  for (const [step, long, up, word, times] of riff) {
    const key = root + up;
    sheet.put('bass', bar, step, (seconds) => growl(key, seconds(long), { word, times, drive }), { volume });
    sheet.put('sub', bar, step, (seconds) => sub(key > 40 ? key - 12 : key, seconds(long)), { volume });
  }
}

/** A clock that ticks and tocks. */
export function clock(sheet: Sheet, channel = 'tick') {
  const takes: Take[] = [sheet.pool(1, () => tick(false))(), sheet.pool(1, () => tick(true))()];
  return (bar: number, steps: number[], volume?: number) => steps.forEach((step, i) => sheet.put(channel, bar, step, takes[i % 2], { volume, isExact: true }));
}

/** Every so many sixteenths, up to the end of the bar or a bit less. */
export const every = (sixteenths: number, end = 16) => range(0, end / sixteenths).map((i) => i * sixteenths);
