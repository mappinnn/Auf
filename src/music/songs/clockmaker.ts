import { noteAt, type Bar } from '../band';
import { barsOf, keyOf, range, read } from '../notation';
import type { TideSong } from '../song';
import { bothSides, chordOf, type Share, type Sound } from '../sounds/basics';
import { bell, musicBox, timpani } from '../sounds/bells';
import { crash, hat, kick, snare, swell, tick } from '../sounds/drums';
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
/** The strokes as chords, for turns that come in between. */
const HARMONY = read('D4+F4+A4/8 D4+G4+Bb4/4 C#4+E4+A4/4 | D4+F4+A4/8 D4+F4+Bb4/4 C#4+E4+A4/4 | D4+G4+Bb4/8 C4+E4+G4/8 | C4+F4+A4/8 Bb3+D4+F4/8 | Bb3+D4+G4/8 A3+C#4+G4/8 | A3+D4+F4/4 B3+D4+F4/4 A3+E4/4 A3+C#4+G4/4 | A3+D4+F4/4 A3+D4+F#4/4 Bb3+D4+G4/4 B3+D4+G#4/4 | A3+C#4+E4+A4/8 A3+D4+F4/8');
const [TOP, STRINGS, LEFT_HAND, ORGAN, PEDALS] = [TUNE, LOW, LEFT, CHORDS, FEET].map(read);
/** The tone on every beat, and the two below it. */
const BEATS = TOP.map((bar, i) => bar.flatMap(({ keys, long }) => Array<number>(long / 4).fill(keys[0])).map((top, beat) => {
  const [high, low] = UNDER[i][beat].split(' ').map(keyOf);
  return { top, high, low };
}));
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
    const ticks = clock(s, 'clock');
    const drums = (hits: number[][], long: number, volume: number) => {
      for (const [bar, step, key] of hits) s.put('timpani', bar, step, () => timpani(key, long), { volume });
    };

    // The clock
    s.put('bell', 0, 0, () => bell(62));
    for (const bar of range(0, 12)) ticks(bar, every(4), bar < 4 ? 1 : 0.6);
    s.notes('box', 0, barsOf(TUNE, 0, 4), ([key], _, { volume }) => musicBox(key, volume), { up: 12 });
    s.notes('pizzicato', 2, 'D3/4- r/4 A2/4- r/4 | A2/4- r/4 E3/2 F3/2 G3/2 E3/2', ([key], _, { volume }) => pizzicato(key, volume));

    // Somebody is playing
    s.sing('harpsichord', 4, TUNE);
    s.notes('pizzicato', 4, LOW, ([key], _, { volume }) => pizzicato(key, volume));
    s.notes('pizzicato', 11, "r/8 D3/2' A3/2' D4/2'! r/2", ([key], _, { volume }) => pizzicato(key, volume));

    // The chase upstairs
    s.notes('harpsichord', 12, RUN, ([key], long, { volume }) => harpsichord(key, long, volume));
    s.notes('left', 12, LEFT, ([key], long, { volume }) => harpsichord(key, long, volume));
    s.notes('strings', 12, STROKES, (keys, long, { volume }) => strings(keys, Math.max(long, 0.12), { volume, players: 3 }));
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
    s.sing('organ', 24, TUNE);
    s.beat('hat', range(24, 31), 'X.x.X.x.X.x.X.x.', s.pool(4, () => hat(0.04)));
    drums([[24, 0, 38], [25, 0, 45], [26, 0, 38], [27, 0, 45], [28, 0, 38], [28, 8, 43], [29, 0, 36], [30, 0, 38], [31, 0, 45], [31, 8, 38]], 0.5, 0.8);
    s.notes('choir', 28, 'F4+A4/8 G4+D5/8 | G4+C5/16 | A4+D5/4 r/4 A4+D5/8 | A4+C#5/8 A4+D5/8', (keys, long, { volume }) => choir(keys, long, { volume }));

    // The clock stops
    s.put('organ', 32, 0, (long) => chordOf((key) => organ(key, long(16) + 0.3), [50, 57, 62, 65, 69, 74], 0.95));
    s.put('pedal', 32, 0, (long) => organ(38, long(16) + 0.3));
    s.put('timpani', 32, 0, () => timpani(38, 1.4));
    s.put('kick', 32, 0, () => kick({ deep: 50, long: 0.24, click: 0.4 }));
  },
  scale: [2, 4, 5, 7, 9, 10, 1],
  leap: 1,
  open: 1.9,
  /** The machine runs on quietly, and every turn winds it: a chord, a low string and the clock. A trigger is a trill, as people write them for a harpsichord. */
  arrange(band) {
    const kicks = band.takes('kick', 3, () => kick({ deep: 50, long: 0.26, click: 0.45 }));
    const snares = band.takes('snare', 4, () => snare({ tune: 185, long: 0.2 }));
    const ticks = band.takes('tick', 1, () => tick(false));
    const tocks = band.takes('tock', 1, () => tick(true));
    const placeOf = ({ bar, part }: Bar) => bar - (part === 'groove' ? 4 : part === 'drop' ? 12 : 24);
    const strum = (keys: number[], seconds: number, volume = 0.95) => chordOf((key) => harpsichord(key, seconds, volume), keys, 0.95);
    return {
      back(bar) {
        const { part } = bar;
        const place = placeOf(bar);
        band.keep(['bell', 'crash', 'timpani'], 0.35);
        band.keep('clock', part === 'quiet' ? 0.42 : 0.36);
        if (part === 'quiet') {
          band.keep('box', 0.42);
          band.keep(['pedal', 'choir'], 1);
          return;
        }
        if (part === 'drop') {
          band.keep('harpsichord', 0.34);
          band.keep('left', 0.4);
          band.keep('strings', 0.2);
          return;
        }
        const up = part === 'last' ? 12 : 0;
        BEATS[place].forEach((beat, i) => [beat.top, beat.high, beat.low, beat.high].forEach((key, k) => {
          band.put('harpsichord', i * 4 + k, `spin ${key + up} ${!k}`, () => harpsichord(key + up, k ? 0.1 : 0.3, 0.8), { volume: (k ? 0.36 : 0.5) * (up ? 0.85 : 1) });
        }));
        if (part === 'groove') return band.keep('pizzicato', bar.bar === 11 ? 0.2 : 0.38);
        band.keep('choir', 1);
        band.keep('hat', 0.55);
        // The organ holds what it has until the next turn.
        for (let step = 0; step < 16; step += 4) {
          const [chord, [top], [foot]] = [ORGAN, TOP, PEDALS].map((notes) => noteAt(notes[place], step).keys);
          band.note('organ', step, 3.8, `chord ${chord}`, (long) => chordOf((key) => organ(key, long, { spit: 0 }), chord, 0.6), { volume: 0.3 });
          band.note('organ', step, 3.8, `top ${top}`, (long) => organ(top, long, { volume: 0.95, spit: 0 }), { volume: 0.42 });
          band.note('pedal', step, 3.8, `foot ${foot}`, (long) => organ(foot, long, { stops: PEDAL, spit: 0 }), { volume: 0.5 });
        }
      },
      turn(spot, bar) {
        const { step, role, trigger, isLast, free, key } = spot;
        const { part } = bar;
        const place = placeOf(bar);
        // Quick turns stay apart from each other, so each one can be heard.
        const long = free <= 2 ? free * 0.65 : Math.min(free * 0.94, 8);
        const isFast = trigger !== null && !isLast;
        const isBack = role === 'back' || isLast;
        band.keep(['bell', 'crash'], 1);
        band.keep('timpani', 0.9);
        band.put('box', step, `turn ${key}`, () => musicBox(key + 12, 0.8), { volume: 0.95 });
        ((bar.bar + bar.spots.indexOf(spot)) % 2 ? tocks : ticks)('clock', step, { volume: 1.1 });
        if (part === 'quiet') {
          const drum = role === 'back' ? 45 : 38;
          band.lead('box');
          band.put('timpani', step, `drum ${drum}`, () => timpani(drum, 0.6), { volume: 0.8 });
          band.put('pizzicato', step, `low ${key}`, () => pizzicato(key - 24, 0.9));
          if (role === 'down' && trigger === null) band.put('bell', step, 'bell', () => bell(74), { volume: 0.35 });
          return;
        }
        const [low] = noteAt((part === 'groove' ? STRINGS : part === 'drop' ? LEFT_HAND : PEDALS)[place], step).keys;
        if (part === 'groove') {
          const beat = BEATS[place][Math.min(3, Math.floor(step / 4))];
          const keys = trigger === null ? [beat.low, beat.high, key] : [key - 12, key];
          band.note('harpsichord', step, isFast ? 1.8 : Math.min(long, 4), `strum ${keys}`, (seconds) => strum(keys, seconds, 0.9), { volume: 1.15 });
          band.put('pizzicato', step, `string ${low}`, () => pizzicato(low, 0.95), { volume: 1.1 });
          band.put('timpani', step, `short drum ${low}`, () => timpani(low, 0.3), { volume: role === 'back' ? 0.45 : 0.75 });
          return;
        }
        if (isBack) snares('snare', step);
        else kicks('kick', step, { volume: 1.05 });
        if (isFast) snares('snare', step, { volume: 0.45 + 0.2 * trigger });
        else if (role === 'push') snares('snare', step, { volume: 0.55 });
        const drum = low < 36 ? low + 12 : low;
        band.put('timpani', step, `hard drum ${drum}`, () => timpani(drum, 0.35), { volume: isBack ? 0.5 : 0.8 });
        if (part === 'drop') {
          band.lead('harpsichord');
          const { keys } = noteAt(HARMONY[place], step);
          band.note('left', step, isFast ? 1.8 : Math.min(long, 3), `left ${low}`, (seconds) => strum([low, low + 12], seconds), { volume: 1.1 });
          band.note('harpsichord', step, isFast ? 1.8 : Math.min(long, 3), `right ${key}`, (seconds) => strum([key - 12, key], seconds), { volume: 1.1 });
          band.note('strings', step, isFast ? 1.4 : 1.8, `stroke ${keys}`, (seconds) => strings(keys, Math.max(seconds, 0.12), { volume: 0.95, players: 3 }));
          return;
        }
        const { keys: chord } = noteAt(ORGAN[place], step);
        const until = isFast ? 1.3 : Math.min(long, 4 - (step % 4));
        band.keep('hat', 1);
        band.note('organ', step, until, `hard chord ${chord}`, (seconds) => chordOf((one) => organ(one, seconds, { spit: 0.3 }), chord, 0.6), { volume: 0.75 });
        band.note('organ', step, until, `hard top ${key}`, (seconds) => organ(key, seconds, { volume: 0.95, spit: 0.3 }), { volume: 1.1 });
        band.note('pedal', step, until, `hard foot ${low}`, (seconds) => organ(low, seconds, { stops: PEDAL, spit: 0.2 }), { volume: 1.05 });
        band.note('harpsichord', step, 1.6, `high ${key}`, (seconds) => harpsichord(key + 12, seconds, 0.95), { volume: 0.8 });
      },
    };
  },
};
