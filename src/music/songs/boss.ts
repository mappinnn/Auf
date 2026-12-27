import { range, repeat } from '../notation';
import type { TideSong } from '../song';
import { chordOf, layer, type Stereo } from '../sounds/basics';
import { chipNoise, crush, pulse, triangle } from '../sounds/chip';
import { kick, snare } from '../sounds/drums';
import { brass, strings } from '../sounds/players';

const TUNE = 'E5/3 B5/3 A#5/2 B5/4 G5/2 F#5/2 | E5/3 G5/3 F#5/2 D#5/8 | E5/3 B5/3 A#5/2 B5/2 D6/2 C6/2 B5/2 | A5/2 G5/2 F#5/2 A5/2 G5/2 F#5/2 D#5/4';
const BELOW = 'G4/3 E5/3 E5/2 E5/4 B4/2 A4/2 | G4/3 B4/3 A4/2 F#4/8 | G4/3 E5/3 E5/2 G5/2 F5/2 E5/2 D5/2 | C5/2 B4/2 A4/2 C5/2 B4/2 A4/2 F#4/4';
const HOPE = 'C6/3 B5/3 G5/2 E5/4 G5/4 | D6/3 C6/3 A5/2 F#5/4 A5/4 | B5/2 E6/2 D6/2 B5/2 G5/2 B5/2 A5/2 F#5/2 | G5/4 F#5/4 D#5/4 B4/4';
const MORE_HOPE = 'C6/3 B5/3 G5/2 E5/4 G5/4 | D6/3 C6/3 A5/2 F#5/4 A5/4 | B5/2 E6/2 D6/2 B5/2 G6/2 F#6/2 E6/2 D6/2 | D#6/4 B5/4 F#5/4 B5/4';
const ALARM = 'E5/2 A#4/2 E5/2 A#4/2 F5/2 B4/2 F5/2 B4/2 | F#5/2 C5/2 F#5/2 C5/2 G5/2 C#5/2 G#5/2 D5/2 | E5+A#5/1 r/1 E5+A#5/1 r/1 r/4 E5+A#5/1 r/1 E5+A#5/1 r/1 r/4 | E5+A#5/1 r/1 E5+A#5/1 r/1 r/4 D#6/1 D6/1 C#6/1 C6/1 B5/1 A#5/1 A5/1 G#5/1';
const CREEP = "r/4 E4/2' r/2 F4/2' r/6 | r/4 F#4/2' r/2 G4/2' r/6 | G#4/2' r/2 A4/2' r/2 A#4/2' r/2 B4/2' r/2 | C5/1 C#5/1 D5/1 D#5/1 E5/1 F5/1 F#5/1 G5/1 G#5/1 A5/1 A#5/1 B5/1 C6/1 C#6/1 D6/1 D#6/1";

const [Em, B7, C, D, Am] = [[64, 67, 71], [63, 66, 71], [60, 64, 67], [62, 66, 69], [60, 64, 69]];
const FIGHT_ROOTS = [[40], [39], [40, 43], [45, 47]];
const HOPE_ROOTS = [[48], [50], [40, 43], [47, 47]];
/** The bass of the old games jumps up an octave now and then. */
const JUMPS = [0, 0, 12, 0, 0, 12, 0, 12];

