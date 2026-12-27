import { range, repeat } from '../notation';
import type { RaceSong } from '../song';
import { pulse } from '../sounds/chip';
import { crackSnare, crash, crispHat, hardKick } from '../sounds/drums';
import { blast, riser, saws, slidingBass, voice } from '../sounds/synths';
import { every } from './riffs';

const TUNE = 'B5/2 G5/2 E5/2 B5/2 D6/4! B5/2 A5/2 | G5/2 A5/2 B5/2 E5/2 F#5/4! D5/4 | B5/2 G5/2 E5/2 B5/2 E6/4! D6/2 B5/2 | C6/2 B5/2 A5/2 F#5/2 G5/2 F#5/2 E5/4!';
const BELOW = 'G5/2 E5/2 B4/2 G5/2 B5/4! G5/2 F#5/2 | E5/2 F#5/2 G5/2 B4/2 D5/4! A4/4 | G5/2 E5/2 B4/2 G5/2 G5/4! B5/2 G5/2 | A5/2 G5/2 F#5/2 D5/2 E5/2 D5/2 B4/4!';
const LOW = 'E2/3! E2/3! E3/2~ E2/4! D2/2 E2/2 | G1/3! G1/3! G2/2~ D2/4! D3/4~ | E2/3! E2/3! E3/2~ C2/4! C3/4~ | A1/3! A1/3! B1/2 E2/4! E3/4~';
const GLITCH = 'B4/1 r/1 G4/1 r/1 E4/1 r/1 B4/1 r/1 D5/4! B4/2 A4/2 | G4/2 A4/2 B4/2 E4/2 F#4/1 F#4/1 F#4/1 F#4/1 D4/4';
const MORE_GLITCH = 'B4/2 B4/1 B4/1 G4/2 G4/1 G4/1 E4/2 E4/1 E4/1 B4/1 B4/1 B4/1 B4/1 | C5/1 C5/1 B4/1 B4/1 A4/1 A4/1 F#4/1 F#4/1 G4/1 F#4/1 E4/1 D#4/1 E4/4';
const CHORDS = [[[52, 59, 64, 67]], [[55, 59, 62, 67], [50, 57, 62, 66]], [[52, 59, 64, 67], [48, 55, 64, 67]], [[57, 60, 64, 66], [52, 59, 64, 67]]];
const KICKS = ['X..X..X...X.....', 'X.X....X..X..X..', 'X..X..X...X..X..', 'X.X...X.X.X.....'];
const SNARES = ['....X..o.o..X..o', '....X..x....X.x.', '....X..o.o..X...', '....X..x.x.xX.xx'];

