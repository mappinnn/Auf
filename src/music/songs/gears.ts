import { barsOf, range, repeat } from '../notation';
import type { RaceSong } from '../song';
import { layer } from '../sounds/basics';
import { block, crackSnare, crash, crispHat, hardKick } from '../sounds/drums';
import { organ } from '../sounds/players';
import { bendingLead, blast, glass, hoover, riser, saws, slidingBass, sub, voice } from '../sounds/synths';
import { every, talk, type Riff } from './riffs';

const TUNE = "F#5/2' F#5/2' B5/4 A5/2 F#5/2 E5/4 | D5/2' D5/2' F#5/4 E5/2 D5/2 B4/4 | F#5/2' F#5/2' B5/4 D6/2 C#6/2 A5/4 | B5/4 F#5/2 E5/2 D5/2 E5/2 F#5/4";
const CHORDS = 'B3+D4+F#4/16 | B3+D4+G4/16 | A3+D4+F#4/16 | B3+E4+G4/8 A#3+C#4+F#4/8';
const HOUSE = ["r/3 B3+D4+F#4/2' r/3 B3+D4+F#4/2' r/6", "r/3 B3+D4+G4/2' r/3 B3+D4+G4/2' r/6", "r/3 A3+D4+F#4/2' r/3 A3+D4+F#4/2' r/6", "r/3 B3+E4+G4/2' r/3 A#3+C#4+F#4/2' r/6"].join(' | ');
const SLIDE = 'B1/5! r/2 B1/1 D2/4~ r/4 | G1/5! r/3 G1/2 B1/4~ r/2 | D2/5! r/2 D2/1 A1/4~ r/4 | E2/4! r/4 F#1/4! F#2/4~';
const ROOTS = [35, 31, 38, 40];
const RUN: Riff = [[0, 2.6, 0, 'oa'], [3, 1.7, 0, 'ae'], [6, 1.6, 12, 'ei'], [9, 1.6, 0, 'oa'], [11, 1.6, 0, 'ae'], [14, 1.6, 7, 'ea']];

