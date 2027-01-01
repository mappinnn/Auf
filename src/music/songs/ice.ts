import { range } from '../notation';
import type { TideSong } from '../song';
import { layer } from '../sounds/basics';
import { chime } from '../sounds/bells';
import { bigSnare, crispHat, hardKick } from '../sounds/drums';
import { crack, pew } from '../sounds/ice';
import { glass, reese, saws, sub, wind } from '../sounds/synths';
import { calmIn, roomFor, rowOf, steps } from './turns';

const TUNE = 'F#5/4 E5/4 D5/6 E5/2 | F#5/4 B4/4 B5/6 F#5/2 | G5/4 F#5/4 D5/6 E5/2 | E5/4 C#5/4 A5/6 E5/2 | F#5/4 E5/4 D5/6 E5/2 | F#5/4 A5/4 D6/6 A5/2 | B5/4 G5/4 E5/6 G5/2 | F#5/4 C#5/4 A#4/6 C#5/2';
const BREAK = 'B5/4 D6/4 G5/6 B5/2 | C#6/4 E6/4 A5/6 C#6/2 | D6/4 F#6/4 B5/6 D6/2 | C#6/4 A#5/4 F#5/6 A#5/2 | B5/4 D6/4 G5/6 B5/2 | C#6/4 E6/4 A5/6 C#6/2 | F#6/4 D6/4 B5/6 D6/2 | C#6/4 E6/4 A#5/6 F#5/2';
const STILL = 'B4/8 C5/8 | B4/8 C5/8 | D5/8 C#5/8 | F#5/8 F5/8';

const [Bm, G, A, D, Em, F] = [[47, 54, 62], [43, 55, 59], [45, 52, 61], [50, 57, 66], [40, 55, 59], [42, 58, 61]];
const CHORDS = [Bm, Bm, G, A, Bm, D, Em, F];
const DEEP = [G, A, Bm, F, G, A, Bm, F];

