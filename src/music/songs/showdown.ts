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
const HARD: Record<string, number> = { X: 1, x: 0.8, o: 0.45 };
/** The roots, a bar each or half a bar. */
const HOME = [[40], [50], [48, 45], [47], [40], [50], [48, 47], [40]];
const AWAY = [[43], [45], [47], [40], [48], [50], [40], [47]];

/** A western in E minor: whistling, galloping guitars, a bell, and two people who look at each other for far too long. */
export const showdown: TideSong = {
  id: 'showdown',
  name: 'Showdown at Slot Four',
  bpm: 150,
  seed: 33,
  gain: -19.5,
  loose: 0.005,
  parts: { intro: [0, 4], groove: [4, 12], drop: [12, 20], quiet: [20, 26], last: [26, 34], end: [34, 35] },
  turn: { channel: 'twang', make: (key) => twang(key, 0.22) },
  channels: {
    left: { gain: 4.5, pan: -0.45, rooms: { spring: 0.1 } },
    right: { gain: 4.5, pan: 0.45, rooms: { spring: 0.1 } },
    bass: { gain: 2 },
    twang: { gain: 4, isTune: true, rooms: { spring: 0.32, canyon: 0.1 } },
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
    const [snares, kicks, anvils] = [s.pool(5, () => snare({ tune: 215, long: 0.11, wires: 1.2 })), s.pool(2, () => kick({ deep: 55, long: 0.2, click: 0.25 })), s.pool(2, anvil)];
    const ticks = clock(s);
    const guitars = new Map<number, ReturnType<typeof s.pool>>();
    const guitar = (key: number) => {
      const takes = guitars.get(key) ?? s.pool(3, () => mutedGuitar(key));
      guitars.set(key, takes);
      return takes();
    };
    /** The guitars gallop on the roots, and the bass walks below them. */
    const ride = (from: number, roots: number[][], up = 0) => roots.forEach((bar, i) => {
      for (let step = 0; step < 16; step++) {
        const root = bar[Math.floor((step / 16) * bar.length)] + up;
        const volume = HARD[GALLOP[step]];
        if (volume) {
          s.put('left', from + i, step, guitar(root), { volume });
          s.put('right', from + i, step, guitar(root + 7), { volume });
        }
        if (step % 4 === 0) s.put('bass', from + i, step, () => bassGuitar((step % 8 ? root - 5 : root) - (root - up > 47 ? 12 : 0), 0.2, step % 8 ? 0.65 : 0.85));
      }
    });
    const train = (bars: number[]) => {
      s.beat('snare', bars, 'o.ooX.ooo.ooX.oo', snares);
      s.beat('kick', bars, 'X.......X.......', kicks);
    };
    const people = (from: number, text: string, vowel: 'oh' | 'ah', up = 0) => s.notes('choir', from, text, (keys, long, { volume }) => choir(keys, long, { volume, vowel }), { up, gap: 1 });

    // An empty street
    s.sweep('wind', 0, 0, 80, wind);
    for (const bar of [0, 2, 20, 22]) s.put('bell', bar, 0, () => bell(64), { volume: bar === 22 ? 0.8 : 1 });
    s.notes('twang', 0, 'r/8 E3/2 B3/2 E4/2 F#4/2 | G4/10! F#4/2 E4/4 | r/8 E3/2 B3/2 E4/2 F#4/2 | A#4/8! B4/8', ([key], long, { volume }) => twang(key, long * 1.6, { volume, arm: 0.25 }));
    s.put('whip', 3, 12, whip);

    // Somebody whistles
    ride(4, HOME);
    s.line('whistle', 4, TUNE, whistle, { gap: 0.98 });
    s.beat('anvil', [5, 7, 9, 11], '............x...', anvils);
    s.beat('kick', range(4, 12), 'x.......x.......', kicks);
    s.beat('snare', range(8, 12), '....x.......x..o', snares);
    s.notes('twang', 7, 'r/4 B2/2 D#3/2 F#3/2 A3/2 B3/4', ([key], long, { volume }) => twang(key, long * 1.5, { volume }));
    s.notes('twang', 11, 'r/4 E3/2 G3/2 F#3/2 E3/2 D3/4', ([key], long, { volume }) => twang(key, long * 1.5, { volume }));

    // They ride out
    s.put('crash', 12, 0, () => crash());
    ride(12, AWAY);
    train(range(12, 20));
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
    ride(26, HOME, 2);
    train(range(26, 33));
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
    s.put('kick', 34, 0, kicks());
    s.notes('twang', 34, 'F#2+C#3+F#3+A3/16!', (keys, long, { volume }) => chordOf((key) => twang(key, long * 1.4, { volume, arm: 0.2 }), keys, volume));
    s.put('bell', 34, 0, () => bell(66));
    s.line('whistle', 34, 'r/4 C#5/2 F#5/2 A5/8 | G#5/2~ F#5/10 r/4', whistle, { volume: 0.8 });
  },
};
