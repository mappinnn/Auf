import { barsOf, range, repeat } from '../notation';
import type { RaceSong } from '../song';
import { layer } from '../sounds/basics';
import { pulse } from '../sounds/chip';
import { crackSnare, crash, crispHat, hardKick, kick } from '../sounds/drums';
import { choir } from '../sounds/players';
import { piano } from '../sounds/plucked';
import { blast, breath, glass, reese, riser, saws } from '../sounds/synths';
import { clock, every, talk, type Riff } from './riffs';

const TUNE = 'F#5/6 G5/2 F#5/4 D5/4 | C#5/6 D5/2 B4/8 | F#5/6 G5/2 A5/4 F#5/4 | E5/4 D5/4 C#5/4 F#4/4';
const RACE_TUNE = `${repeat(TUNE, 2)} | F#5/2 G5/2 F#5/2 D5/2 F#5/2 G5/2 F#5/2 D5/2 | F#5/2 G5/2 A5/2 F#5/2 A5/2 B5/2 C#6/2 A#5/2`;
const CHORDS = 'B3+D4+F#4/16 | G3+B3+D4/16 | B3+D4+F#4/16 | E3+G3+B3/8 F#3+A#3+C#4/8';
const ROOTS = [35, 31, 35, 40];
const PANT: Riff = [[2, 1.6, 0, 'oa'], [6, 1.6, 0, 'ae'], [10, 1.6, 12, 'ei'], [14, 1.6, 0, 'oa']];
const GASP: Riff = [[2, 1.6, 0, 'oa'], [4, 1.6, 0, 'ua'], [6, 1.6, 0, 'ae'], [10, 1.6, 12, 'ei'], [14, 1.6, 7, 'oa']];
/** The B of the monitor. */
const BEEP = 78;
const END = 30;

