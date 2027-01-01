import type { Bar } from '../band';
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
const FIGHT_CHORDS = [[Em], [Em, B7], [Em], [Am, B7]];
const FIGHT_ROOTS = [[40], [39], [40, 43], [45, 47]];
const HOPE_CHORDS = [[C], [D], [Em], [B7]];
const HOPE_ROOTS = [[48], [50], [40, 43], [47, 47]];
/** The bass of the old games jumps up an octave now and then. */
const JUMPS = [0, 0, 12, 0, 0, 12, 0, 12];

const kickSample = () => crush(kick({ deep: 55, long: 0.18, click: 0.7, fall: 4 }), 16500, 7);
const snareSample = () => crush(snare({ tune: 210, long: 0.13, crack: 0.9 }), 16500, 6);
const shortNoise = () => chipNoise(0.05, 26000, 60);
const longNoise = () => chipNoise(0.16, 22000, 16);
/** A whole orchestra in a few kilobytes. */
const hit = (keys: number[]) => () => {
  const both = layer(chordOf((key) => brass(key, 0.16, { volume: 0.9, players: 2 }), keys, 0.9), strings(keys.map((key) => key + 12), 0.16, { players: 3 }), 0.5, 0.9);
  return both.map((side) => crush(side, 14000, 6)) as Stereo;
};

