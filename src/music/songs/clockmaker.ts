import { barsOf, keyOf, range, read } from '../notation';
import type { TideSong } from '../song';
import { bothSides, chordOf, type Share, type Sound } from '../sounds/basics';
import { bell, musicBox, timpani } from '../sounds/bells';
import { crash, hat, kick, snare, swell } from '../sounds/drums';
import { choir, organ, strings, type Stops } from '../sounds/players';
import { harpsichord, pizzicato } from '../sounds/plucked';
import { clock, every } from './riffs';

const TUNE = 'A5/4 F5/4 E5/4 D5/4 | C#5/4 E5/4 G5/4 Bb5/4 | A5/4 F5/4 E5/4 D5/4 | C#5/4 A4/4 E5/8 | F5/4 D5/4 Bb5/4 A5/4 | G5/4 E5/4 C6/4 Bb5/4 | A5/4 G#5/4 A5/4 F5/4 | E5/4 C#5/4 D5/8';
/** Two keys below every beat of the tune. */
const UNDER = [
  ['D5 A4', 'D5 A4', 'C#5 A4', 'A4 F4'],
  ['A4 E4', 'C#5 A4', 'E5 C#5', 'G5 E5'],
  ['D5 A4', 'D5 A4', 'C#5 A4', 'A4 F4'],
  ['A4 E4', 'E4 C#4', 'C#5 A4', 'C#5 A4'],
  ['D5 A4', 'A4 F4', 'G5 D5', 'F5 D5'],
  ['E5 C5', 'C5 G4', 'G5 E5', 'G5 E5'],
  ['F5 D5', 'F5 D5', 'F5 D5', 'D5 A4'],
  ['C#5 A4', 'A4 G4', 'A4 F4', 'F4 D4'],
];
const LOW = 'D3/4 A2/4 D3/4 F3/4 | A2/4 C#3/4 E3/4 G3/4 | F3/4 D3/4 A2/4 D3/4 | A2/4 A3/4 G3/4 E3/4 | D3/4 F3/4 G3/4 D3/4 | C3/4 E3/4 G3/4 C3/4 | D3/4 B2/4 D3/4 F3/4 | A2/4 A2/4 D3/8';
const RUN = [
  "D5/1 A4/1 D5/1 E5/1 F5/1 E5/1 D5/1 C#5/1 D5/2' A5/2' Bb5/2' C#5/2'",
  "D5/1 E5/1 F5/1 G5/1 A5/1 G5/1 F5/1 E5/1 F5/2' D5/2' E5/4",
  'G5/1 D5/1 G5/1 A5/1 Bb5/1 A5/1 G5/1 F5/1 E5/1 C5/1 E5/1 F5/1 G5/1 F5/1 E5/1 D5/1',
  'F5/1 C5/1 F5/1 G5/1 A5/1 G5/1 F5/1 E5/1 D5/1 Bb4/1 D5/1 E5/1 F5/1 E5/1 D5/1 C5/1',
  'Bb4/1 G4/1 Bb4/1 D5/1 G5/1 F5/1 E5/1 D5/1 E5/1 C#5/1 E5/1 G5/1 Bb5/1 A5/1 G5/1 E5/1',
  "F5/2' D5/2' G#5/2' B5/2' A5/2 A4/2 C#5/2 E5/2",
  'F5/1 D5/1 A4/1 D5/1 F#5/1 D5/1 A4/1 D5/1 G5/1 D5/1 Bb4/1 D5/1 G#5/1 F5/1 D5/1 F5/1',
  "A5/1 E5/1 C#5/1 E5/1 A5/1 G5/1 F5/1 E5/1 D5/2'! r/2 A4/2'! r/2",
].join(' | ');
const STROKES = [
  "D4+F4+A4/2'! r/2 D4+F4+A4/2' r/2 D4+G4+Bb4/2'! r/2 C#4+E4+A4/2' r/2",
  "D4+F4+A4/2'! r/2 D4+F4+A4/2' r/2 D4+F4+Bb4/2'! r/2 C#4+E4+A4/2' r/2",
  "D4+G4+Bb4/2'! D4+G4+Bb4/2' r/2 D4+G4+Bb4/2' C4+E4+G4/2'! C4+E4+G4/2' r/2 C4+E4+G4/2'",
  "C4+F4+A4/2'! C4+F4+A4/2' r/2 C4+F4+A4/2' Bb3+D4+F4/2'! Bb3+D4+F4/2' r/2 Bb3+D4+F4/2'",
  "Bb3+D4+G4/2'! Bb3+D4+G4/2' r/2 Bb3+D4+G4/2' A3+C#4+G4/2'! A3+C#4+G4/2' r/2 A3+C#4+G4/2'",
  "A3+D4+F4/2'! r/2 B3+D4+F4/2'! r/2 A3+E4/2'! r/2 A3+C#4+G4/2'! r/2",
  'A3+D4+F4/4 A3+D4+F#4/4 Bb3+D4+G4/4 B3+D4+G#4/4',
  "A3+C#4+E4+A4/6! r/2 A3+D4+F4/2'! r/2 A3+D4+F4/2'! r/2",
].join(' | ');
const LEFT = 'D3/4 D3/4 G2/4 A2/4 | D3/4 F3/4 Bb2/4 A2/4 | G2/4 G3/4 C3/4 C3/4 | F2/4 F3/4 Bb2/4 Bb2/4 | G2/4 G3/4 A2/4 A3/4 | D3/4 G#2/4 A2/4 A2/4 | D3/4 C3/4 Bb2/4 G#2/4 | A2/4 A2/4 D3/4 A2/4';
const CHORDS = [
  'D4+F4+A4+D5/4 D4+F4+A4/4 C#4+E4+A4/4 A3+D4+F4/4',
  'A3+C#4+E4+G4/4 C#4+E4+G4+A4/4 C#4+E4+G4+A4/4 C#4+E4+G4/4',
  'D4+F4+A4+D5/4 D4+F4+A4/4 C#4+E4+A4/4 A3+D4+F4/4',
  'A3+C#4+E4/4 A3+C#4+E4/4 A3+C#4+E4+A4/8',
  'A3+D4+F4+A4/4 A3+D4+F4/4 D4+G4+Bb4+D5/4 D4+F4+A4+D5/4',
  'C4+E4+G4+C5/4 C4+E4+G4/4 C4+E4+G4+C5/4 C4+E4+G4+C5/4',
  'D4+F4+A4+D5/4 D4+F4+G#4+B4/4 D4+F4+A4+D5/4 A3+D4+F4+A4/4',
  'A3+C#4+E4+A4/4 A3+C#4+E4+G4/4 A3+D4+F4+A4/8',
].join(' | ');
const FEET = 'D2/8 A1/4 D2/4 | A1/8 C#2/4 E2/4 | F2/8 A1/4 D2/4 | A1/8 G2/4 E2/4 | D2/8 G2/4 D2/4 | C2/8 E2/4 C2/4 | D2/4 B1/4 D2/4 F2/4 | A1/8 D2/8';
const PEDAL: Stops = [[1, 1], [2, 0.6], [4, 0.2]];
const DEEP: Stops = [[0.5, 1], [1, 0.8], [2, 0.3]];

