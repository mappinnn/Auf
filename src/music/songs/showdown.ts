import { range } from '../notation';
import type { TideSong } from '../song';
import { chordOf } from '../sounds/basics';
import { anvil, bell, timpani } from '../sounds/bells';
import { crash, kick, snare, whip } from '../sounds/drums';
import { brass, choir, harmonica, strings, trumpet, whistle } from '../sounds/players';
import { bassGuitar, mutedGuitar, twang } from '../sounds/plucked';
import { wind } from '../sounds/synths';
import { clock, every } from './riffs';

const TUNE = 'E5/6 B4/2 E5/4 G5/4 | F#5/6 D5/2 B4/8 | C5/6 D5/2 E5/4 C5/4 | B4/12 r/4 | E5/6 B4/2 E5/4 G5/4 | A5/6 G5/2 F#5/4 D5/4 | G5/4 F#5/4 E5/4 D#5/4 | E5/12 r/4';
const SECOND = 'E5/6 B4/2 E5/4 G5/4 | A5/6 G5/2 F#5/4 D5/4 | G5/4 F#5/4 E5/4 D#5/4 | E5/12 r/4';
const OTHER = 'G4/6 A4/2 B4/4 D5/4 | C5/6 B4/2 A4/8 | B4/6 C5/2 D5/4 F#5/4 | E5/12 r/4 | C5/6 D5/2 E5/4 G5/4 | F#5/6 E5/2 D5/4 A4/4 | B4/4 C5/4 B4/4 A4/4 | B4/12 r/4';
const GALLOP = 'X.oox.ooX.oox.oo';
const HARD: Record<string, number> = { X: 1, x: 0.85, o: 0.6 };
/** The roots, a bar each or half a bar. */
const HOME = [[40], [50], [48, 45], [47], [40], [50], [48, 47], [40]];
const AWAY = [[43], [45], [47], [40], [48], [50], [40], [47]];
/** Seconds between the rush of air and the crack of the whip. */
const CRACK = 0.17;