/** The last enemy of a game from 1989. Only what the old sound chip could do: two pulses, a triangle, noise, and a few rough recordings. */
export const boss: TideSong = {
  id: 'boss',
  name: 'Final Boss',
  bpm: 168,
  seed: 61,
  gain: -19.5,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 24], last: [24, 32], end: [33, 35] },
  turn: { channel: 'one', make: (key) => pulse(key, 0.18, { width: 0.25, decay: 7 }) },
  channels: {
    one: { gain: 4.5, isTune: true, pan: -0.12, echo: { sixteenths: 3, back: 0.3, gain: 0.22 } },
    two: { gain: 4.5, pan: 0.3, echo: { sixteenths: 6, back: 0.25, gain: 0.15 } },
    triangle: { gain: 1 },
    noise: { gain: 1 },
    kick: { gain: 4.5 },
    snare: { gain: 9 },
    hit: { gain: 7.5, rooms: { room: 0.15 } },
  },
  write(s, isHalf) {
    const kicks = s.pool(1, () => crush(kick({ deep: 55, long: 0.18, click: 0.7, fall: 4 }), 16500, 7));
    const snares = s.pool(1, () => crush(snare({ tune: 210, long: 0.13, crack: 0.9 }), 16500, 6));
    const [short, long] = [s.pool(1, () => chipNoise(0.05, 26000, 60)), s.pool(1, () => chipNoise(0.16, 22000, 16))];
    const hit = (keys: number[]) => () => {
      const both = layer(chordOf((key) => brass(key, 0.16, { volume: 0.9, players: 2 }), keys, 0.9), strings(keys.map((key) => key + 12), 0.16, { players: 3 }), 0.5, 0.9);
      return both.map((side) => crush(side, 14000, 6)) as Stereo;
    };
    const tune = (from: number, text: string, width: number, up = 0, channel = 'one') =>
      s.notes(channel, from, text, ([key], seconds, { volume }) => pulse(key, seconds, { volume, width, vibrato: seconds > 0.3 ? 0.25 : 0, decay: 1.4 }), { up });
    const bass = (from: number, roots: number[][], up = 0) => roots.forEach((bar, i) => JUMPS.forEach((jump, k) => {
      const key = bar[Math.floor((k / 8) * bar.length)] + jump + up;
      s.put('triangle', from + i, k * 2, (sixteenths) => triangle(key, sixteenths(k % 2 ? 1.2 : 1.8), { volume: 0.9 }));
    }));
    const chords = (from: number, bars: number[][][], up = 0, volume = 0.6) => bars.forEach((bar, i) => {
      for (let step = 0; step < 16; step += 2) {
        const keys = bar[Math.floor((step / 16) * bar.length)].map((key) => key + up);
        s.put('two', from + i, step, (sixteenths) => pulse(keys, sixteenths(1.7), { volume: step % 4 ? volume * 0.8 : volume, width: 0.125, decay: 5 }));
      }
    });
    const drums = (bars: number[], isFast: boolean) => {
      if (isHalf) {
        s.beat('kick', bars, isFast ? 'X..x..x...xx..x.' : 'X.....x...x.....', kicks);
        s.beat('snare', bars, isFast ? '........X..o..oo' : '........X......o', snares);
      } else {
        s.beat('kick', bars, isFast ? 'X..xX.x.X..xX.x.' : 'X.....x.X.x.....', kicks);
        s.beat('snare', bars, isFast ? '....X..o....X.xo' : '....X.......X..o', snares);
      }
      s.beat('noise', bars, 'x.x.x.x.x.x.x.xx', short);
    };

    // The door shuts
    s.put('hit', 0, 0, hit([40, 46, 52]));
    s.notes('one', 0, ALARM, (keys, seconds) => pulse(keys, seconds, { decay: 6 }));
    s.put('triangle', 0, 0, (sixteenths) => triangle(40, sixteenths(30)));
    bass(2, [[40], [40]]);
    s.beat('kick', [2, 3], 'X...X...X...X...', kicks);
    s.beat('noise', 2, '..x...x...x...x.', short);
    s.beat('snare', 3, '........x.x.XXXX', snares);

    // The fight
    s.put('noise', 4, 0, long());
    tune(4, repeat(TUNE, 2), 0.5);
    tune(8, BELOW, 0.25, 0, 'two');
    chords(4, [[Em], [Em, B7], [Em], [Am, B7]], 0, 0.45);
    bass(4, [...FIGHT_ROOTS, ...FIGHT_ROOTS]);
    drums(range(4, 12), false);
    for (const bar of [4, 8]) s.put('hit', bar, 0, hit([40, 47, 52]), { volume: 0.9 });

    // Some hope
    s.put('noise', 12, 0, long());
    tune(12, `${HOPE} | ${MORE_HOPE}`, 0.25);
    chords(12, [[C], [D], [Em], [B7], [C], [D], [Em], [B7]]);
    bass(12, [...HOPE_ROOTS, ...HOPE_ROOTS]);
    drums(range(12, 19), true);
    s.beat('snare', 19, 'x.xxx.xxxxxxXXXX', snares);
    s.beat('kick', 19, 'X...X...X...X...', kicks);

    // The last heart beeps
    s.put('hit', 20, 0, hit([40, 46, 52]));
    for (const bar of range(20, 24)) for (const step of bar < 22 ? [0, 8] : [0, 4, 8, 12]) s.put('one', bar, step, (sixteenths) => pulse(88, sixteenths(1.1), { volume: 0.55, width: 0.5 }));
    s.notes('two', 20, CREEP, ([key], seconds, { volume }) => pulse(key, seconds, { volume, width: 0.125 }));
    s.beat('kick', [20, 21], 'x..x............', kicks);
    s.beat('kick', [22, 23], 'x..x....x..x....', kicks);
    s.put('triangle', 22, 0, (sixteenths) => triangle(40, sixteenths(30), { sweep: 4 }));
    s.beat('snare', 23, '........ooooxxxx', snares);

    // It has a second form
    for (const bar of [24, 28]) {
      s.put('noise', bar, 0, long());
      s.put('hit', bar, 0, hit([43, 50, 55]));
    }
    tune(24, `${TUNE} | ${MORE_HOPE}`, 0.5, 3);
    tune(24, BELOW, 0.25, 3, 'two');
    chords(28, [[C], [D], [Em], [B7]], 3, 0.65);
    bass(24, [...FIGHT_ROOTS, ...HOPE_ROOTS], 3);
    drums(range(24, 32), true);
    s.beat('noise', range(24, 32), '.o.o.o.o.o.o.o..', short);

    // You win
    tune(32, 'Bb5/2 r/2 Bb5/1 r/1 Bb5/1 r/1 Eb6/6 r/2 | C6/2 r/2 C6/1 r/1 C6/1 r/1 F6/4 A5/2 C6/2 | D6/12 r/4', 0.5);
    chords(32, [[[63, 67, 70]], [[65, 69, 72]], [[67, 71, 74]]]);
    s.notes('triangle', 32, 'Eb3/4 Bb2/4 Eb3/4 G3/4 | F3/4 C3/4 F3/4 A3/4 | G3/4 D3/4 G2/6 r/2', ([key], seconds) => triangle(key, seconds));
    s.beat('snare', [32, 33], 'X...x.x.X...x.xx', snares);
    s.beat('kick', [32, 33], 'X.......X.......', kicks);
    s.beat('snare', 34, 'X...............', snares);
    s.put('noise', 34, 0, long());
    s.put('hit', 34, 0, hit([43, 50, 55, 59]));
  },
};
