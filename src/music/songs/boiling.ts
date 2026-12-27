import { barsOf, range, repeat } from '../notation';
import type { RaceSong } from '../song';
import { layer, random } from '../sounds/basics';
import { marimba } from '../sounds/bells';
import { block, crackSnare, crash, crispHat, hardKick, kick, shaker, snap } from '../sounds/drums';
import { kettle } from '../sounds/players';
import { acid, blast, glass, growl, odd, saws, sub } from '../sounds/synths';

const TUNE = "E4/2' F#4/2' G4/2' B4/2' A4/2' G4/2' F#4/2' D4/2' | E4/2' r/2 E4/2' G4/2' F#4/4! r/4 | E4/2' F#4/2' G4/2' B4/2' D5/2' B4/2' A4/2' F#4/2' | G4/2' F#4/2' E4/2' D4/2' E4/4! r/4";
const LID = "E4/1' F#4/1' G4/1' B4/1' A4/1' G4/1' F#4/1' D4/1' E4/1' F#4/1' G4/1' B4/1' A4/1' G4/1' F#4/1' D4/1' | E4/1' G4/1' F#4/1' A4/1' G4/1' B4/1' A4/1' D5/1' B4/1' E5/1' D5/1' F#5/1' E5/4!";
const LEAD = 'B5/8 A5/4 G5/4 | F#5/8 E5/4 D5/4 | B5/8 D6/4 B5/4 | A5/4 F#5/4 G5/8';
const LOW = "E2/2 r/2 E2/2 r/2 E2/2 r/2 D2/2 r/2 | E2/2 r/2 E2/2 r/2 D2/2 r/2 D2/2 r/2 | E2/2 r/2 E2/2 r/2 G2/2 r/2 F#2/2 r/2 | C2/2 r/2 D2/2 r/2 E2/2 r/2 E2/2 r/2";
const BOX = "E3/1! E3/1' B3/1 E3/1' G3/1! E3/1' D4/1~ E3/1' E3/1! E3/1' A3/1 E3/1' B3/1! G3/1' F#3/1 D3/1'";
const END = 36;

