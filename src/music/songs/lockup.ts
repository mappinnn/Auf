import { range, repeat } from '../notation';
import type { TideSong } from '../song';
import { layer } from '../sounds/basics';
import { block, crackSnare, crispHat, hardKick } from '../sounds/drums';
import { choir, strings } from '../sounds/players';
import { pizzicato } from '../sounds/plucked';
import { blast, breath, glass, riser, saws, slidingBass, voice } from '../sounds/synths';
import { clock, every } from './riffs';

const TUNE = 'G#5/3 E5/3 C#5/2 G#5/3 A5/3 G#5/2 | F#5/3 D#5/3 C5/2 D#5/8 | E5/3 C#5/3 G#4/2 E5/3 F#5/3 E5/2 | D#5/3 C5/3 G#4/2 C#5/8';
const OTHER = 'E5/3 F#5/3 G#5/2 A5/4 G#5/4 | F#5/3 E5/3 D#5/2 C5/8 | C#5/3 D#5/3 E5/2 F#5/3 E5/3 C#5/2 | D#5/4 C5/4 C#5/8';
const CHORDS = 'G#3+C#4+E4/16 | G#3+C4+G#4/16 | A3+C#4+E4/16 | C4+D#4+G#4/8 C#4+E4+G#4/8';
const SLIDE = 'C#2/6! r/4 C#2/1 E2/3~ r/2 | G#1/6! r/2 G#1/2 G#2/2~ F#2/2~ D#2/2~ | A1/6! r/4 A1/2 C#3/2~ r/2 | G#1/4! r/2 G#1/2 C#2/4! C#3/2~ C#2/2~';
const MORE_SLIDE = 'C#2/3! C#2/3! C#3/2~ r/2 C#2/2 G#2/2~ E2/2~ | G#1/6! G#1/2 G#2/4~ D#2/2~ C2/2~ | A1/3! A1/3! A2/4~ r/2 A1/2 E2/2~ | G#1/4! G#2/2~ G#1/2~ C#2/4! C#3/4~';