/** Gets louder over the whole sound. */
function growing(sound: Sound, [from, to]: Share): Sound {
  for (const side of bothSides(sound)) for (let i = 0; i < side.length; i++) side[i] *= 0.15 + 0.85 * (from + ((to - from) * i) / side.length) ** 1.5;
  return sound;
}

/** A haunted house in D minor: a clock, a music box, a harpsichord that plays by itself, and an organ that wakes up. */
export const clockmaker: TideSong = {
  id: 'clockmaker',
  name: "The Clockmaker's Ghost",
  bpm: 134,
  seed: 57,
  gain: -18,
  loose: 0.003,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 24], last: [24, 32], end: [32, 33] },
  turn: { channel: 'box', make: (key) => musicBox(key + 12) },
  channels: {
    clock: { gain: 16, pan: 0.4, rooms: { hall: 0.12 } },
    box: { gain: 5, isTune: true, rooms: { hall: 0.35 }, echo: { sixteenths: 6, back: 0.3, gain: 0.15 } },
    harpsichord: { gain: 6, isTune: true, pan: -0.12, rooms: { hall: 0.2 } },
    left: { gain: 3.5, pan: 0.2, rooms: { hall: 0.2 } },
    pizzicato: { gain: 10.5, pan: 0.15, rooms: { hall: 0.28 } },
    organ: { gain: 1.5, isTune: true, rooms: { church: 0.3 } },
    pedal: { gain: 1.5, rooms: { church: 0.12 } },
    strings: { gain: 10.5, rooms: { hall: 0.25 } },
    choir: { gain: 1.5, rooms: { church: 0.35 } },
    bell: { gain: 9, pan: -0.3, rooms: { church: 0.3 } },
    timpani: { gain: 8, rooms: { hall: 0.25 } },
    kick: { gain: 6.5, rooms: { room: 0.1 } },
    snare: { gain: 9.5, rooms: { club: 0.25 } },
    hat: { gain: 5.5, pan: 0.25 },
    crash: { gain: -0.5, rooms: { hall: 0.15 } },
  },
  write(s) {
    const [kicks, snares, hats] = [s.pool(3, () => kick({ deep: 50, long: 0.24, click: 0.4 })), s.pool(4, () => snare({ tune: 185, long: 0.2 })), s.pool(4, () => hat(0.04))];
    const ticks = clock(s, 'clock');
    const beats = read(TUNE).map((bar) => bar.flatMap(({ keys, long }) => Array<number>(long / 4).fill(keys[0])));
    /** The tune on top, and sixteenths that never stop below it. */
    const spin = (from: number, up = 0, volume = 1) => beats.forEach((bar, i) => bar.forEach((top, beat) => {
      const [high, low] = UNDER[i][beat].split(' ').map(keyOf);
      [top, high, low, high].forEach((key, k) => s.put('harpsichord', from + i, beat * 4 + k, () => harpsichord(key + up, k ? 0.1 : 0.3, k ? 0.5 : 0.95), { volume }));
    }));
    const drums = (hits: number[][], long: number, volume: number) => {
      for (const [bar, step, key] of hits) s.put('timpani', bar, step, () => timpani(key, long), { volume });
    };

    // The clock
    s.put('bell', 0, 0, () => bell(62));
    for (const bar of range(0, 12)) ticks(bar, every(4), bar < 4 ? 1 : 0.6);
    s.notes('box', 0, barsOf(TUNE, 0, 4), ([key], _, { volume }) => musicBox(key, volume), { up: 12 });
    s.notes('pizzicato', 2, 'D3/4- r/4 A2/4- r/4 | A2/4- r/4 E3/2 F3/2 G3/2 E3/2', ([key], _, { volume }) => pizzicato(key, volume));

    // Somebody is playing
    spin(4);
    s.sing('harpsichord', 4, TUNE);
    s.notes('pizzicato', 4, LOW, ([key], _, { volume }) => pizzicato(key, volume));
    s.notes('pizzicato', 11, "r/8 D3/2' A3/2' D4/2'! r/2", ([key], _, { volume }) => pizzicato(key, volume));

    // The chase upstairs
    s.notes('harpsichord', 12, RUN, ([key], long, { volume }) => harpsichord(key, long, volume));
    s.notes('left', 12, LEFT, ([key], long, { volume }) => harpsichord(key, long, volume));
    s.notes('strings', 12, STROKES, (keys, long, { volume }) => strings(keys, Math.max(long, 0.12), { volume, players: 3 }));
    s.beat('kick', range(12, 16), 'x.......x.......', kicks);
    s.beat('kick', range(16, 20), 'X...x...X...x...', kicks);
    s.beat('snare', range(16, 19), '....x.......x...', snares);
    drums([[12, 0, 38], [16, 0, 43], [17, 8, 45], [18, 0, 38], [18, 4, 36], [18, 8, 46], [18, 12, 44], [19, 0, 45], [19, 8, 38], [19, 12, 38]], 0.35, 0.9);

    // It wakes up
    s.put('bell', 20, 0, () => bell(62));
    ticks(20, every(4), 1);
    ticks(21, every(4), 1);
    ticks(22, [0, 5, 10.5], 0.9);
    ticks(23, [0, 7], 0.7);
    s.notes('box', 20, 'A5/4 F5/4 E5/4 D5/4 | C#5/5 E5/5 G5/6 | G#5/16-', ([key], _, { volume }) => musicBox(key, volume), { up: 12 });
    s.sweep('pedal', 21, 0, 44, (long, share) => growing(organ(38, long, { stops: DEEP, spit: 0 }), share));
    s.notes('choir', 22, 'D4+Eb4/16- | D4+Eb4+G#4+A4/11! r/5', (keys, long, { volume }) => choir(keys, long, { volume, vowel: 'oo', attack: long * 0.7 }), { gap: 1 });
    s.put('crash', 23, 0, (long) => swell(long(12)), { volume: 0.8 });

    // The organ
    for (const bar of [24, 28, 32]) s.put('crash', bar, 0, () => crash(0.9));
    s.notes('organ', 24, CHORDS, (keys, long) => chordOf((key) => organ(key, long, { spit: 0.1 }), keys, 0.6), { volume: 0.62, gap: 0.96 });
    s.notes('organ', 24, TUNE, ([key], long) => organ(key, long, { volume: 0.95 }), { gap: 0.95 });
    s.notes('pedal', 24, FEET, ([key], long) => organ(key, long, { stops: PEDAL, spit: 0.1 }));
    spin(24, 12, 0.8);
    s.beat('kick', range(24, 31), 'X.....x.X.x.....', kicks);
    s.beat('snare', range(24, 31), '....X..o....X..o', snares);
    s.beat('hat', range(24, 31), 'X.x.X.x.X.x.X.x.', hats);
    s.beat('kick', 31, 'X.....x.X...X...', kicks);
    s.beat('snare', 31, '....X...X.XXX...', snares);
    drums([[24, 0, 38], [25, 0, 45], [26, 0, 38], [27, 0, 45], [28, 0, 38], [28, 8, 43], [29, 0, 36], [30, 0, 38], [31, 0, 45], [31, 8, 38]], 0.5, 0.8);
    s.notes('choir', 28, 'F4+A4/8 G4+D5/8 | G4+C5/16 | A4+D5/4 r/4 A4+D5/8 | A4+C#5/8 A4+D5/8', (keys, long, { volume }) => choir(keys, long, { volume }));

    // The clock stops
    s.put('organ', 32, 0, (long) => chordOf((key) => organ(key, long(16) + 0.3), [50, 57, 62, 65, 69, 74], 0.95));
    s.put('pedal', 32, 0, (long) => organ(38, long(16) + 0.3));
    s.put('timpani', 32, 0, () => timpani(38, 1.4));
    s.put('kick', 32, 0, kicks());
  },
};