/** A pot of water: first a few drops, then bubbles, then the lid rattles and the kettle whistles. It never stops getting faster. */
export const boiling: RaceSong = {
  id: 'boiling',
  name: 'Boiling Point',
  course: { bars: [[0, 100], [END, 200]], isEven: true },
  seed: 173,
  gain: -18.5,
  drive: 1.5,
  loose: 0.0015,
  loop: [24, 28],
  end: END,
  channels: {
    drops: { gain: 5.5, rooms: { plate: 0.25 } },
    tune: { gain: 7, isTune: true, echo: { sixteenths: 3, back: 0.35, gain: 0.18 }, rooms: { plate: 0.14 }, duck: { under: 'kick', depth: 0.3, seconds: 0.12 } },
    high: { gain: 7, isTune: true, pan: 0.15, echo: { sixteenths: 3, back: 0.3, gain: 0.16 }, rooms: { plate: 0.2 } },
    lead: { gain: 4.5, isTune: true, rooms: { plate: 0.22 }, duck: { under: 'kick', depth: 0.4, seconds: 0.14 } },
    heart: { gain: 3 },
    kick: { gain: 2 },
    clap: { gain: 3.5, rooms: { plate: 0.1 } },
    snap: { gain: 11.5, pan: -0.15, rooms: { plate: 0.25 } },
    hat: { gain: 10, pan: 0.2 },
    steam: { gain: 9, pan: -0.2, rooms: { plate: 0.15 } },
    lid: { gain: 16, pan: 0.35, rooms: { room: 0.25 } },
    sub: { gain: 2, duck: { under: 'kick', depth: 0.8, seconds: 0.14 } },
    bass: { gain: 9.5, duck: { under: 'kick', depth: 0.6, seconds: 0.14 } },
    acid: { gain: 1, duck: { under: 'kick', depth: 0.5, seconds: 0.12 } },
    kettle: { gain: -10, rooms: { hall: 0.25 } },
    crash: { gain: 2.5 },
    boom: { gain: 0.5, rooms: { hall: 0.15 } },
  },
  write(s) {
    const [kicks, hearts, claps] = [s.pool(1, () => hardKick({ deep: 49, long: 0.17, drive: 4 })), s.pool(2, () => kick({ deep: 46, long: 0.2, click: 0.05 })), s.pool(3, () => crackSnare({ tune: 220, long: 0.1, claps: 1 }))];
    const [snaps, hats] = [s.pool(3, snap), s.pool(6, () => crispHat({ long: 0.026 }))];
    const [steam, lids] = [s.pool(4, () => shaker(0.09)), s.pool(6, () => block(1320, { long: 0.03, second: 2.7 }))];
    const cork = (from: number, text: string) => s.notes('tune', from, text, ([key], _, { volume }) => layer(marimba(key, 1), glass(key, 0.08, { ratio: 1.5, depth: 1.2, decay: 14 }), 0.6, volume));
    const wet = (channel: string, from: number, up: number, volume: number) => s.notes(channel, from, TUNE, (keys, _, note) => saws(keys, 0.07, { volume: note.volume, pluck: 14, bright: 6500, dull: 500 }), { up, volume });
    const loud = (from: number, text: string) =>
      s.notes('tune', from, text, ([key], long, { volume }) => layer(saws([key, key - 12], Math.max(long, 0.08), { bright: 7500, dull: 1800, pluck: 8, detune: 0.2 }), marimba(key), 0.4, volume), { up: 12 });
    const lead = (from: number, text: string, ups: number[], options: { attack: number; bright: number }) => s.notes('lead', from, text, ([key], long, { volume }) => saws(ups.map((up) => key + up), long, { volume, ...options }));
    const deep = (from: number) => s.notes('sub', from, LOW, ([key], long, { volume }) => sub(key > 40 ? key - 12 : key, long, { volume }), { gap: 0.8 });
    const bass = (from: number) => s.notes('bass', from, LOW, ([key], long, { volume, step }) => growl(key, long, { word: step % 8 ? 'ae' : 'oa', volume, drive: 4 }), { gap: 0.75 });
    const whistles = (bar: number, bars: number, key: number, volume: number) => s.sweep('kettle', bar, 0, bars * 16, (long, share) => kettle(key, long, share), { volume });

    // Few bubbles at first, and more and more later, each at another place
    for (const bar of range(0, END)) {
      const many = Math.round(1 + (bar / END) ** 1.5 * 13);
      for (let i = 0; i < many; i++) s.put('drops', bar, Math.floor(random() * 16), () => odd('drip'), { volume: 0.4 + random() * 0.6, pan: random() * 1.6 - 0.8 });
    }

    // Drops
    cork(0, repeat(TUNE, 4));
    s.beat('heart', range(0, 8), 'X.......x.......', hearts);

    // Steam
    wet('tune', 4, -12, 0.5);
    s.beat('snap', range(4, 12), '....X.......X...', snaps);
    s.beat('steam', range(4, 16), '..x...x...x...x.', steam);
    for (const bar of [4, 8, 12, 16]) deep(bar);

    // Bubbles
    s.put('crash', 8, 0, () => crash(0.7));
    wet('high', 8, 12, 1);
    wet('high', 12, 12, 1);
    s.beat('kick', range(8, 20), 'X...X...X...X...', kicks);
    s.beat('hat', range(8, 20), 'x.x.x.x.x.x.x.x.', hats);
    s.beat('clap', range(12, 20), '....X.......X...', claps);
    bass(12);
    lead(12, LEAD, [-12], { attack: 0.05, bright: 4200 });

    // Hot
    s.put('crash', 16, 0, () => crash());
    s.put('boom', 16, 0, () => blast(28, 1.4));
    loud(16, TUNE);
    bass(16);
    lead(16, LEAD, [0], { attack: 0.03, bright: 6000 });
    s.beat('lid', range(16, END), '..o..o...o..o.o.', lids);
    s.beat('hat', range(16, 20), '.o.o.o.o.o.o.o.o', hats);

    // Somebody puts the lid on
    s.put('boom', 20, 0, () => blast(29, 2.4));
    cork(20, `${barsOf(TUNE, 0, 2)} | ${LID}`);
    s.beat('heart', [20, 21], 'X...x...X...x...', hearts);
    s.beat('heart', [22, 23], 'X.x.X.x.X.x.X.x.', hearts);
    s.beat('lid', [22, 23], 'xoxxoxxoxxoxxxxx', lids);
    whistles(21, 3, 88, 0.25);
    s.roll('clap', 23, [0, 14], claps, { end: 0.9 });
    s.trick('gone', 23, 14, 2);

    // It boils over
    for (const bar of [24, 28, 32]) {
      s.put('crash', bar, 0, () => crash());
      loud(bar, TUNE);
      deep(bar);
      bass(bar);
      wet('high', bar, 24, 0.6);
    }
    s.put('boom', 24, 0, () => blast(28, 1.4));
    s.beat('kick', range(24, 34), 'X...X...X...X...', kicks);
    s.beat('clap', range(24, 34), '....X.......X...', claps);
    s.beat('hat', range(24, END), 'xoXoxoXoxoXoxoXo', hats);
    lead(28, repeat(LEAD, 2), [0, -12], { attack: 0.02, bright: 7500 });
    for (const i of range(0, 8)) s.line('acid', 28 + i, BOX, (notes, long) => acid(notes, long, { from: 700 + i * 200, to: 1200 + i * 250 }), { gap: 0.8 });
    whistles(30, 2, 88, 0.7);
    whistles(32, 4, 95, 1);
    s.beat('kick', 34, 'X.X.X.X.X.X.X.X.', kicks);
    s.beat('kick', 35, 'X.X.X.X.XXXXXXXX', kicks);
    s.beat('clap', 34, 'x.x.x.x.x.x.x.x.', claps);
    s.roll('clap', 35, [0, 16], claps, { start: 0.5 });

    // Somebody turns off the stove
    s.put('kick', END, 0, kicks());
    s.put('clap', END, 0, claps());
    s.put('boom', END, 0, () => blast(28, 2.2));
    s.put('crash', END, 0, () => crash());
    loud(END, "E4/2'! r/14");
    for (const step of [6, 12, 18, 24]) s.put('drops', END, step, () => odd('drip'), { volume: 0.8, pan: (step % 12) / 8 - 0.4 });
  },
};