/** The last enemy of a game from 1989. Only what the old sound chip could do: two pulses, a triangle, noise, and a few rough recordings. */
export const boss: TideSong = {
  id: 'boss',
  name: 'Final Boss',
  bpm: 168,
  seed: 61,
  gain: -19.5,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 24], last: [24, 32], end: [33, 35] },
  channels: {
    one: { gain: 4.5, isTune: true, pan: -0.12, echo: { sixteenths: 3, back: 0.3, gain: 0.22 } },
    two: { gain: 4.5, pan: 0.3, echo: { sixteenths: 6, back: 0.25, gain: 0.15 } },
    coin: { gain: 5, isTune: true, pan: 0.12, echo: { sixteenths: 3, back: 0.3, gain: 0.18 } },
    triangle: { gain: 1 },
    noise: { gain: 1 },
    kick: { gain: 4.5 },
    snare: { gain: 9 },
    hit: { gain: 7.5, rooms: { room: 0.15 } },
  },
  write(s) {
    const [kicks, snares, short, long] = [kickSample, snareSample, shortNoise, longNoise].map((make) => s.pool(1, make));
    const tune = (from: number, text: string, width: number, up = 0, channel = 'one') =>
      s.notes(channel, from, text, ([key], seconds, { volume }) => pulse(key, seconds, { volume, width, vibrato: seconds > 0.3 ? 0.25 : 0, decay: 1.4 }), { up });

    // The door shuts
    s.put('hit', 0, 0, hit([40, 46, 52]));
    s.notes('one', 0, ALARM, (keys, seconds) => pulse(keys, seconds, { decay: 6 }));
    s.put('triangle', 0, 0, (sixteenths) => triangle(40, sixteenths(30)));
    for (const bar of [2, 3]) JUMPS.forEach((jump, i) => s.put('triangle', bar, i * 2, (sixteenths) => triangle(40 + jump, sixteenths(i % 2 ? 1.2 : 1.8), { volume: 0.9 })));
    s.beat('kick', [2, 3], 'X...X...X...X...', kicks);
    s.beat('noise', 2, '..x...x...x...x.', short);
    s.beat('snare', 3, '........x.x.XXXX', snares);

    // The fight
    s.put('noise', 4, 0, long());
    tune(4, repeat(TUNE, 2), 0.5);
    tune(8, BELOW, 0.25, 0, 'two');
    s.beat('noise', range(4, 19), 'x.x.x.x.x.x.x.xx', short);
    for (const bar of [4, 8]) s.put('hit', bar, 0, hit([40, 47, 52]), { volume: 0.9 });

    // Some hope
    s.put('noise', 12, 0, long());
    tune(12, `${HOPE} | ${MORE_HOPE}`, 0.25);

    // The last heart beeps
    s.put('hit', 20, 0, hit([40, 46, 52]));
    s.notes('two', 20, CREEP, ([key], seconds, { volume }) => pulse(key, seconds, { volume, width: 0.125 }));
    s.put('triangle', 22, 0, (sixteenths) => triangle(40, sixteenths(30), { sweep: 4 }));

    // It has a second form
    for (const bar of [24, 28]) {
      s.put('noise', bar, 0, long());
      s.put('hit', bar, 0, hit([43, 50, 55]));
    }
    tune(24, `${TUNE} | ${MORE_HOPE}`, 0.5, 3);
    tune(24, BELOW, 0.25, 3, 'two');
    s.beat('noise', range(24, 32), 'xoxoxoxoxoxoxoxx', short);

    // You win
    tune(32, 'Bb5/2 r/2 Bb5/1 r/1 Bb5/1 r/1 Eb6/6 r/2 | C6/2 r/2 C6/1 r/1 C6/1 r/1 F6/4 A5/2 C6/2 | D6/12 r/4', 0.5);
    [[63, 67, 70], [65, 69, 72], [67, 71, 74]].forEach((chord, i) => {
      for (const step of range(0, 8)) s.put('two', 32 + i, step * 2, (sixteenths) => pulse(chord, sixteenths(1.7), { volume: step % 2 ? 0.48 : 0.6, width: 0.125, decay: 5 }));
    });
    s.notes('triangle', 32, 'Eb3/4 Bb2/4 Eb3/4 G3/4 | F3/4 C3/4 F3/4 A3/4 | G3/4 D3/4 G2/6 r/2', ([key], seconds) => triangle(key, seconds));
    s.beat('snare', [32, 33], 'X...x.x.X...x.xx', snares);
    s.beat('kick', [32, 33], 'X.......X.......', kicks);
    s.beat('snare', 34, 'X...............', snares);
    s.put('noise', 34, 0, long());
    s.put('hit', 34, 0, hit([43, 50, 55, 59]));
  },
  scale: [4, 6, 7, 9, 11, 0, 2],
  leap: 2,
  open: 1.45,
  /** Every turn is a hit in the old game: the chip begins its tone anew, the drum sample plays and the bass drops. A trigger sounds like a coin. */
  arrange(band) {
    const kicks = band.takes('kick', 1, kickSample);
    const snares = band.takes('snare', 1, snareSample);
    const isHope = ({ bar, part }: Bar) => part === 'drop' || (part === 'last' && bar >= 28);
    const at = <T>(list: T[], step: number) => list[Math.floor((step / 16) * list.length)];
    const upIn = ({ part }: Bar) => (part === 'last' ? 3 : 0);
    const rootAt = (bar: Bar, step: number) => (bar.part === 'quiet' ? 40 : at((isHope(bar) ? HOPE_ROOTS : FIGHT_ROOTS)[bar.bar % 4], step) + upIn(bar));
    const chordAt = (bar: Bar, step: number) => (bar.part === 'quiet' ? [64, 65, 70] : at((isHope(bar) ? HOPE_CHORDS : FIGHT_CHORDS)[bar.bar % 4], step).map((key) => key + upIn(bar)));
    return {
      back(bar) {
        band.keep('noise', 0.5);
        if (bar.part === 'quiet') {
          band.keep('two', 0.55);
          band.keep('triangle', 0.6);
          return;
        }
        band.keep('one', 0.8);
        JUMPS.forEach((jump, i) => {
          const [key, chord] = [rootAt(bar, i * 2) + jump, chordAt(bar, i * 2)];
          band.note('triangle', i * 2, i % 2 ? 1.2 : 1.8, `bass ${key}`, (seconds) => triangle(key, seconds, { volume: 0.9 }), { volume: 0.68 });
          band.note('two', i * 2, 1.7, `chord ${chord}`, (seconds) => pulse(chord, seconds, { volume: 0.8, width: 0.125, decay: 5 }), { volume: i % 2 ? 0.44 : 0.52 });
        });
      },
      turn({ step, role, trigger, isLast, isFirst, free, key }, bar) {
        const isQuiet = bar.part === 'quiet';
        const root = rootAt(bar, step);
        const until = free <= bar.hop / 2 ? free * 0.65 : Math.min(free * 0.9, bar.hop * 1.5, 8);
        const tone = trigger === null ? Math.min(until, 4) : isLast ? 4 : free * 0.8;
        band.keep(['noise', 'hit'], 1);
        if (isQuiet) {
          // One heart is left, and it beeps with every turn.
          band.note('one', step, 1.4, 'heart', (seconds) => pulse(88, seconds, { volume: 0.8, width: 0.5 }), { volume: 0.9 });
          band.note('one', step, tone, `soft ${key}`, (seconds) => pulse(key, seconds, { volume: 0.8, width: 0.25, decay: 5 }), { volume: 0.9 });
        } else {
          const [width, chord] = [trigger === null ? 0.5 : 0.25, chordAt(bar, step)];
          band.lead('one');
          band.note('one', step, tone, `turn ${key} ${width}`, (seconds) => pulse(key, seconds, { volume: 0.95, width, vibrato: seconds > 0.3 ? 0.25 : 0, decay: 1.8 }), { volume: 1.05 });
          band.note('two', step, tone, `below ${key} ${chord}`, (seconds) => pulse([key - 12, ...chord], seconds, { volume: 0.9, width: 0.25, decay: 6 }), { volume: 0.8 });
        }
        if (trigger !== null) band.note('coin', step, isLast ? 5 : free * 0.85, `coin ${key} ${isLast}`, (seconds) => pulse(key + 12, seconds, { volume: 0.8, width: 0.125, decay: isLast ? 5 : 2 }), { volume: 0.85 });
        band.note('triangle', step, Math.min(until, 6), `drop ${root} ${trigger === null}`, (seconds) => triangle(root, seconds, { volume: 0.95, sweep: trigger === null ? 0 : -8 }), { volume: 1.05 });
        const isBack = role === 'back' || isLast;
        if (isBack) snares('snare', step, { volume: isQuiet ? 0.6 : 1.1 });
        if (!isBack || isQuiet) kicks('kick', step, { volume: 1.15 });
        if ((trigger !== null && !isLast) || role === 'push') snares('snare', step, { volume: 0.5 });
        if (isBack || isFirst) band.put('noise', step, 'long', longNoise, { volume: 0.7 });
        else band.put('noise', step, 'short', shortNoise, { volume: 0.7 });
        if (isFirst) band.put('hit', step, `hit ${root}`, hit([root, root + 7, root + 12]), { volume: 0.95 });
      },
    };
  },
};
