import { barsOf, range, repeat } from '../notation';
import type { TideSong } from '../song';
import { layer } from '../sounds/basics';
import { crackSnare, crash, crispHat, hardKick, ride, snare } from '../sounds/drums';
import { blast, breath, glass, reese, riser, saws, sub, voice } from '../sounds/synths';
import { clock, every, talk, type Riff } from './riffs';

const TUNE = 'D5/3 F5/3 A5/2 G5/3 F5/3 E5/2 | F5/3 D5/3 A4/2 C5/4 D5/4 | D5/3 F5/3 A5/2 C6/3 A5/3 G5/2 | A5/6 E5/2 F5/3 E5/3 C#5/2';
const ABOVE = 'A5/3 D6/3 F6/2 E6/3 D6/3 C6/2 | D6/3 A5/3 F5/2 A5/4 A5/4 | A5/3 C6/3 F6/2 A6/3 F6/3 E6/2 | E6/6 A5/2 A5/3 G5/3 E5/2';
const CHORDS = 'D3+A3+C4/16 | D3+F3+A3+C4/16 | F3+A3+C4+D4/16 | E3+G3+C#4/16';
const ROOTS = [38, 34, 41, 33];
const BARK: Riff = [[0, 2.6, 0, 'oa'], [3, 1.7, 0, 'ae'], [6, 1.6, 3, 'ei'], [8, 2.7, 0, 'aia', 2], [12, 1.6, -2, 'oa'], [14, 1.6, 0, 'ae']];
const HALF: Riff = [[0, 2.6, 0, 'oa'], [3, 1.7, 0, 'ae'], [6, 1.6, 7, 'ie']];
const RUN: Riff = [[0, 2.6, 0, 'oa'], [3, 1.7, 0, 'ae'], [6, 1.6, 12, 'ei'], [9, 1.6, 0, 'oa'], [11, 1.6, 0, 'ae'], [14, 1.6, 7, 'ea']];