/** A heart, a monitor that beeps along, and less and less air. When the time is up, the line goes flat. */
export const heartrate: RaceSong = {
  id: 'heartrate',
  name: 'Heart Rate',
  course: { bars: [[0, 74], [END, 184]], isEven: true },
  seed: 181,
  gain: -19,
  drive: 1.6,
  loose: 0.001,
  loop: [20, 24],
  end: END,
  channels: {
    heart: { gain: 6, rooms: { hall: 0.06 } },
    monitor: { gain: 2, pan: 0.3, rooms: { plate: 0.2 } },
    flat: { gain: -1, isAbove: true },
    breath: { gain: 2.5, rooms: { plate: 0.1 } },
    pulse: { gain: -4, duck: { under: 'heart', depth: 0.6, seconds: 0.16 }, cut: [[0, 260], [4, 700], [16, 5200], [17, 500], [20, 7000]] },
    glass: { gain: 5.5, isTune: true, echo: { sixteenths: 3, back: 0.42, gain: 0.28 }, rooms: { hall: 0.3 } },
    lead: { gain: 7.5, isTune: true, echo: { sixteenths: 3, back: 0.3, gain: 0.18 }, rooms: { plate: 0.2 }, duck: { under: 'kick', depth: 0.35, seconds: 0.12 } },
    choir: { gain: 0.5, rooms: { hall: 0.4 } },
    kick: { gain: 2.5 },
    snare: { gain: 6, rooms: { plate: 0.14 } },
    hat: { gain: 9, pan: -0.2 },
    tick: { gain: 14, pan: -0.4, rooms: { plate: 0.15 } },
    bass: { gain: 7.5, duck: { under: 'kick', depth: 0.65, seconds: 0.16 } },
    sub: { gain: 0.5, duck: { under: 'kick', depth: 0.8, seconds: 0.16 } },
    boom: { gain: 3, rooms: { hall: 0.25 } },
    rise: { gain: 0.5 },
    crash: { gain: 2 },
  },
  write(s) {
    const [first, second] = [s.pool(2, () => kick({ deep: 44, long: 0.26, click: 0.05 })), s.pool(2, () => kick({ deep: 52, long: 0.17, click: 0.05 }))];
    const [kicks, snares, hats] = [s.pool(1, () => hardKick({ deep: 47, long: 0.19 })), s.pool(3, () => crackSnare({ tune: 180, long: 0.17 })), s.pool(6, () => crispHat({ long: 0.026 }))];
    const ticks = clock(s);
    const beeps = s.pool(1, () => pulse(BEEP, 0.07, { width: 0.5 }));
    const beep = (bar: number, sixteenths: number, volume = 0.8) => every(sixteenths).forEach((step) => s.put('monitor', bar, step, beeps(), { volume }));
    const heart = (bar: number, sixteenths: number) => {
      for (const step of every(sixteenths)) {
        s.put('heart', bar, step, first());
        s.put('heart', bar, step + Math.min(sixteenths * 0.3, 1.6), second(), { volume: 0.6 });
      }
      beep(bar, sixteenths);
    };
    const tune = (from: number, text: string, { up = 0, volume = 1 } = {}) =>
      s.notes('glass', from, text, ([key], long, note) => layer(glass(key, Math.min(long, 0.6), { volume: 1, ratio: 3.01, depth: 1.8, decay: 3.2 }), piano(key - 12, Math.min(long, 0.5)), 0.6, note.volume), { up, volume });
    const lead = (from: number, text: string) =>
      s.notes('lead', from, text, ([key], long, { volume }) => layer(saws([key, key - 12], long * 0.85, { bright: 6800, dull: 2200, pluck: 3, detune: 0.2 }), glass(key, 0.3), 0.4, volume));
    const people = (from: number, text: string, vowel: 'oo' | 'oh' | 'ah') => s.notes('choir', from, text, (keys, long, { volume }) => choir(keys, long, { volume, vowel, players: 3 }));
    const throb = (from: number, to: number) => {
      for (const bar of range(from, to)) for (const step of every(2)) s.put('pulse', bar, step, (long) => reese(ROOTS[bar % 4] + 12, long(1.2), { from: 700, to: 2600, turns: 0.5 }), { volume: step % 4 ? 0.7 : 1 });
    };
    const boom = (bar: number, long: number, volume?: number) => s.put('boom', bar, 0, () => blast(35, long), { volume });

    // Resting
    for (const bar of range(0, 4)) heart(bar, bar < 2 ? 8 : 4);
    boom(0, 3);
    s.put('breath', 0, 8, () => breath(1));
    s.put('breath', 1, 8, () => breath(1.1, true));
    tune(1, barsOf(TUNE, 0, 2), { volume: 0.8 });
    throb(2, 16);

    // Awake
    for (const bar of range(4, 12)) heart(bar, 4);
    tune(4, repeat(TUNE, 2));
    for (const bar of range(4, 12)) ticks(bar, every(2), 0.7);
    people(6, barsOf(CHORDS, 2), 'oo');

    // Nervous
    boom(8, 1.8);
    boom(10, 1.6);
    s.notes('lead', 8, TUNE, ([key], long, { volume }) => saws([key - 12], long, { volume, bright: 3600, attack: 0.03 }), { volume: 0.6 });
    s.beat('snare', range(8, 12), '........X.......', snares);
    s.beat('hat', range(8, 12), 'x.x.x.x.x.x.x.x.', hats);
    people(8, CHORDS, 'oh');

    // Racing
    boom(12, 1.4);
    s.put('crash', 12, 0, () => crash());
    lead(12, TUNE);
    s.beat('kick', range(12, 16), 'X...X...X...X...', kicks);
    s.beat('snare', range(12, 16), '....X.......X...', snares);
    s.beat('hat', range(12, 16), 'xoxoxoxoxoxoxoxo', hats);
    for (const bar of range(12, 16)) {
      talk(s, bar, ROOTS[bar % 4], PANT);
      beep(bar, 4, 0.7);
    }
    s.trick('stop', 15, 10, 6);

    // No air
    boom(16, 2.4, 0.5);
    for (const bar of range(16, 20)) heart(bar, bar < 18 ? 4 : 2);
    tune(16, 'F#5/8 G5/8 | F#5/8 C#5/8 | F#5/4 G5/4 F#5/4 G5/4 | A5/2 G5/2 F#5/2 G5/2 A5/2 A#5/2 r/4');
    s.notes('choir', 16, 'B3+C4+F#4/16- | B3+C4+F#4/16 | C4+F#4+G4/16 | C#4+F#4+G4+A#4/12! r/4', (keys, long, { volume }) => choir(keys, long, { volume, vowel: 'oo' }), { gap: 1 });
    s.sweep('rise', 18, 0, 28, (long, share) => riser(47, long, { up: 25, share }));
    s.trick('gone', 19, 12, 4);
    s.put('flat', 19, 12, (long) => breath(long(4)), { volume: 1.4 });

    // The red zone
    for (const bar of [20, 24, 28]) {
      s.put('crash', bar, 0, () => crash());
      boom(bar, 1.2);
    }
    lead(20, RACE_TUNE);
    tune(24, TUNE, { up: 12 });
    s.beat('kick', range(20, 29), 'X...X...X...X...', kicks);
    s.beat('snare', range(20, 28), '....X..o....X..o', snares);
    s.beat('hat', range(20, END), 'xoXoxoXoxoXoxoXo', hats);
    for (const bar of range(20, END)) {
      talk(s, bar, ROOTS[bar % 4], GASP, { drive: 6 });
      beep(bar, bar < 26 ? 4 : 2);
    }
    throb(20, END);
    people(20, repeat(CHORDS, 2), 'ah');
    s.sweep('rise', 26, 0, 64, (long, share) => riser(47, long, { share }));
    s.beat('kick', 29, 'X.X.X.X.XXXXXXXX', kicks);
    s.roll('snare', 28, [0, 16], snares, { every: 2, start: 0.4, end: 0.7 });
    s.roll('snare', 29, [0, 16], snares, { start: 0.5 });

    // The line goes flat
    s.put('kick', END, 0, kicks());
    boom(END, 1.4);
    s.put('flat', END, 0, () => pulse(BEEP, 1.7, { volume: 0.7, width: 0.5 }), { volume: 0.8 });
  },
};