/** One tune, five gears: hip hop, house, techno, drum and bass, hardcore. Every gear is faster than the one before. */
export const gears: RaceSong = {
  id: 'gears',
  name: 'Five Gears',
  course: { bars: [[0, 92], [4, 126], [10, 150], [18, 174], [26, 200]], isEven: false },
  seed: 163,
  gain: -16.5,
  drive: 1.6,
  growth: 5,
  loose: 0.001,
  loop: [26, 30],
  end: 38,
  channels: {
    kick: { gain: 2 },
    snare: { gain: 5, rooms: { plate: 0.1, room: 0.1 } },
    hat: { gain: 8.5, pan: 0.2 },
    open: { gain: 8.5, pan: 0.1, duck: { under: 'kick', depth: 0.5, seconds: 0.1 } },
    knock: { gain: 16, pan: -0.3, rooms: { plate: 0.15 } },
    low: { gain: 5, duck: { under: 'kick', depth: 0.6, seconds: 0.12 } },
    bass: { gain: 7.5, duck: { under: 'kick', depth: 0.6, seconds: 0.14 } },
    sub: { gain: -0.5, duck: { under: 'kick', depth: 0.8, seconds: 0.14 } },
    tune: { gain: 7, isTune: true, echo: { sixteenths: 3, back: 0.35, gain: 0.2 }, rooms: { plate: 0.18 }, duck: { under: 'kick', depth: 0.35, seconds: 0.12 } },
    chords: { gain: 5, rooms: { plate: 0.2 }, duck: { under: 'kick', depth: 0.6, seconds: 0.18 } },
    voice: { gain: 2.5, echo: { sixteenths: 3, back: 0.4, gain: 0.25 }, rooms: { plate: 0.2 } },
    shift: { gain: 4, isAbove: true, rooms: { plate: 0.15 } },
    boom: { gain: 0, rooms: { hall: 0.15 } },
    crash: { gain: 2.5, rooms: { plate: 0.1 } },
    rise: { gain: 1 },
  },
  write(s) {
    const [kicks, hard, short] = [s.pool(1, () => hardKick({ deep: 50, long: 0.2, drive: 3 })), s.pool(1, () => hardKick({ long: 0.24, drive: 9, top: 320, click: 0.7 })), s.pool(1, () => hardKick({ deep: 53, long: 0.14, drive: 3, top: 220 }))];
    const [snares, claps] = [s.pool(3, () => crackSnare({ tune: 195, long: 0.15 })), s.pool(3, () => crackSnare({ tune: 250, long: 0.09, claps: 1.3 }))];
    const [hats, open, knocks] = [s.pool(6, () => crispHat({ long: 0.028 })), s.pool(2, () => crispHat({ long: 0.12, high: 7200 })), s.pool(4, () => block(900, { long: 0.03 }))];
    /** The clutch goes in, the engine howls, next gear. */
    const shift = (bar: number, gear: number) => {
      s.trick('gone', bar - 1, 14, 2);
      s.put('shift', bar - 1, 14, (long) => bendingLead([{ at: 0, long: long(2), key: 44 + gear * 3, volume: 0.9, isTied: false }], long(2) + 0.05, { from: -14, slide: 0.16, drive: 3 }));
      s.put('crash', bar, 0, () => crash());
      s.put('boom', bar, 0, () => blast(35, 1.3));
    };
    const chords = (from: number, times: number, bright: number) => s.notes('chords', from, repeat(CHORDS, times), (keys, long, { volume }) => saws(keys, long, { volume, bright }));
    const shout = (bar: number, step: number, key: number) => s.put('voice', bar, step, () => voice(key, 0.12, { word: 'ea', hard: 0.6 }));

    // First gear
    s.put('boom', 0, 0, () => blast(35, 2));
    s.notes('tune', 0, TUNE, (keys, long, { volume }) => layer(glass(keys[0], Math.min(long, 0.35), { ratio: 2, depth: 1.6 }), saws(keys, 0.1, { pluck: 10, bright: 3200, dull: 400 }), 0.5, volume));
    s.line('low', 0, SLIDE, (notes, long) => slidingBass(notes, long, { drive: 2.6 }), { gap: 1 });
    s.beat('kick', range(0, 4), 'X......x..X.....', kicks);
    s.beat('snare', range(0, 4), '....X.......X...', snares);
    s.beat('hat', range(0, 4), 'x.xox.x.x.xox.xo', hats);
    s.beat('knock', range(0, 4), '...x......x...x.', knocks);

    // Second gear
    shift(4, 2);
    s.notes('tune', 4, `${TUNE} | ${barsOf(TUNE, 0, 2)}`, ([key], _, { volume }) => saws([key, key - 12], 0.12, { volume, pluck: 9, bright: 6000, dull: 700 }));
    s.beat('kick', range(4, 10), 'X...X...X...X...', kicks);
    s.beat('snare', range(4, 10), '....X.......X...', claps, { volume: 0.7 });
    s.beat('open', range(4, 10), '..x...x...x...x.', open);
    s.beat('hat', range(4, 10), 'xoxoxoxoxoxoxoxo', hats);
    for (const bar of range(4, 10)) {
      for (const step of [2, 6, 10, 14]) {
        const key = ROOTS[bar % 4] + (step === 14 ? 12 : 0);
        s.put('bass', bar, step, () => layer(organ(key + 12, 0.13, { spit: 0.1 }), sub(key, 0.13), 0.9), { volume: 0.9 });
      }
    }
    s.notes('chords', 4, `${HOUSE} | ${barsOf(HOUSE, 0, 2)}`, (keys, _, { volume }) => saws(keys, 0.1, { volume, pluck: 7 }));
    shout(5, 12, 66);
    shout(7, 12, 66);

    // Third gear
    shift(10, 3);
    s.notes('tune', 10, repeat(TUNE, 2), ([key], long, { volume }) => hoover(key - 12, long * 0.75, volume));
    for (const bar of range(10, 18)) {
      s.beat('kick', bar, bar % 4 === 1 ? 'X...X...X...X.xX' : 'X...X...X...X...', hard);
      for (const step of every(1)) if (step % 4) s.put('sub', bar, step, (long) => sub(ROOTS[(bar - 10) % 4], long(0.9)), { volume: 0.9 });
    }
    s.beat('snare', range(10, 18), '....X.......X...', claps);
    s.beat('open', range(10, 18), '..X...X...X...X.', open);
    s.beat('hat', range(14, 18), 'xxxxxxxxxxxxxxxx', hats);
    chords(14, 1, 3800);

    // Fourth gear
    shift(18, 4);
    s.notes('tune', 18, repeat(TUNE, 2), (keys, long, { volume }) => layer(saws(keys, long * 0.75, { bright: 8000, dull: 2600, pluck: 5, detune: 0.2 }), saws([keys[0] - 12], long * 0.7), 0.45, volume));
    for (const bar of range(18, 26)) {
      const isTurn = bar % 4 === 1;
      s.beat('kick', bar, isTurn ? 'X.x.......x..X..' : 'X.........X.....', short);
      s.beat('snare', bar, isTurn ? '....X..x....X..x' : '....X..o.o..X..o', snares);
      talk(s, bar, ROOTS[(bar - 18) % 4], RUN);
    }
    s.beat('hat', range(18, 26), 'x.X.x.X.x.X.x.X.', hats);
    chords(22, 1, 3800);

    // Fifth gear
    shift(26, 5);
    s.notes('tune', 26, repeat(TUNE, 3), ([key], long, { volume }) => layer(saws([key, key - 12], long * 0.7, { bright: 9000, dull: 3000, pluck: 5, detune: 0.24 }), hoover(key, long * 0.6), 0.5, volume));
    for (const bar of range(26, 37)) {
      s.beat('kick', bar, 'X...X...X...X...', hard);
      for (const step of [2, 6, 10, 14]) s.put('sub', bar, step, (long) => sub(ROOTS[(bar - 26) % 4], long(1.8)));
    }
    s.beat('snare', range(26, 36), '..x...x...x...x.', claps);
    s.beat('hat', range(26, 38), 'xoxoxoxoxoxoxoxo', hats);
    chords(26, 3, 5000);
    for (const bar of [30, 34, 38]) s.put('crash', bar, 0, () => crash());
    s.sweep('rise', 30, 0, 128, (long, share) => riser(47, long, { share }));
    for (const bar of [29, 33]) {
      shout(bar, 12, 66);
      shout(bar, 14, 69);
    }
    s.roll('snare', 36, [0, 16], snares, { every: 2, start: 0.4, end: 0.7 });
    s.roll('snare', 37, [0, 16], snares, { start: 0.6 });
    s.beat('kick', 37, 'X.X.X.X.XXXXXXXX', hard);

    // The time is up
    s.put('kick', 38, 0, hard());
    s.put('snare', 38, 0, claps());
    s.put('boom', 38, 0, () => blast(35, 2.4));
    s.put('tune', 38, 0, () => saws([59, 66, 71, 74], 0.25, { bright: 8000 }));
  },
};