/** A western in E minor: whistling, galloping guitars, a bell, and two people who look at each other for far too long. */
export const showdown: TideSong = {
  id: 'showdown',
  name: 'Showdown at Slot Four',
  bpm: 150,
  seed: 33,
  gain: -19.5,
  loose: 0.005,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 26], last: [26, 34], end: [34, 35] },
  channels: {
    left: { gain: 4.5, pan: -0.45, rooms: { spring: 0.1 } },
    right: { gain: 4.5, pan: 0.45, rooms: { spring: 0.1 } },
    bass: { gain: 2 },
    twang: { gain: 4, isTune: true, rooms: { spring: 0.32, canyon: 0.1 } },
    strum: { gain: 5.5, rooms: { spring: 0.14 } },
    whistle: { gain: -0.5, isTune: true, rooms: { canyon: 0.3 } },
    harmonica: { gain: 0.5, isTune: true, pan: 0.15, rooms: { canyon: 0.35 } },
    trumpet: { gain: 1.5, isTune: true, pan: 0.05, rooms: { canyon: 0.22 } },
    choir: { gain: 3, rooms: { hall: 0.4 } },
    strings: { gain: 5.5, rooms: { hall: 0.3 } },
    bell: { gain: 10, pan: -0.2, rooms: { church: 0.3 } },
    snare: { gain: 7.5, pan: 0.1, rooms: { club: 0.25 } },
    kick: { gain: 3.5 },
    whip: { gain: 13.5, pan: 0.3, rooms: { canyon: 0.4 } },
    anvil: { gain: 4.5, pan: -0.35, rooms: { club: 0.3 } },
    timpani: { gain: 6.5, rooms: { hall: 0.25 } },
    tick: { gain: 13.5, pan: 0.35, rooms: { plate: 0.15 } },
    wind: { gain: 6.5 },
    crash: { gain: -0.5, rooms: { hall: 0.2 } },
  },
  write(s) {
    const ticks = clock(s);
    const people = (from: number, text: string, vowel: 'oh' | 'ah', up = 0) => s.notes('choir', from, text, (keys, long, { volume }) => choir(keys, long, { volume, vowel }), { up, gap: 1 });

    // An empty street
    s.sweep('wind', 0, 0, 80, wind);
    for (const bar of [0, 2, 20, 22]) s.put('bell', bar, 0, () => bell(64), { volume: bar === 22 ? 0.8 : 1 });
    s.notes('twang', 0, 'r/8 E3/2 B3/2 E4/2 F#4/2 | G4/10! F#4/2 E4/4 | r/8 E3/2 B3/2 E4/2 F#4/2 | A#4/8! B4/8', ([key], long, { volume }) => twang(key, long * 1.6, { volume, arm: 0.25 }));
    s.put('whip', 3, 12, whip);

    // Somebody whistles
    s.line('whistle', 4, TUNE, whistle, { gap: 0.98 });
    s.notes('twang', 7, 'r/4 B2/2 D#3/2 F#3/2 A3/2 B3/4', ([key], long, { volume }) => twang(key, long * 1.5, { volume }));
    s.notes('twang', 11, 'r/4 E3/2 G3/2 F#3/2 E3/2 D3/4', ([key], long, { volume }) => twang(key, long * 1.5, { volume }));

    // They ride out
    s.put('crash', 12, 0, () => crash());
    s.notes('twang', 12, OTHER, ([key], long, { volume }) => twang(key, long * 1.1, { volume, arm: 0.3 }), { up: -12, gap: 1 });
    people(12, 'G3+B3+D4/16 | A3+C4+E4/16 | B3+D4+F#4/16 | G3+B3+E4/16 | G3+C4+E4/16 | A3+D4+F#4/16 | G3+B3+E4/16 | B3+D#4+F#4/14 r/2', 'oh');
    s.notes('trumpet', 18, 'r/8 E5/4 C5/4 | D#5/4 F#5/4 B5/4! r/4', ([key], long, { volume }) => brass(key, long, { volume, players: 1, vibrato: 0.25 }));

    // Nobody moves
    s.put('timpani', 20, 0, () => timpani(40, 1.6));
    s.sweep('wind', 20, 0, 96, wind);
    for (const bar of range(20, 25)) ticks(bar, every(bar < 23 ? 8 : 4));
    s.line('harmonica', 20, 'r/8 B4/4 C5/4~ | B4/14 r/2 | r/8 B4/4 F5/4~ | E5/14 r/2', harmonica);
    s.notes('strings', 23, 'E3+F3/16- | E3+F3+A#3/16 | E3+F3+A#3+E4+F4/11! r/5', (keys, long, { volume }) => strings(keys, long, { volume, isShort: false, attack: long * 0.8 }), { gap: 1 });
    for (const step of range(0, 11)) s.put('timpani', 25, step, () => timpani(40, 0.3), { volume: 0.25 + step * 0.07 });
    s.put('whip', 25, 13.4, whip, { volume: 1.3, isExact: true });

    // Draw!
    s.put('crash', 26, 0, () => crash(0.9));
    s.put('crash', 30, 0, () => crash());
    s.line('trumpet', 26, TUNE, trumpet, { up: 2 });
    s.line('whistle', 30, SECOND, whistle, { up: 14, volume: 0.6 });
    people(26, 'G3+B3+E4/16! | A3+D4+F#4/16 | G3+C4+E4/8 A3+C4+E4/8 | B3+D#4+F#4/16 | G3+B3+E4/16! | A3+D4+F#4/16 | G3+C4+E4/8 B3+E4+F#4/4 B3+D#4+F#4/4 | G3+B3+E4/12 r/4', 'ah', 2);
    s.notes(
      'strings',
      26,
      'E4/2 G4/2 B4/2 G4/2 E4/2 G4/2 B4/2 G4/2 | D4/2 F#4/2 A4/2 F#4/2 D4/2 F#4/2 A4/2 F#4/2 | C4/2 E4/2 G4/2 E4/2 C4/2 E4/2 A4/2 E4/2 | B3/2 D#4/2 F#4/2 D#4/2 A4/2 F#4/2 D#4/2 B3/2 | E4/2 G4/2 B4/2 G4/2 E4/2 G4/2 B4/2 G4/2 | D4/2 F#4/2 A4/2 F#4/2 D4/2 F#4/2 A4/2 F#4/2 | C4/2 E4/2 G4/2 E4/2 B3/2 E4/2 D#4/2 F#4/2 | B4/2 G4/2 E4/2 B3/2 E4/4 r/4',
      (keys, long, { volume }) => strings(keys, long, { volume }),
      { up: 2 },
    );
    for (const [bar, key] of [[26, 42], [28, 38], [29, 37], [30, 42], [32, 38], [33, 42]]) s.put('timpani', bar, 0, () => timpani(key, 0.8), { volume: 0.9 });
    s.put('whip', 33, 9.4, whip);

    // One is left
    s.put('kick', 34, 0, () => kick({ deep: 55, long: 0.2, click: 0.25 }));
    s.notes('twang', 34, 'F#2+C#3+F#3+A3/16!', (keys, long, { volume }) => chordOf((key) => twang(key, long * 1.4, { volume, arm: 0.2 }), keys, volume));
    s.put('bell', 34, 0, () => bell(66));
    s.line('whistle', 34, 'r/4 C#5/2 F#5/2 A5/8 | G#5/2~ F#5/10 r/4', whistle, { volume: 0.8 });
  },
  scale: [4, 6, 7, 9, 11, 0, 2],
  leap: 2,
  open: 1.15,
  /** The horses gallop on quietly. Every turn is a hard strum, and a trigger is three of them with a whip at its end. */
  arrange(band) {
    const kicks = band.takes('kick', 2, () => kick({ deep: 52, long: 0.24, click: 0.5 }));
    const snares = band.takes('snare', 4, () => snare({ tune: 215, long: 0.13, wires: 1.2, crack: 0.8 }));
    const anvils = band.takes('anvil', 2, anvil);
    const rootAt = (bar: number, step: number) => {
      const row = bar < 12 ? HOME[bar - 4] : bar < 20 ? AWAY[bar - 12] : bar < 26 ? [40] : HOME[bar - 26].map((key) => key + 2);
      return row[Math.floor((step / 16) * row.length)];
    };
    return {
      back({ bar, part }) {
        const isQuiet = part === 'quiet';
        const isFull = part === 'drop' || part === 'last';
        band.keep(['wind', 'whistle', 'harmonica', 'choir', 'whip'], 1);
        band.keep('strings', isQuiet ? 0.9 : 0.55);
        band.keep('trumpet', 0.85);
        band.keep('tick', 0.55);
        band.keep(['bell', 'crash'], 0.3);
        band.keep('timpani', 0.4);
        band.keep('twang', 0.72);
        if (isQuiet) return;
        [...GALLOP].forEach((letter, step) => {
          if (letter === '.') return;
          const volume = HARD[letter] * (isFull ? 0.62 : 0.54);
          const root = rootAt(bar, step);
          const take = (bar * 5 + step) % 3;
          band.put('left', step, `chug ${root} ${take}`, () => mutedGuitar(root), { volume });
          band.put('right', step, `chug ${root + 7} ${take}`, () => mutedGuitar(root + 7), { volume });
          if (step % 4 === 0) band.put('bass', step, `walk ${root} ${step % 8}`, () => bassGuitar((step % 8 ? root - 5 : root) - (root > 47 ? 12 : 0), 0.2, 0.7), { volume: 0.55 });
        });
        if (isFull) [...'o.oo..ooo.oo..oo'].forEach((letter, step) => letter === 'o' && snares('snare', step, { volume: 0.26 }));
      },
      turn({ step, role, trigger, isLast, isFirst, free, key }, { bar, part }) {
        const isQuiet = part === 'quiet';
        const isFull = part === 'drop' || part === 'last';
        if (!isQuiet) band.keep('strings', 1);
        band.keep(['tick', 'bell', 'crash'], 1);
        band.lead('twang');
        const root = rootAt(bar, step);
        const low = root > 47 ? root - 12 : root;
        const isHard = trigger === null || isLast;
        // Quick turns stay apart from each other, so each one can be heard.
        const long = free <= 2 ? free * 0.65 : Math.min(free * 0.9, 6);
        const loud = role === 'push' && trigger === null ? 0.96 : 1;
        band.note('twang', step, isHard ? Math.min(long, 4) : 1.4, `turn ${key}`, (seconds) => twang(key, seconds, { volume: 0.9 }), { volume: loud });
        if (isQuiet) {
          const drum = role === 'back' ? 45 : 40;
          band.put('timpani', step, `drum ${drum}`, () => timpani(drum, 0.5), { volume: 0.95 });
          band.put('left', step, `chug ${low} 0`, () => mutedGuitar(low), { volume: 0.9 });
          if (role === 'back' || isLast) anvils('anvil', step, { volume: 0.6 });
          return;
        }
        band.note('strum', step, isHard ? Math.min(long, 5) : 1.3, `strum ${root}`, (seconds) => chordOf((one) => twang(one, seconds, { volume: 0.95 }), [root, root + 7, root + 12], 0.9), { volume: loud, pan: trigger === null ? 0 : (trigger - 1) * 0.35 });
        band.note('bass', step, Math.min(long, 4), `bass ${low}`, (seconds) => bassGuitar(low, seconds, 0.95), { volume: 1.05 });
        if (role === 'back' && trigger === null) {
          snares('snare', step, { volume: isFull ? 1.05 : 0.75 });
          if (!isFull) anvils('anvil', step, { volume: 0.75 });
        } else kicks('kick', step, { volume: 1.15 });
        if (trigger !== null) snares('snare', step, { volume: 0.6 + 0.2 * trigger });
        else if (role === 'push') snares('snare', step, { volume: 0.5 });
        // The third shot hits.
        if (isLast) band.put('whip', step, 'whip', whip, { volume: 0.55, late: -CRACK });
        if (isFirst && isFull) band.put('timpani', step, `drum ${low}`, () => timpani(low, 0.8), { volume: 0.9 });
      },
    };
  },
};