/** Old console sounds, cut up by a computer of today. Every eight bars the next level begins, and everything jumps to a higher speed. */
export const speedrun: RaceSong = {
  id: 'speedrun',
  name: 'Speedrun',
  course: { bars: [[0, 130], [4, 145], [12, 160], [20, 175], [28, 190], [36, 206]], isEven: false },
  seed: 191,
  gain: -19,
  drive: 1.6,
  growth: 2,
  loop: [36, 40],
  end: 44,
  channels: {
    one: { gain: 2.5, isTune: true, pan: -0.1, echo: { sixteenths: 3, back: 0.35, gain: 0.22 }, rooms: { plate: 0.08 } },
    two: { gain: 3, pan: 0.3, echo: { sixteenths: 6, back: 0.25, gain: 0.15 } },
    wide: { gain: 4, rooms: { plate: 0.18 }, duck: { under: 'kick', depth: 0.4, seconds: 0.1 } },
    low: { gain: 2.5, duck: { under: 'kick', depth: 0.5, seconds: 0.09 } },
    kick: { gain: 1.5 },
    snare: { gain: 7.5, rooms: { room: 0.12 } },
    cuts: { gain: 4.5, pan: 0.15, rooms: { room: 0.15 } },
    hat: { gain: 8.5, pan: 0.2 },
    voice: { gain: 2, pan: -0.15, echo: { sixteenths: 3, back: 0.35, gain: 0.25 }, rooms: { plate: 0.15 } },
    level: { gain: 0.5, isAbove: true, rooms: { plate: 0.2 } },
    crash: { gain: 2 },
    boom: { gain: 0 },
    rise: { gain: -0.5 },
  },
  write(s) {
    const [kicks, snares, hats] = [s.pool(1, () => hardKick({ deep: 52, long: 0.13, drive: 4 })), s.pool(2, () => crackSnare({ tune: 220, long: 0.12, claps: 0.3 })), s.pool(5, () => crispHat({ long: 0.022 }))];
    /** A short piece of the snare, played higher. */
    const cut = (up: number) => () => crackSnare({ tune: 220 * 2 ** (up / 12), long: 0.05, claps: 0 });
    const chip = (channel: string, from: number, text: string, width: number, volume = 1) =>
      s.notes(channel, from, text, ([key], long, note) => pulse(key, long * 0.9, { volume: note.volume, width, vibrato: long > 0.25 ? 0.3 : 0, decay: 1.5 }), { volume });
    const bass = (from: number, drive: number, grit: number) => s.line('low', from, LOW, (notes, long) => slidingBass(notes, long, { drive, decay: 0.65, grit }), { gap: 0.95 });
    const chordAt = (bar: number, step: number) => {
      const chords = CHORDS[bar % 4];
      return chords[Math.floor((step / 16) * chords.length)];
    };
    const breaks = (from: number, to: number, wild: 0 | 1 | 2) => {
      for (const bar of range(from, to)) {
        const i = (bar - from) % 4;
        s.beat('kick', bar, KICKS[i], kicks);
        s.beat('snare', bar, SNARES[i], snares);
        s.beat('hat', bar, 'xoXoxoXoxoXoxoXo', hats);
        if (wild && i % 2) for (const k of range(0, 8)) s.put('cuts', bar, 12 + k / 2, cut(wild > 1 ? k * 1.5 : 7 - k), { volume: 0.4 + k * 0.06, pan: k % 2 ? 0.5 : -0.5 });
        if (wild > 1) for (const step of [2, 5, 9, 11]) s.put('cuts', bar, step, cut((bar * 5 + step * 3) % 12), { volume: 0.5, pan: ((bar + step) % 5) / 2.5 - 0.8 });
      }
    };
    const run = (from: number, to: number, sixteenths = 1) => {
      for (const bar of range(from, to)) {
        for (const step of every(sixteenths)) {
          const key = chordAt(bar, step)[(step / sixteenths) % 4] + 12;
          s.put('two', bar, step, (long) => pulse(key, long(sixteenths * 0.8), { volume: step % 4 ? 0.5 : 0.8, width: 0.125, decay: 6 }));
        }
      }
    };
    const pads = (from: number, to: number) => {
      for (const bar of range(from, to)) CHORDS[bar % 4].forEach((keys, half, all) => s.put('wide', bar, (half * 16) / all.length, (long) => saws(keys, long(15 / all.length), { detune: 0.22 })));
    };
    /** Level up: a quick run of notes, and everything jumps to a higher speed. */
    const level = (bar: number) => {
      s.trick('gone', bar - 1, 12, 4);
      [59, 62, 66, 71, 74, 78, 83, 86].forEach((key, i) => s.put('level', bar - 1, 12 + i / 2, (long) => pulse(key, long(0.5), { volume: 0.9 })));
      s.put('crash', bar, 0, () => crash());
      s.put('boom', bar, 0, () => blast(28, 1));
    };
    const shout = (bar: number) => {
      s.put('voice', bar, 12, () => voice(64, 0.11, { word: 'ou', hasT: true, hard: 0.8, size: 1.25 }));
      s.put('voice', bar, 14, () => voice(71, 0.11, { word: 'ou', hasT: true, hard: 0.8, size: 1.25 }));
    };

    // Press start
    chip('one', 0, TUNE, 0.5);
    run(0, 3, 2);
    s.beat('hat', range(0, 4), 'x.x.x.x.x.x.x.x.', hats);
    s.beat('kick', range(0, 3), 'X.......X.......', kicks);
    s.beat('snare', 2, '....x.......x...', snares);

    // Level 1
    level(4);
    chip('one', 4, repeat(TUNE, 2), 0.5);
    bass(4, 3, 0);
    bass(8, 3, 0);
    breaks(4, 12, 0);
    run(8, 12, 2);
    shout(7);

    // Level 2
    level(12);
    chip('one', 12, repeat(TUNE, 2), 0.25);
    chip('two', 12, repeat(BELOW, 2), 0.125, 0.9);
    bass(12, 3.5, 0.2);
    bass(16, 3.5, 0.2);
    breaks(12, 20, 1);
    pads(16, 20);
    shout(15);
    s.trick('hang', 15, 8, 4);

    // Something is broken
    level(20);
    chip('one', 20, GLITCH, 0.5);
    chip('one', 22, MORE_GLITCH, 0.25);
    s.line('low', 20, 'E2/16! | D2/16~ | C2/16~ | B1/12~ r/4', (notes, long) => slidingBass(notes, long, { drive: 2.4, decay: 6, slide: 0.5 }), { gap: 1 });
    s.beat('kick', [20, 21], 'X..X......X.....', kicks);
    s.beat('hat', range(20, 24), 'x.x.x.x.x.x.x.x.', hats);
    for (const k of range(0, 24)) s.put('cuts', 22, k, cut(k / 2), { volume: 0.3 + k * 0.022, pan: k % 2 ? 0.4 : -0.4 });
    s.trick('hang', 21, 8, 4, 0.5);
    s.sweep('rise', 22, 0, 28, (long, share) => riser(52, long, { share }));
    s.trick('gone', 23, 14, 2);
    chip('one', 24, TUNE, 0.5);
    bass(24, 4, 0.3);
    breaks(24, 28, 1);
    pads(24, 28);
    run(24, 28);
    s.put('crash', 24, 0, () => crash());

    // Level 4
    level(28);
    chip('one', 28, repeat(TUNE, 2), 0.25);
    chip('two', 28, repeat(BELOW, 2), 0.125, 0.9);
    bass(28, 4, 0.3);
    bass(32, 4, 0.3);
    breaks(28, 36, 2);
    pads(28, 36);
    shout(31);

    // The last level
    level(36);
    chip('one', 36, repeat(TUNE, 2), 0.5);
    s.notes('wide', 36, repeat(TUNE, 2), (keys, long, { volume }) => saws(keys, long * 0.8, { volume, bright: 9000, detune: 0.24 }), { volume: 0.8 });
    bass(36, 5, 0.4);
    bass(40, 5, 0.4);
    breaks(36, 43, 2);
    run(36, 44);
    pads(36, 44);
    s.sweep('rise', 40, 0, 64, (long, share) => riser(52, long, { share }));
    s.beat('kick', 43, 'X.X.X.X.XXXXXXXX', kicks);
    for (const step of every(0.5)) s.put('cuts', 43, step, cut(step), { volume: 0.4 + step * 0.035 });

    // Game over
    s.put('kick', 44, 0, kicks());
    s.put('snare', 44, 0, snares());
    s.put('crash', 44, 0, () => crash());
    s.put('boom', 44, 0, () => blast(28, 2));
    s.put('wide', 44, 0, () => saws([52, 59, 64, 68, 71], 0.3, { bright: 8000 }));
    [76, 80, 83, 88].forEach((key, i) => s.put('one', 44, i, () => pulse(key, i === 3 ? 0.5 : 0.07, { volume: 0.9, width: 0.5, decay: 3 })));
  },
};