/** Drum and bass: a fast broken beat, a bass that barks back, and a tune that runs in groups of three. */
export const subten: TideSong = {
  id: 'subten',
  name: 'Sub Ten',
  bpm: 174,
  seed: 113,
  gain: -18.5,
  drive: 1.5,
  loose: 0.001,
  parts: { intro: [0, 12], groove: [12, 20], drop: [20, 28], quiet: [28, 36], last: [36, 48], end: [48, 49] },
  theme: [20, 24],
  turn: { channel: 'pluck', make: (key) => layer(saws([key], 0.12, { pluck: 9, bright: 6500, dull: 600 }), glass(key, 0.2, { ratio: 2, depth: 1.5, decay: 8 }), 0.5, 0.8) },
  channels: {
    kick: { gain: 2.5 },
    snare: { gain: 7.5, rooms: { plate: 0.1, room: 0.12 } },
    ghost: { gain: 5.5, pan: 0.15, rooms: { room: 0.2 } },
    hat: { gain: 8, pan: 0.2 },
    ride: { gain: 1, pan: -0.3 },
    bass: { gain: 8.5, duck: { under: 'kick', depth: 0.5, seconds: 0.12 } },
    horn: { gain: -3.5, rooms: { plate: 0.1 }, duck: { under: 'snare', depth: 0.4, seconds: 0.1 } },
    sub: { gain: 0.5, duck: { under: 'kick', depth: 0.7, seconds: 0.12 } },
    lead: { gain: 7, isTune: true, echo: { sixteenths: 3, back: 0.35, gain: 0.2 }, rooms: { plate: 0.22 }, duck: { under: 'snare', depth: 0.25, seconds: 0.12 } },
    pluck: { gain: 3.5, isTune: true, echo: { sixteenths: 3, back: 0.4, gain: 0.28 }, rooms: { hall: 0.2 }, cut: [[0, 700], [8, 5200], [12, 9000], [32, 9000], [34, 1200], [36, 9000]] },
    voice: { gain: -0.5, isTune: true, rooms: { hall: 0.3, plate: 0.15 }, echo: { sixteenths: 6, back: 0.4, gain: 0.25 } },
    pad: { gain: 3, rooms: { hall: 0.35 }, duck: { under: 'kick', depth: 0.5, seconds: 0.25 }, cut: [[0, 500], [12, 4000]] },
    shout: { gain: 3.5, isAbove: true, rooms: { plate: 0.2 } },
    tick: { gain: 12, pan: -0.4 },
    boom: { gain: 2.5, rooms: { hall: 0.15 } },
    rise: { gain: -0.5 },
    crash: { gain: 1.5, rooms: { plate: 0.1 } },
  },
  write(s, isHalf) {
    const [kicks, snares] = [s.pool(1, () => hardKick({ deep: 52, long: 0.15, drive: 3, top: 220 })), s.pool(3, () => crackSnare({ tune: 205, long: 0.15, claps: 0.35 }))];
    const [ghosts, hats] = [s.pool(5, () => snare({ tune: 230, long: 0.07, crack: 0.3 })), s.pool(6, () => crispHat({ long: 0.026 }))];
    const [open, rides] = [s.pool(2, () => crispHat({ long: 0.11 })), s.pool(3, ride)];
    const ticks = clock(s);
    const drums = (from: number, to: number, isFull: boolean) => {
      for (const bar of range(from, to)) {
        const isTurn = (bar - from) % 4 === 3;
        if (isHalf) {
          s.beat('kick', bar, isTurn ? 'X.x...x...x..X..' : 'X.....x...X.....', kicks);
          s.beat('snare', bar, isTurn ? '........X..x...x' : '........X.......', snares);
        } else {
          s.beat('kick', bar, isTurn ? 'X.x.....X.x..X..' : 'X.......X.X.....', kicks);
          s.beat('snare', bar, isTurn ? '....X..x....X..x' : '....X.......X...', snares);
        }
        s.beat('ghost', bar, '.o.o..xo.xo..o.o', ghosts);
        s.beat('hat', bar, 'x.X.x.X.x.X.x.X.', hats);
        s.beat('hat', bar, '......x.........', open);
        if (isFull) s.beat('ride', bar, 'x...x...x...x...', rides);
      }
    };
    const horn = (bar: number, from: number, to: number, sixteenths: number) => s.put('horn', bar, 8, (long) => reese(from, long(sixteenths), { bend: to - from, from: 500, to: 2600, turns: 0.5, drive: 4 }));
    const pluck = (from: number, text: string, up = 0) =>
      s.notes('pluck', from, text, (keys, _, { volume }) => layer(saws(keys, 0.12, { pluck: 9, bright: 6500, dull: 600 }), glass(keys[0], 0.2, { ratio: 2, depth: 1.5, decay: 8 }), 0.5, volume), { up });
    const pad = (from: number, text: string) => s.notes('pad', from, text, (keys, long, { volume }) => saws(keys, long, { volume, attack: 0.2, tail: 0.3, bright: 3400, detune: 0.2 }));
    const lead = (from: number, text: string, volume = 1) =>
      s.notes('lead', from, text, (keys, long, note) => layer(saws(keys, long * 0.75, { bright: 7500, dull: 2600, pluck: 5, detune: 0.2 }), saws([keys[0] - 12], long * 0.7, { bright: 5000, detune: 0.12 }), 0.45, note.volume), { volume });
    const say = (from: number, riffs: Riff[], options = {}) => riffs.forEach((riff, i) => talk(s, from + i, ROOTS[i % 4], riff, options));
    const shout = (bar: number, step: number, key: number, word: string) => s.put('shout', bar, step, () => voice(key, 0.15, { word, hasT: true, hard: 1 }));

    // Hands on the table
    s.put('boom', 0, 0, () => blast(26, 3));
    pluck(0, repeat(TUNE, 3));
    pad(0, repeat(CHORDS, 3));
    s.beat('hat', range(4, 12), 'x...x...x...x...', hats);
    s.beat('ghost', range(4, 8), isHalf ? '........x..o...o' : '....x..o....x..o', ghosts);

    // Ready
    s.beat('kick', [8, 9], 'X...X...X...X...', kicks);
    s.beat('snare', 10, 'x.x.x.x.x.x.x.x.', snares, { volume: 0.4 });
    s.roll('snare', 11, [0, 12], snares, { end: 0.7 });
    s.sweep('rise', 8, 0, 60, (long, share) => riser(50, long, { share }));
    s.trick('gone', 11, 12, 4);
    shout(11, 12, 62, 'ea');
    shout(11, 14, 57, 'ao');

    // The bass barks
    s.put('crash', 12, 0, () => crash());
    s.put('boom', 12, 0, () => blast(26, 1.6));
    for (const bar of [12, 16]) {
      [BARK, HALF, BARK, HALF].forEach((riff, i) => talk(s, bar + i, ROOTS[0], riff));
      horn(bar + 1, 50, 44, 7);
      s.put('sub', bar + 1, 8, (long) => sub(38, long(7), { bend: -6 }));
      horn(bar + 3, 45, 57, 4);
      s.put('sub', bar + 3, 8, () => sub(33, 0.3));
      s.notes('shout', bar + 1, 'r/12 A4/1 A4/1 F4/2', ([key], long) => voice(key, long, { word: 'ea', hard: 0.5 }), { volume: 0.8 });
    }
    drums(12, 20, false);
    s.trick('hang', 19, 12, 4);

    // The tune
    s.put('crash', 20, 0, () => crash());
    lead(20, repeat(TUNE, 2));
    pad(20, repeat(CHORDS, 2));
    say(20, Array(8).fill(RUN), { volume: 0.75 });
    drums(20, 28, true);
    s.trick('stop', 27, 8, 8);

    // Don't look
    s.put('boom', 28, 0, () => blast(26, 3));
    s.notes('voice', 28, `${TUNE} | ${barsOf(TUNE, 0, 2)}`, ([key], long, { volume, long: sixteenths }) => voice(key, long * 0.95, { word: sixteenths > 4 ? 'oa' : 'ua', volume, vibrato: 0.3, size: 1.2 }));
    pad(28, `${CHORDS} | ${barsOf(CHORDS, 0, 2)} | D3+Eb3+A3/16 | D3+Eb3+G#3+C#4/12 r/4`);
    pluck(32, TUNE);
    for (const bar of range(28, 36)) ticks(bar, every(bar < 34 ? 4 : 2, bar === 35 ? 12 : 16));
    s.sweep('rise', 32, 0, 60, (long, share) => riser(50, long, { up: 26, share }));
    s.beat('snare', 34, 'x...x...x.x.x.x.', snares, { volume: 0.45 });
    s.roll('snare', 35, [0, 12], snares, { every: (step) => (step < 8 ? 1 : 0.5), end: 0.75 });
    s.trick('gone', 35, 12, 4);
    s.put('shout', 35, 12, (long) => breath(long(4)));

    // Under ten
    for (const bar of [36, 40, 44, 48]) s.put('crash', bar, 0, () => crash());
    s.put('boom', 36, 0, () => blast(26, 1.6));
    say(36, [RUN, HALF, RUN, HALF]);
    horn(37, 46, 40, 7);
    horn(39, 45, 39, 7);
    say(40, Array(8).fill(RUN), { drive: 6 });
    lead(36, repeat(TUNE, 3));
    lead(44, ABOVE, 0.45);
    pluck(40, repeat(TUNE, 2), 12);
    pad(36, repeat(CHORDS, 3));
    drums(36, 48, true);

    // Hands down
    s.put('boom', 48, 0, () => blast(26, 3));
    s.put('kick', 48, 0, kicks());
    s.put('snare', 48, 0, snares());
    s.notes('lead', 48, "D5+A5/2'! r/14", (keys) => saws(keys, 0.2));
    pluck(48, 'r/6 D5/3 F5/3 A5/4');
  },
};