/** Drill in C sharp minor: rolling hats, a bass that slides like a car on ice, and a cold little tune. */
export const lockup: TideSong = {
  id: 'lockup',
  name: 'Lockup',
  bpm: 142,
  seed: 127,
  gain: -19,
  drive: 1.5,
  loose: 0.0015,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 24], last: [24, 36], end: [36, 37] },
  turn: { channel: 'tune', make: (key) => layer(glass(key, 0.4, { volume: 1, ratio: 2.004, depth: 1.9, decay: 4.5 }), pizzicato(key), 0.6, 0.8) },
  channels: {
    kick: { gain: 3.5 },
    snare: { gain: 7, rooms: { plate: 0.13 } },
    rim: { gain: 16, pan: -0.35, rooms: { plate: 0.2 } },
    hat: { gain: 10.5, pan: 0.18 },
    open: { gain: 5.5, pan: 0.3 },
    low: { gain: 5, duck: { under: 'kick', depth: 0.5, seconds: 0.09 } },
    tune: { gain: 4.5, isTune: true, echo: { sixteenths: 3, back: 0.38, gain: 0.22 }, rooms: { hall: 0.28 }, cut: [[0, 1500], [4, 12000], [20, 12000], [23, 900], [24, 12000]] },
    second: { gain: 7, isTune: true, pan: 0.2, rooms: { hall: 0.3 } },
    choir: { gain: 0.5, rooms: { hall: 0.4 }, duck: { under: 'kick', depth: 0.4, seconds: 0.2 } },
    voice: { gain: 1, pan: -0.25, echo: { sixteenths: 4, back: 0.5, gain: 0.45 }, rooms: { plate: 0.25 } },
    breath: { gain: 2, isAbove: true },
    tick: { gain: 11, pan: 0.45, rooms: { plate: 0.2 } },
    boom: { gain: 2, rooms: { hall: 0.2 } },
    rise: { gain: -0.5 },
    stab: { gain: 7, rooms: { hall: 0.25 } },
  },
  write(s) {
    const [kicks, snares] = [s.pool(1, () => hardKick({ deep: 50, long: 0.16, drive: 3, top: 240 })), s.pool(3, () => crackSnare({ tune: 215, long: 0.12, claps: 0.7 }))];
    const [rims, hats, open] = [s.pool(3, () => block(1250, { long: 0.03, second: 1.7 })), s.pool(6, () => crispHat({ long: 0.024, high: 8800 })), s.pool(2, () => crispHat({ long: 0.16 }))];
    const ticks = clock(s);
    const tune = (from: number, text: string) =>
      s.notes('tune', from, text, ([key], long, { volume }) => layer(glass(key, Math.min(0.5, long), { volume: 1, ratio: 2.004, depth: 1.9, decay: 4.5 }), pizzicato(key), 0.6, volume));
    const second = (from: number, text: string, up = 0) => s.notes('second', from, text, (keys, long, { volume }) => strings(keys, Math.max(long, 0.15), { volume }), { up });
    const bass = (from: number, text: string, gap = 1) => s.line('low', from, text, (notes, long) => slidingBass(notes, long, { drive: 2.6, decay: 0.9, slide: 0.1, grit: 0.12 }), { gap });
    const people = (from: number, text: string, vowel: 'oo' | 'ah', gap?: number) => s.notes('choir', from, text, (keys, long, { volume }) => choir(keys, long, { volume, vowel }), { gap });
    const call = (bar: number, step: number, key: number, word: string, hasT = false) => s.put('voice', bar, step, () => voice(key, 0.16, { word, hard: 0.6, bend: -3, hasT }));
    const stab = (bar: number, long: number, bright: number) => s.put('stab', bar, 0, () => saws([49, 56, 61, 64], long, { bright }));
    const drums = (from: number, to: number, isBusy: boolean) => {
      for (const bar of range(from, to)) {
        const isSecond = (bar - from) % 2 === 1;
        s.beat('kick', bar, isSecond ? 'X..x....x.......' : 'X.....x....x....', kicks);
        s.beat('snare', bar, isSecond ? '............X...' : '........X.......', snares);
        s.beat('rim', bar, isSecond ? '....X..o..o.o..o' : '....X..o..o.x.o.', rims);
        s.beat('hat', bar, 'X..xX.x.X..xX.x.', hats);
        if (isBusy) s.beat('hat', bar, '.oo.oo.o.oo.oo.o', hats);
        if (isSecond) s.roll('hat', bar, [12, 16], hats, { every: (bar >> 1) % 2 ? 2 / 3 : 0.5, start: 0.25, end: 0.8 });
        else s.beat('open', bar, '..............x.', open);
      }
    };

    // Cold hands
    s.put('boom', 0, 0, () => blast(25, 3));
    tune(0, TUNE);
    for (const bar of range(0, 4)) ticks(bar, every(4));
    s.put('breath', 1, 8, () => breath(0.7), { pan: 0.4 });
    bass(3, 'r/8 C#3/4! C#2/4~', 0.97);
    s.roll('hat', 3, [12, 16], hats, { every: 0.5, start: 0.2, end: 0.9 });
    s.trick('gone', 3, 14, 2);

    // Sliding
    s.put('boom', 4, 0, () => blast(25, 1.5));
    tune(4, repeat(TUNE, 2));
    bass(4, repeat(SLIDE, 2));
    drums(4, 12, false);
    people(8, CHORDS, 'oo');
    call(5, 14, 64, 'ea');
    call(7, 12, 61, 'eo');
    call(9, 14, 64, 'ea');
    call(11, 8, 56, 'ao', true);
    s.trick('hang', 11, 14, 2, 0.5);

    // No grip
    stab(12, 0.3, 5200);
    second(12, repeat(OTHER, 2));
    tune(16, OTHER);
    bass(12, repeat(MORE_SLIDE, 2));
    drums(12, 20, true);
    people(12, repeat(CHORDS, 2), 'ah');
    s.notes('stab', 13, "r/14 C4+D#4+G#4/2' | r/16 | r/8 C#4+E4+G#4/2'! r/6 | r/16 | r/14 C4+D#4+G#4/2'", (keys, _, { volume }) => saws(keys, 0.1, { volume, pluck: 8 }));
    call(13, 8, 68, 'ie');
    call(15, 13, 61, 'ea');
    call(17, 8, 68, 'ie');
    s.trick('stop', 19, 8, 8);

    // Locked
    s.put('boom', 20, 0, () => blast(26, 3));
    tune(20, 'G#5/6 E5/6 C#5/4 | A5/8 G#5/8 | F#5/3 D#5/3 C5/2 F#5/3 D#5/3 C5/2 | A5/2 F#5/2 D#5/2 C5/2 A5/1 F#5/1 D#5/1 C5/1 r/4');
    people(20, 'C#4+D4+G#4/16 | C#4+D4+G#4/16 | C4+D#4+F#4+A4/16 | C4+D#4+F#4+A4/12 r/4', 'oo', 1);
    ticks(20, every(4));
    ticks(21, every(4));
    ticks(22, every(2));
    ticks(23, every(1, 12));
    s.beat('kick', [20, 21], 'x..o............', kicks, { volume: 0.4 });
    s.line('low', 21, 'r/8 C#3/8! | C#2/16~', (notes, long) => slidingBass(notes, long, { slide: 1.4, decay: 3, drive: 2 }), { gap: 1 });
    s.sweep('rise', 22, 0, 28, (long, share) => riser(49, long, { up: 25, share }));
    s.trick('gone', 23, 12, 4);
    s.put('breath', 23, 12, (long) => breath(long(4)), { volume: 1.4 });

    // Break free
    s.put('boom', 24, 0, () => blast(25, 1.5));
    tune(24, [TUNE, TUNE, OTHER].join(' | '));
    second(24, repeat(TUNE, 2), -12);
    second(32, OTHER);
    bass(24, [MORE_SLIDE, SLIDE, MORE_SLIDE].join(' | '));
    drums(24, 36, true);
    people(24, repeat(CHORDS, 3), 'ah');
    for (const bar of [24, 28, 32]) stab(bar, 0.35, 6000);
    call(25, 14, 64, 'ea');
    call(27, 12, 61, 'eo');
    call(29, 8, 68, 'ie');
    call(31, 13, 61, 'ea');
    call(33, 14, 64, 'ea');
    s.trick('hang', 27, 12, 4);

    // Out
    s.put('boom', 36, 0, () => blast(25, 3));
    s.put('snare', 36, 0, snares());
    s.line('low', 36, 'C#2/6! C#1/10~', (notes, long) => slidingBass(notes, long, { slide: 0.5, decay: 1.4 }), { gap: 1 });
    tune(36, 'G#5/3 E5/3 C#5/10');
  },
};