/** Halfway across the lake, the ice begins to sing. */
export const ice: TideSong = {
  id: 'ice',
  name: 'Thin Ice',
  bpm: 164,
  seed: 403,
  gain: -16.7,
  drive: 0.4,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 24], last: [24, 32], end: [32, 35] },
  channels: {
    crack: { gain: 6.5, rooms: { canyon: 0.3 } },
    pew: { gain: 2, rooms: { canyon: 0.45, hall: 0.2 } },
    glass: { gain: 4.5, isTune: true, rooms: { hall: 0.35 }, echo: { sixteenths: 6, back: 0.4, gain: 0.25 } },
    saws: { gain: 7.5, isTune: true, rooms: { hall: 0.25 } },
    snow: { gain: -6, rooms: { plate: 0.4 } },
    sub: { gain: 3 },
    reese: { gain: -0.5 },
    kick: { gain: 1.5 },
    snare: { gain: 0.5, rooms: { hall: 0.3 } },
    hat: { gain: 7, pan: -0.15 },
    wind: { gain: 9 },
  },
  write(s) {
    const tune = (from: number, text: string, up = 0) => s.notes('glass', from, text, ([key], long, { volume }) => glass(key, long, { volume, ratio: 3, depth: 1.6, decay: 4 }), { up });
    /** Somewhere far out, the whole lake moves. */
    const groan = (bar: number, step: number, pan: number, volume = 1) => s.put('pew', bar, step, () => pew(1.3, { top: 2600, low: 62, bend: 0.12 }), { pan, volume: volume * 0.4 });

    // The first steps
    s.sweep('wind', 0, 0, 64, (long, share) => wind(long, share));
    groan(0, 0, -0.6);
    groan(2, 0, 0.6);
    for (const [bar, step] of [[0, 8], [1, 0], [1, 8], [2, 8], [3, 0], [3, 8]]) s.put('crack', bar, step, () => crack(0.5), { volume: 0.6, pan: step ? 0.3 : -0.3 });
    tune(0, 'B4/16 | F#5/16 | B4/8 D5/8 | F#5/8 E5/4 C#5/4');

    tune(4, TUNE);
    for (const [bar, step, pan] of [[5, 12, 0.7], [7, 14, -0.7], [9, 12, -0.5], [11, 8, 0.6]]) groan(bar, step, pan, 0.7);
    s.sweep('wind', 4, 0, 128, (long, share) => wind(long, share), { volume: 0.6 });

    // It breaks
    tune(12, BREAK);
    // Don't move
    s.sweep('wind', 20, 0, 64, (long, share) => wind(long, share));
    tune(20, STILL);
    for (const [bar, step, pan] of [[20, 4, -0.8], [21, 12, 0.8], [22, 6, -0.4], [23, 4, 0.4]]) groan(bar, step, pan);
    // Run
    tune(24, BREAK, 3);

    // The shore
    tune(32, 'B5/4 D#6/4 F#6/8 | B6/16 | r/16');
    s.put('saws', 32, 0, (long) => saws([59, 66, 71, 75], long(20), { bright: 4200, tail: 1.2 }));
    s.put('sub', 32, 0, (long) => sub(35, long(24)));
    s.put('crack', 32, 0, () => crack(1.6));
    s.put('kick', 32, 0, () => hardKick({ long: 0.4, drive: 3 }));
    groan(33, 0, -0.6);
    groan(33, 12, 0.7, 0.7);
    s.sweep('wind', 32, 0, 48, (long, share) => wind(long, share));
  },
  scale: [11, 1, 2, 4, 6, 7, 9],
  leap: 2,
  open: 1.4,
  /** Every turn is a step, and the ice cracks below it. A trigger is a crack that runs across the whole lake. */
  arrange(band) {
    const cracks = band.takes('crack', 5, () => crack(0.8));
    const kicks = band.takes('kick', 1, () => hardKick({ long: 0.26, drive: 3.4 }));
    const snares = band.takes('snare', 2, () => bigSnare({ tune: 165, long: 0.3 }));
    const hats = band.takes('hat', 4, () => crispHat({ long: 0.028 }));
    const isDeep = (part: string) => part === 'drop' || part === 'last';
    const chordAt = (bar: number, part: string) => (part === 'quiet' ? [47, 54, 60] : (isDeep(part) ? DEEP : CHORDS)[rowOf(bar)].map((key) => key + (part === 'last' ? 3 : 0)));
    return {
      back({ bar, part }) {
        band.keep('glass', part === 'quiet' ? 0.38 : 0.32);
        band.keep(['wind', 'pew'], 1);
        if (part === 'quiet') return;
        const chord = chordAt(bar, part);
        // Snow crystals: sixteenths that never stop, high up and very soft.
        range(0, 16).forEach((step) => {
          const key = chord[[0, 1, 2, 1, 2, 0, 1, 2][step % 8]] + (step % 8 > 4 ? 36 : 24) + (chord[0] < 45 ? 12 : 0);
          band.put('snow', step, `snow ${key}`, () => glass(key, 0.06, { ratio: 2, depth: 1, decay: 16 }), { volume: step % 4 ? 0.7 : 1, pan: ((step * 5) % 16) / 8 - 1 });
        });
        if (!isDeep(part)) return;
        band.note('reese', 0, 15.5, `ice ${chord[0]}`, (seconds) => reese(chord[0] - 12, seconds, { from: 180, to: 700 }), { volume: 0.5 });
        steps('x.o.x.o.x.o.x.oo', (step, volume) => hats('hat', step, { volume }));
      },
      turn(spot, bar) {
        const { step, role, trigger, isLast, isFirst, key, face } = spot;
        const { part } = bar;
        const long = roomFor(spot, bar);
        const calm = calmIn(bar);
        const chord = chordAt(bar.bar, part);
        const pan = trigger === null ? { R: 0.45, L: -0.45, U: 0.12, F: -0.12, D: -0.25, B: 0.25 }[face] : [-0.75, 0, 0.75, -0.3][trigger];
        if (trigger === null) {
          cracks('crack', step, { pan, volume: calm });
          band.note('glass', step, Math.min(long, 7), `turn ${key}`, (seconds) => layer(glass(key, seconds, { ratio: 3, depth: 2.4, decay: 3 }), chime(key + 12, seconds, { wrong: 0.12 }), 0.45), { volume: calm });
        } else {
          const tone = [chord[2] + 24, chord[1] + 24, chord[2] + 12, chord[1] + 12][trigger];
          cracks('crack', step, { pan, volume: calm });
          band.put('pew', step, `run ${trigger}`, () => pew(0.3, { top: 8200 - trigger * 1200, low: 260 - trigger * 50 }), { pan, volume: 0.9 });
          band.note('glass', step, isLast ? 7 : long, `run ${tone}`, (seconds) => layer(glass(tone, seconds, { ratio: 3, depth: 2.4, decay: 3 }), chime(tone + 12, seconds, { wrong: 0.12 }), 0.45), { volume: calm });
        }
        const root = chord[0] < 42 ? chord[0] : chord[0] - 12;
        if (!isDeep(part)) {
          band.note('sub', step, Math.min(long, 5), `step ${root}`, (seconds) => sub(root, seconds), { volume: calm * (role === 'back' ? 0.75 : 1) });
          if (isFirst && part === 'groove') band.put('pew', step, 'first', () => pew(0.8, { top: 5200, low: 90, bend: 0.06 }), { volume: 0.7 });
          return;
        }
        const top = trigger === null ? [chord[1] + 12, chord[2] + 12, key] : [chord[1] + 12, chord[2] + 12, chord[1] + 24];
        band.note('saws', step, trigger === null || isLast ? Math.min(long, 5) : long, `saws ${top}`, (seconds) => saws(top, seconds, { bright: 6200, dull: 1200, pluck: 5, tail: 0.1 }));
        band.note('reese', step, Math.min(long, 7), `low ${root}`, (seconds) => reese(root, seconds, { from: 900, to: 220, turns: 0.5, drive: 3.4 }));
        if (role === 'back' || isLast) snares('snare', step);
        else kicks('kick', step, { volume: trigger === null ? 1 : 0.85 });
      },
    };
  },
};
